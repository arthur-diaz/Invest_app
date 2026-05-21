"""
Service macroéconomique — v2.
Sources :
  - FRED API  : inflation (YoY), PIB, chômage, taux directeurs,
                yield curve, CAPE Shiller, spreads crédit, TED spread
  - BCE API   : taux directeur BCE officiel
  - yfinance  : taux obligataires, VIX, DXY, devises, matières premières

Cache TTL :
  - 30min  → données de marché (yfinance)
  - 4h     → données FRED pays (mises à jour mensuelles/trimestrielles)
  - 6h     → données BCE
"""
import logging
import asyncio
from datetime import datetime, timezone
import pandas as pd
import httpx
import yfinance as yf
from .cache import cache
from ..config import get_settings

logger   = logging.getLogger(__name__)
settings = get_settings()

# ── Pays G7 + Chine ──────────────────────────────────────────────────────────
COUNTRIES = {
    "USA": {"name": "États-Unis",  "flag": "🇺🇸", "color": "#4f7fff"},
    "FRA": {"name": "France",      "flag": "🇫🇷", "color": "#ef4444"},
    "DEU": {"name": "Allemagne",   "flag": "🇩🇪", "color": "#f59e0b"},
    "ITA": {"name": "Italie",      "flag": "🇮🇹", "color": "#22c55e"},
    "JPN": {"name": "Japon",       "flag": "🇯🇵", "color": "#a855f7"},
    "CAN": {"name": "Canada",      "flag": "🇨🇦", "color": "#f97316"},
    "GBR": {"name": "Royaume-Uni", "flag": "🇬🇧", "color": "#06b6d4"},
    "CHN": {"name": "Chine",       "flag": "🇨🇳", "color": "#ec4899"},
}

# ── Séries FRED ───────────────────────────────────────────────────────────────
# transform :
#   "yoy_monthly"    → pct_change(12)*100  (indices CPI mensuels)
#   "yoy_quarterly"  → pct_change(4)*100   (indices PIB trimestriels)
#   "direct"         → valeurs brutes déjà en %

FRED_SERIES = {
    # Inflation IPC — indices bruts → on calcule le YoY mensuel
    "inflation": {
        "_transform": "yoy_monthly",
        "USA": "CPIAUCSL",
        "FRA": "FRACPIALLMINMEI",
        "DEU": "DEUCPIALLMINMEI",
        "ITA": "ITACPIALLMINMEI",
        "JPN": "JPNCPIALLMINMEI",
        "CAN": "CANCPIALLMINMEI",
        "GBR": "GBRCPIALLMINMEI",
        "CHN": "CHNCPIALLMINMEI",
    },
    # Chômage — déjà en %
    "unemployment": {
        "_transform": "direct",
        "USA": "UNRATE",
        "FRA": "LRHUTTTTFRM156S",
        "DEU": "LRHUTTTTDEM156S",
        "ITA": "LRHUTTTTITM156S",
        "JPN": "LRHUTTTTJPM156S",
        "CAN": "LRHUTTTTCAM156S",
        "GBR": "LRHUTTTTGBM156S",
        "CHN": "LRHUTTTTCNM156S",
    },
    # PIB — USA = taux annualisé direct ; autres = index trimestriel → YoY
    "gdp_growth": {
        "_transform": "mixed",     # USA direct, autres yoy_quarterly
        "USA": "A191RL1Q225SBEA",  # Real GDP growth rate — direct
        "FRA": "CLVMNACSCAB1GQFR", # index
        "DEU": "CLVMNACSCAB1GQDE",
        "ITA": "CLVMNACSCAB1GQIT",
        "JPN": "JPNRGDPEXP",
        "CAN": "CLVMNACSCAB1GQCA",
        "GBR": "CLVMNACSCAB1GQUK",
        "CHN": "CHNGDPNQDSMEI",
    },
    # Taux directeurs — déjà en %
    "policy_rate": {
        "_transform": "direct",
        "USA": "FEDFUNDS",
        "FRA": "ECBDFR",
        "DEU": "ECBDFR",
        "ITA": "ECBDFR",
        "JPN": "IRSTCB01JPM156N",
        "CAN": "IRSTCB01CAM156N",
        "GBR": "IUDSOIA",
        "CHN": "IRSTCB01CNM156N",
    },
    # PMI manufacturier — uniquement USA (FRED n'a pas les PMI nationaux non-US)
    "pmi_manufacturing": {
        "_transform": "direct",
        "USA": "ISMMFG",   # ISM Manufacturing PMI
    },
    # Confiance consommateurs (OECD)
    "consumer_confidence": {
        "_transform": "direct",
        "USA": "UMCSENT",
        "FRA": "CSCICP03FRM665S",
        "DEU": "CSCICP03DEM665S",
        "ITA": "CSCICP03ITM665S",
        "JPN": "CSCICP03JPM665S",
        "CAN": "CSCICP03CAM665S",
        "GBR": "CSCICP03GBM665S",
    },
    # Signaux globaux USA uniquement
    "yield_curve": {
        "_transform": "direct",
        "USA": "T10Y2Y",          # Spread 10Y-2Y (déjà calculé par FRED)
    },
    "cape_shiller": {
        "_transform": "direct",
        "USA": "CAPE",
    },
    "credit_spread_hy": {
        "_transform": "direct",
        "USA": "BAMLH0A0HYM2",    # ICE BofA US High Yield OAS
    },
    "credit_spread_ig": {
        "_transform": "direct",
        "USA": "BAMLC0A0CM",      # ICE BofA US Corporate OAS
    },
    "ted_spread": {
        "_transform": "direct",
        "USA": "TEDRATE",
    },
}

# ── Tickers yfinance ──────────────────────────────────────────────────────────
MARKET_TICKERS = {
    # Taux obligataires 10 ans (format =RR = données Refinitiv, compatible yfinance)
    "bond_us_10y": {"ticker": "^TNX",       "label": "US 10Y",   "unit": "%"},
    "bond_us_2y":  {"ticker": "^IRX",       "label": "US 3M",    "unit": "%"},
    "bond_de_10y": {"ticker": "DE10YT=RR",  "label": "DE 10Y",   "unit": "%"},
    "bond_fr_10y": {"ticker": "FR10YT=RR",  "label": "FR 10Y",   "unit": "%"},
    "bond_uk_10y": {"ticker": "GB10YT=RR",  "label": "UK 10Y",   "unit": "%"},
    "bond_jp_10y": {"ticker": "JP10YT=RR",  "label": "JP 10Y",   "unit": "%"},
    "bond_it_10y": {"ticker": "IT10YT=RR",  "label": "IT 10Y",   "unit": "%"},
    "bond_es_10y": {"ticker": "ES10YT=RR",  "label": "ES 10Y",   "unit": "%"},
    # Sentiment
    "vix":         {"ticker": "^VIX",       "label": "VIX",      "unit": ""},
    "dxy":         {"ticker": "DX-Y.NYB",   "label": "DXY",      "unit": ""},
    # Devises majeures
    "eurusd":      {"ticker": "EURUSD=X",   "label": "EUR/USD",  "unit": ""},
    "usdjpy":      {"ticker": "USDJPY=X",   "label": "USD/JPY",  "unit": ""},
    "gbpusd":      {"ticker": "GBPUSD=X",   "label": "GBP/USD",  "unit": ""},
    "usdcny":      {"ticker": "USDCNY=X",   "label": "USD/CNY",  "unit": ""},
    "usdchf":      {"ticker": "USDCHF=X",   "label": "USD/CHF",  "unit": ""},
    "usdcad":      {"ticker": "USDCAD=X",   "label": "USD/CAD",  "unit": ""},
    # Matières premières
    "oil_brent":   {"ticker": "BZ=F",       "label": "Brent",    "unit": "$"},
    "oil_wti":     {"ticker": "CL=F",       "label": "WTI",      "unit": "$"},
    "gold":        {"ticker": "GC=F",       "label": "Or",       "unit": "$"},
    "silver":      {"ticker": "SI=F",       "label": "Argent",   "unit": "$"},
    "copper":      {"ticker": "HG=F",       "label": "Cuivre",   "unit": "$"},
    "gas":         {"ticker": "NG=F",       "label": "Gaz nat.", "unit": "$"},
    "wheat":       {"ticker": "ZW=F",       "label": "Blé",      "unit": "$"},
    "coffee":      {"ticker": "KC=F",       "label": "Café",     "unit": "$"},
    # Crypto
    "btc":         {"ticker": "BTC-USD",    "label": "Bitcoin",  "unit": "$"},
    "eth":         {"ticker": "ETH-USD",    "label": "Ethereum", "unit": "$"},
    "sol":         {"ticker": "SOL-USD",    "label": "Solana",   "unit": "$"},
    "xrp":         {"ticker": "XRP-USD",    "label": "XRP",      "unit": "$"},
    "bnb":         {"ticker": "BNB-USD",    "label": "BNB",      "unit": "$"},
    "ada":         {"ticker": "ADA-USD",    "label": "Cardano",  "unit": "$"},
    "doge":        {"ticker": "DOGE-USD",   "label": "Dogecoin", "unit": "$"},
    "avax":        {"ticker": "AVAX-USD",   "label": "Avalanche","unit": "$"},
}


# ── Helpers séries FRED ───────────────────────────────────────────────────────

def _series_to_list(series: pd.Series, limit: int = 120) -> list[dict]:
    result = []
    for date, value in series.dropna().tail(limit).items():
        result.append({
            "date":  date.strftime("%Y-%m-%d") if hasattr(date, "strftime") else str(date),
            "value": round(float(value), 3),
        })
    return result


def _series_to_yoy(series: pd.Series, periods: int, limit: int = 60) -> list[dict]:
    """Calcule la variation YoY (periods=12 mensuel, 4 trimestriel)."""
    yoy = series.pct_change(periods=periods) * 100
    return _series_to_list(yoy.dropna(), limit)


async def _fetch_fred(series_id: str, transform: str = "direct", limit: int = 120) -> list[dict]:
    """Récupère une série FRED avec le transform demandé."""
    def _sync():
        from fredapi import Fred
        s = Fred(api_key=settings.FRED_API_KEY).get_series(series_id)
        if transform == "yoy_monthly":
            return _series_to_yoy(s, 12, limit)
        if transform == "yoy_quarterly":
            return _series_to_yoy(s, 4, limit)
        return _series_to_list(s, limit)

    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _sync)


# ── Données pays ──────────────────────────────────────────────────────────────

async def get_countries_data() -> dict:
    """Inflation (YoY), chômage, PIB, taux directeurs, PMI, confiance. TTL : 4h"""
    # v2 dans la clé pour invalider le cache de l'ancienne version
    cache_key = cache.make_key("macro_countries_fred_v2")
    cached = cache.get(cache_key)
    if cached:
        return cached

    if not settings.FRED_API_KEY:
        logger.warning("FRED_API_KEY non configurée — données pays indisponibles")
        return {}

    task_keys, task_coros = [], []
    for indicator, country_map in FRED_SERIES.items():
        transform = country_map.get("_transform", "direct")
        for country_code, series_id in country_map.items():
            if country_code.startswith("_") or series_id is None:
                continue
            # PIB : USA = direct, autres = yoy_quarterly
            if indicator == "gdp_growth":
                t = "direct" if country_code == "USA" else "yoy_quarterly"
            else:
                t = transform
            task_keys.append(f"{indicator}__{country_code}")
            task_coros.append(_fetch_fred(series_id, transform=t, limit=120))

    results_raw: dict[str, list] = {}
    for i in range(0, len(task_coros), 10):
        batch = await asyncio.gather(*task_coros[i:i+10], return_exceptions=True)
        for k, r in zip(task_keys[i:i+10], batch):
            results_raw[k] = r if isinstance(r, list) else []

    # Structurer par pays
    countries_data = {}
    for code, info in COUNTRIES.items():
        countries_data[code] = {
            "name":  info["name"],
            "flag":  info["flag"],
            "color": info["color"],
        }
        for indicator in FRED_SERIES:
            series = results_raw.get(f"{indicator}__{code}", [])
            countries_data[code][indicator]              = series
            countries_data[code][f"{indicator}_latest"] = series[-1]["value"] if series           else None
            countries_data[code][f"{indicator}_prev"]   = series[-2]["value"] if len(series) >= 2 else None

    cache.set(cache_key, countries_data, 14400)  # 4h
    return countries_data


# ── Indicateurs de marché ─────────────────────────────────────────────────────

async def get_market_indicators() -> dict:
    """VIX, DXY, devises, taux obligataires, matières premières. TTL : 30min"""
    cache_key = cache.make_key("macro_market_v3")
    cached = cache.get(cache_key)
    if cached:
        return cached

    result = {}
    for name, config in MARKET_TICKERS.items():
        try:
            hist = yf.Ticker(config["ticker"]).history(period="5d", interval="1d")
            if not hist.empty:
                current    = float(hist["Close"].iloc[-1])
                prev       = float(hist["Close"].iloc[-2]) if len(hist) > 1 else current
                change     = current - prev
                change_pct = (change / prev * 100) if prev != 0 else 0
                result[name] = {
                    "value":      round(current,    4),
                    "change":     round(change,     4),
                    "change_pct": round(change_pct, 2),
                    "label":      config["label"],
                    "unit":       config["unit"],
                    "ticker":     config["ticker"],
                }
        except Exception as e:
            logger.warning(f"yfinance macro [{name}]: {e}")
            result[name] = None

    # Spread 2Y-10Y (courbe des taux en temps réel)
    us10 = result.get("bond_us_10y")
    us2  = result.get("bond_us_2y")
    if us10 and us2:
        spread = us10["value"] - us2["value"]
        result["yield_curve_spread"] = {
            "value":        round(spread, 3),
            "change":       0,
            "change_pct":   0,
            "label":        "Spread 10Y-2Y",
            "unit":         "%",
            "signal":       "inverted" if spread < 0 else "normal",
            "signal_label": "⚠️ Courbe inversée" if spread < 0 else "✅ Courbe normale",
        }

    cache.set(cache_key, result, 1800)  # 30min
    return result


# ── BCE ───────────────────────────────────────────────────────────────────────

async def _fetch_ecb_rate() -> list[dict]:
    url = (
        "https://data-api.ecb.europa.eu/service/data/"
        "FM/B.U2.EUR.4F.KR.MRR_FR.LEV"
        "?format=jsondata&lastNObservations=120"
    )
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.get(url, headers={"Accept": "application/json"})
            r.raise_for_status()
            data = r.json()
        series  = data["dataSets"][0]["series"]
        obs     = list(series.values())[0]["observations"]
        periods = data["structure"]["dimensions"]["observation"][0]["values"]
        result  = []
        for idx, p in enumerate(periods):
            si = str(idx)
            if si in obs and obs[si][0] is not None:
                result.append({"date": p["id"], "value": round(float(obs[si][0]), 3)})
        return sorted(result, key=lambda x: x["date"])
    except Exception as e:
        logger.warning(f"BCE API error: {e}")
        return []


async def get_ecb_data() -> dict:
    cache_key = cache.make_key("macro_ecb")
    cached = cache.get(cache_key)
    if cached:
        return cached
    ecb_rate = await _fetch_ecb_rate()
    result = {
        "rate_history": ecb_rate,
        "rate_current": ecb_rate[-1]["value"] if ecb_rate           else None,
        "rate_prev":    ecb_rate[-2]["value"] if len(ecb_rate) >= 2 else None,
    }
    cache.set(cache_key, result, 21600)
    return result


# ── CAPE Shiller (fetch direct REST FRED, sans fredapi) ───────────────────────

async def _fetch_sp500_pe() -> float | None:
    """
    Récupère le P/E trailing 12 mois du S&P 500 via SPY ETF (yfinance).
    Différent du CAPE Shiller (10 ans) mais corrélé et toujours disponible.
    Retourné dans global_signals["cape_shiller"] pour rétrocompatibilité frontend.
    """
    cache_key = cache.make_key("macro_sp500_pe")
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    def _sync():
        info = yf.Ticker("SPY").info
        pe = info.get("trailingPE") or info.get("forwardPE")
        return round(float(pe), 1) if pe else None

    try:
        loop = asyncio.get_event_loop()
        val  = await loop.run_in_executor(None, _sync)
        if val:
            cache.set(cache_key, val, 3600)  # 1h
        return val
    except Exception as e:
        logger.warning(f"SP500 PE fetch error: {e}")
        return None


# ── Overview principal ────────────────────────────────────────────────────────

async def get_macro_overview() -> dict:
    """Toutes les données en parallèle + signaux avancés agrégés."""
    market, countries, ecb, sp500_pe = await asyncio.gather(
        get_market_indicators(),
        get_countries_data(),
        get_ecb_data(),
        _fetch_sp500_pe(),
        return_exceptions=True,
    )

    m        = market    if not isinstance(market,    Exception) else {}
    c        = countries if not isinstance(countries, Exception) else {}
    sp500_pe = sp500_pe  if not isinstance(sp500_pe,  Exception) else None

    usa = c.get("USA", {})
    # Valeur P/E : priorité SPY yfinance, fallback FRED cape_shiller
    cape_value = sp500_pe if sp500_pe is not None else usa.get("cape_shiller_latest")

    global_signals = {
        "yield_curve":  m.get("yield_curve_spread"),
        "cape_shiller": cape_value,
        "hy_spread":    usa.get("credit_spread_hy_latest"),
        "ig_spread":    usa.get("credit_spread_ig_latest"),
        "ted_spread":   usa.get("ted_spread_latest"),
        "vix":          m.get("vix", {}).get("value") if m.get("vix") else None,
    }

    return {
        "market":         m,
        "countries":      c,
        "ecb":            ecb if not isinstance(ecb, Exception) else {},
        "global_signals": global_signals,
        "updated_at":     datetime.now(timezone.utc).isoformat(),
    }
