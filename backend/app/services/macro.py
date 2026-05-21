"""
Service macroéconomique.
Sources :
  - FRED API  : inflation, PIB, chômage, taux directeurs (mensuel/trimestriel)
  - BCE API   : taux directeur BCE officiel
  - yfinance  : taux obligataires, VIX, DXY, matières premières (temps réel)
Cache TTL :
  - 30min  → données de marché (VIX, taux oblig, matières premières)
  - 4h     → données FRED (mises à jour mensuelles/trimestrielles)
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
FRED_SERIES = {
    "inflation": {
        "USA": "CPIAUCSL",
        "FRA": "FRACPIALLMINMEI",
        "DEU": "DEUCPIALLMINMEI",
        "ITA": "ITACPIALLMINMEI",
        "JPN": "JPNCPIALLMINMEI",
        "CAN": "CANCPIALLMINMEI",
        "GBR": "GBRCPIALLMINMEI",
        "CHN": "CHNCPIALLMINMEI",
    },
    "unemployment": {
        "USA": "UNRATE",
        "FRA": "LRHUTTTTFRM156S",
        "DEU": "LRHUTTTTDEM156S",
        "ITA": "LRHUTTTTITM156S",
        "JPN": "LRHUTTTTJPM156S",
        "CAN": "LRHUTTTTCAM156S",
        "GBR": "LRHUTTTTGBM156S",
        "CHN": "LRHUTTTTCNM156S",
    },
    "gdp_growth": {
        "USA": "A191RL1Q225SBEA",
        "FRA": "CLVMNACSCAB1GQFR",
        "DEU": "CLVMNACSCAB1GQDE",
        "ITA": "CLVMNACSCAB1GQIT",
        "JPN": "JPNRGDPEXP",
        "CAN": "CLVMNACSCAB1GQCA",
        "GBR": "CLVMNACSCAB1GQUK",
        "CHN": "CHNGDPNQDSMEI",
    },
    "policy_rate": {
        "USA": "FEDFUNDS",
        "FRA": "ECBDFR",
        "DEU": "ECBDFR",
        "ITA": "ECBDFR",
        "JPN": "IRSTCB01JPM156N",
        "CAN": "IRSTCB01CAM156N",
        "GBR": "IUDSOIA",
        "CHN": "IRSTCB01CNM156N",
    },
}

# ── Tickers yfinance ──────────────────────────────────────────────────────────
MARKET_TICKERS = {
    "bond_us_10y": {"ticker": "^TNX",        "label": "US 10Y",   "unit": "%"},
    "bond_de_10y": {"ticker": "^DE10YT=RR",  "label": "DE 10Y",   "unit": "%"},
    "bond_fr_10y": {"ticker": "^FCHI",        "label": "FR 10Y",   "unit": "%"},
    "bond_uk_10y": {"ticker": "^TMBMKGB-10Y","label": "UK 10Y",   "unit": "%"},
    "bond_jp_10y": {"ticker": "^JGBL",        "label": "JP 10Y",   "unit": "%"},
    "vix":         {"ticker": "^VIX",         "label": "VIX",      "unit": ""},
    "dxy":         {"ticker": "DX-Y.NYB",     "label": "DXY",      "unit": ""},
    "oil_brent":   {"ticker": "BZ=F",         "label": "Brent",    "unit": "$"},
    "oil_wti":     {"ticker": "CL=F",         "label": "WTI",      "unit": "$"},
    "gold":        {"ticker": "GC=F",         "label": "Or",       "unit": "$"},
    "gas":         {"ticker": "NG=F",         "label": "Gaz nat.", "unit": "$"},
    "btc":         {"ticker": "BTC-USD",      "label": "Bitcoin",  "unit": "$"},
}


def _series_to_list(series: pd.Series, limit: int = 120) -> list[dict]:
    result = []
    for date, value in series.dropna().tail(limit).items():
        result.append({
            "date":  date.strftime("%Y-%m-%d") if hasattr(date, "strftime") else str(date),
            "value": round(float(value), 3),
        })
    return result


async def _fetch_fred_series(series_id: str, limit: int = 120) -> list[dict]:
    def _sync():
        from fredapi import Fred
        fred = Fred(api_key=settings.FRED_API_KEY)
        return _series_to_list(fred.get_series(series_id), limit)

    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _sync)


async def get_countries_data() -> dict:
    """Inflation, chômage, PIB, taux directeurs pour G7 + Chine. TTL : 4h"""
    cache_key = cache.make_key("macro_countries_fred")
    cached = cache.get(cache_key)
    if cached:
        return cached

    if not settings.FRED_API_KEY:
        logger.warning("FRED_API_KEY non configurée — données pays indisponibles")
        return {}

    # Construire toutes les tâches
    task_keys, task_coros = [], []
    for indicator, country_map in FRED_SERIES.items():
        for country_code, series_id in country_map.items():
            task_keys.append(f"{indicator}__{country_code}")
            task_coros.append(_fetch_fred_series(series_id, limit=120))

    # Exécuter par batch de 10 pour ne pas saturer FRED
    results_raw: dict[str, list] = {}
    for i in range(0, len(task_coros), 10):
        batch_results = await asyncio.gather(
            *task_coros[i:i+10], return_exceptions=True
        )
        for k, r in zip(task_keys[i:i+10], batch_results):
            results_raw[k] = r if isinstance(r, list) else []

    # Restructurer par pays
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
            countries_data[code][f"{indicator}_latest"] = series[-1]["value"]  if series           else None
            countries_data[code][f"{indicator}_prev"]   = series[-2]["value"]  if len(series) >= 2 else None

    cache.set(cache_key, countries_data, 14400)  # 4h
    return countries_data


async def get_market_indicators() -> dict:
    """VIX, DXY, taux obligataires, matières premières. TTL : 30min"""
    cache_key = cache.make_key("macro_market")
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

    cache.set(cache_key, result, 1800)  # 30min
    return result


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

        result = []
        for idx, period_info in enumerate(periods):
            str_idx = str(idx)
            if str_idx in obs and obs[str_idx][0] is not None:
                result.append({
                    "date":  period_info["id"],
                    "value": round(float(obs[str_idx][0]), 3),
                })
        return sorted(result, key=lambda x: x["date"])
    except Exception as e:
        logger.warning(f"BCE API error: {e}")
        return []


async def get_ecb_data() -> dict:
    """Taux BCE. TTL : 6h"""
    cache_key = cache.make_key("macro_ecb")
    cached = cache.get(cache_key)
    if cached:
        return cached

    ecb_rate = await _fetch_ecb_rate()
    result = {
        "rate_history": ecb_rate,
        "rate_current": ecb_rate[-1]["value"]  if ecb_rate           else None,
        "rate_prev":    ecb_rate[-2]["value"]  if len(ecb_rate) >= 2 else None,
    }
    cache.set(cache_key, result, 21600)  # 6h
    return result


async def get_macro_overview() -> dict:
    """Endpoint principal — toutes les données en parallèle."""
    market, countries, ecb = await asyncio.gather(
        get_market_indicators(),
        get_countries_data(),
        get_ecb_data(),
        return_exceptions=True,
    )
    return {
        "market":     market    if not isinstance(market,    Exception) else {},
        "countries":  countries if not isinstance(countries, Exception) else {},
        "ecb":        ecb       if not isinstance(ecb,       Exception) else {},
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
