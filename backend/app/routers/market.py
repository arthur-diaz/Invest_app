import json
import math
import pandas as pd
import yfinance as yf
from fastapi import APIRouter, Query
from ..services.fetcher import fetcher, _cache, _cache_key
from ..services.indicators import indicators

router = APIRouter(prefix="/market", tags=["market"])


def _df_to_records(df) -> list:
    """Convertit un DataFrame en liste de dicts sans NaN ni Inf (JSON-safe).
    pandas.to_json gère nativement numpy NaN → null, contrairement à to_dict()."""
    if df is None or df.empty:
        return []
    return json.loads(df.to_json(orient="records", date_format="iso", default_handler=str))


@router.get("/overview")
async def market_overview():
    return fetcher.get_market_overview()


@router.get("/quote/{ticker}")
async def get_quote(ticker: str):
    return fetcher.get_quote(ticker.upper())


@router.get("/history/{ticker}")
async def get_history(
    ticker: str,
    period: str = Query("1y", pattern="^(1d|5d|1mo|3mo|6mo|1y|2y|5y|max)$"),
    interval: str = Query("1d", pattern="^(1m|5m|15m|30m|1h|1d|1wk|1mo)$"),
):
    df = fetcher.get_history(ticker.upper(), period=period, interval=interval)
    if df.empty:
        return {"ticker": ticker, "data": []}
    return {"ticker": ticker, "period": period, "interval": interval, "data": _df_to_records(df)}


@router.get("/fundamentals/{ticker}")
async def get_fundamentals(ticker: str):
    return fetcher.get_fundamentals(ticker.upper())


@router.get("/technical/{ticker}")
async def get_technical(
    ticker: str,
    period: str = Query("1y"),
    interval: str = Query("1d"),
):
    df = fetcher.get_history(ticker.upper(), period=period, interval=interval)
    if df.empty:
        return {"ticker": ticker, "signals": {}, "data": []}
    df_ind = indicators.compute_all(df)
    signals = indicators.get_signals(df_ind)
    return {"ticker": ticker, "signals": signals, "data": _df_to_records(df_ind)}


@router.get("/search")
async def search_ticker(q: str = Query(..., min_length=1)):
    return fetcher.search_ticker(q)


@router.get("/etf/{ticker}")
async def get_etf(ticker: str):
    return fetcher.get_etf_info(ticker.upper())


@router.get("/events")
async def get_events(tickers: str):
    """
    Retourne les prochains événements (résultats, dividendes) pour une liste de tickers.
    tickers = chaîne séparée par virgules : "MC.PA,EXENS.PA,AAPL"
    """
    from datetime import datetime as dt_cls

    ticker_list = [t.strip().upper() for t in tickers.split(",") if t.strip()]
    if not ticker_list:
        return []

    cache_key = _cache_key("events", ",".join(sorted(ticker_list)))
    cached = _cache.get(cache_key)
    if cached is not None:
        return cached

    today_str = dt_cls.today().date().isoformat()
    events = []

    for ticker in ticker_list:
        try:
            t = yf.Ticker(ticker)
            info = t.info or {}

            # ── Résultats (earnings) ──────────────────────────────────────
            try:
                cal = t.calendar
                if cal is not None:
                    # yfinance renvoie un dict ou un DataFrame selon la version
                    if isinstance(cal, dict):
                        ed_raw = cal.get("Earnings Date")
                    else:
                        # DataFrame avec colonnes en index ou une ligne
                        ed_raw = None
                        try:
                            ed_raw = cal.iloc[0]["Earnings Date"] if "Earnings Date" in cal.columns else None
                        except Exception:
                            pass

                    # Ignorer les listes vides ou valeurs None
                    if ed_raw is not None and ed_raw != [] and ed_raw != "":
                        if isinstance(ed_raw, (list, tuple)):
                            ed_raw = ed_raw[0] if len(ed_raw) > 0 else None
                        if ed_raw is None:
                            raise ValueError("empty")
                        # Convertir en date
                        if hasattr(ed_raw, "date"):
                            ed_str = ed_raw.date().isoformat()
                        else:
                            ed_str = str(ed_raw)[:10]
                        if len(ed_str) < 10 or ed_str < "2000-01-01":
                            raise ValueError("invalid date")
                        if ed_str >= today_str:
                            events.append({
                                "ticker": ticker,
                                "type": "earnings",
                                "label": "Résultats",
                                "date": ed_str,
                                "detail": None,
                            })
            except Exception:
                pass

            # ── Ex-dividende ──────────────────────────────────────────────
            try:
                ex_ts = info.get("exDividendDate")
                if ex_ts:
                    ex_date = dt_cls.fromtimestamp(int(ex_ts)).date().isoformat()
                    if ex_date >= today_str:
                        rate = info.get("dividendRate")
                        events.append({
                            "ticker": ticker,
                            "type": "ex_dividend",
                            "label": "Ex-dividende",
                            "date": ex_date,
                            "detail": f"{rate:.2f} €/action" if rate else None,
                        })
            except Exception:
                pass

            # ── Paiement dividende ────────────────────────────────────────
            try:
                pay_ts = info.get("dividendDate")
                if pay_ts:
                    pay_date = dt_cls.fromtimestamp(int(pay_ts)).date().isoformat()
                    if pay_date >= today_str:
                        rate = info.get("dividendRate")
                        events.append({
                            "ticker": ticker,
                            "type": "dividend",
                            "label": "Paiement dividende",
                            "date": pay_date,
                            "detail": f"{rate:.2f} €/action" if rate else None,
                        })
            except Exception:
                pass

        except Exception:
            pass

    events.sort(key=lambda x: x["date"])
    _cache.set(cache_key, events, 21_600)  # cache 6h
    return events


# ETFs sectoriels US (SPDR) comme proxies
_SECTOR_ETFS = {
    "Technology":            "XLK",
    "Healthcare":            "XLV",
    "Financials":            "XLF",
    "Energy":                "XLE",
    "Consumer Disc.":        "XLY",
    "Consumer Staples":      "XLP",
    "Industrials":           "XLI",
    "Utilities":             "XLU",
    "Materials":             "XLB",
    "Real Estate":           "XLRE",
    "Communication":         "XLC",
}

_PERIOD_MAP = {
    "1J": ("2d",  "1d"),
    "1S": ("5d",  "1d"),
    "1M": ("1mo", "1d"),
    "3M": ("3mo", "1d"),
    "1A": ("1y",  "1d"),
}


def _pct_change(series: pd.Series) -> float | None:
    s = series.dropna()
    if len(s) < 2:
        return None
    val = (float(s.iloc[-1]) / float(s.iloc[0]) - 1) * 100
    return round(val, 2) if not math.isnan(val) else None


@router.get("/sector-performance")
async def sector_performance():
    cache_key = _cache_key("sector_perf", "all")
    cached = _cache.get(cache_key)
    if cached is not None:
        return cached

    tickers = list(_SECTOR_ETFS.values())
    result = {sector: {} for sector in _SECTOR_ETFS}

    try:
        # Télécharger 1 an pour tous les secteurs en une seule requête
        raw = yf.download(tickers, period="1y", interval="1d", progress=False, auto_adjust=True)
        close = raw["Close"] if "Close" in raw else pd.DataFrame()

        for sector, etf in _SECTOR_ETFS.items():
            if etf not in close.columns:
                continue
            series = close[etf].dropna()
            for label, (period, _) in _PERIOD_MAP.items():
                if label == "1J":
                    days = 2
                elif label == "1S":
                    days = 6
                elif label == "1M":
                    days = 22
                elif label == "3M":
                    days = 66
                else:  # 1A
                    days = len(series)
                result[sector][label] = _pct_change(series.tail(days))
    except Exception as e:
        pass  # retourne des vides

    _cache.set(cache_key, result, 900)
    return result


@router.get("/sector-medians")
async def sector_medians(sector: str, market: str = "america"):
    return fetcher.get_sector_medians(sector, market)


@router.get("/piotroski/{ticker}")
async def piotroski(ticker: str):
    return fetcher.get_piotroski_data(ticker.upper())


@router.get("/analyst/{ticker}")
async def analyst(ticker: str):
    return fetcher.get_analyst_data(ticker.upper())


@router.get("/ta/{ticker}")
async def ta_analysis(ticker: str, exchange: str = "", country: str = ""):
    return fetcher.get_ta_analysis(ticker.upper(), exchange.upper(), country)


@router.get("/return-matrix/{ticker}")
async def return_matrix(ticker: str):
    return fetcher.get_return_matrix(ticker)


@router.get("/etf-ticker/{ticker}")
async def etf_ticker(ticker: str):
    resolved = fetcher.resolve_etf_ticker(ticker.upper())
    return {"yf_ticker": resolved}


@router.get("/news/{ticker}")
async def get_ticker_news(
    ticker: str,
    company_name: str | None = None,
    limit: int = 30,
):
    from ..services.news import get_news
    news = await get_news(ticker.upper(), company_name, limit)
    return {
        "ticker":       ticker.upper(),
        "count":        len(news),
        "direct_count": sum(1 for n in news if n["relevance"] == "direct"),
        "news":         news,
    }
