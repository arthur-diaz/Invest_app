from fastapi import APIRouter, Query
from typing import Optional

router = APIRouter(prefix="/screener", tags=["screener"])


@router.get("/etf-taxonomy")
async def etf_taxonomy():
    from ..services.fetcher import fetcher
    return fetcher.get_etf_taxonomy()


@router.get("/etf")
async def screen_etf(
    country: Optional[str] = None,
    asset_class: Optional[str] = None,
    category: Optional[str] = None,
    focus: Optional[str] = None,
    niche: Optional[str] = None,
    holdings_region: Optional[str] = None,
    actively_managed: Optional[int] = None,
    currency_hedged_flag: Optional[int] = None,
    leverage_filter: Optional[str] = None,
    aum_min: Optional[float] = None,
    expense_ratio_max: Optional[float] = None,
    dividend_yield_min: Optional[float] = None,
    recommend_filter: Optional[str] = None,
    above_ma200: Optional[bool] = None,
    pea_eligible: Optional[bool] = None,
    sort_by: str = "aum",
    sort_order: str = "desc",
):
    from ..services.fetcher import fetcher

    filters = {
        "country":              country,
        "asset_class":          asset_class,
        "category":             category,
        "focus":                focus,
        "niche":                niche,
        "holdings_region":      holdings_region,
        "actively_managed":     actively_managed,
        "currency_hedged_flag": currency_hedged_flag,
        "leverage_filter":      leverage_filter,
        "aum_min":              aum_min,
        "expense_ratio_max":    expense_ratio_max,
        "dividend_yield_min":   dividend_yield_min,
        "recommend_filter":     recommend_filter,
        "above_ma200":          above_ma200,
    }
    filters = {k: v for k, v in filters.items() if v is not None}

    results = fetcher.screen_etfs(filters)

    if pea_eligible is True:
        results = [r for r in results if r.get("pea_eligible") is True]

    reverse = sort_order == "desc"
    key_map = {
        "aum": "aum", "price": "price", "expense_ratio": "expense_ratio",
        "dividend_yield": "dividend_yield", "change": "change_pct",
        "perf_1m": "perf_1m", "perf_1y": "perf_1y",
        "recommend_all": "recommend_all", "rel_volume": "rel_volume",
    }
    sort_key = key_map.get(sort_by, "aum")
    results.sort(key=lambda x: (x.get(sort_key) or 0), reverse=reverse)

    return {"count": len(results), "results": results}


@router.get("")
async def screen(
    country: Optional[str] = None,
    sector: Optional[str] = None,
    industry: Optional[str] = None,
    market_cap_min: Optional[float] = None,
    market_cap_max: Optional[float] = None,
    pe_max: Optional[float] = None,
    dividend_yield_min: Optional[float] = None,
    rsi_min: Optional[float] = None,
    rsi_max: Optional[float] = None,
    above_ma200: Optional[bool] = None,
    pea_eligible: Optional[bool] = None,
    rev_growth_min: Optional[float] = None,
    net_margin_min: Optional[float] = None,
    roe_min: Optional[float] = None,
    de_max: Optional[float] = None,
    recommend_filter: Optional[str] = None,
    rec_mark_min: Optional[float] = None,
    rel_vol_min: Optional[float] = None,
    sort_by: str = "market_cap",
    sort_order: str = "desc",
):
    from ..services.fetcher import fetcher

    filters = {
        "country": country, "sector": sector, "industry": industry,
        "market_cap_min": market_cap_min, "market_cap_max": market_cap_max,
        "pe_max": pe_max, "dividend_yield_min": dividend_yield_min,
        "rsi_min": rsi_min, "rsi_max": rsi_max, "above_ma200": above_ma200,
        "rev_growth_min": rev_growth_min, "net_margin_min": net_margin_min,
        "roe_min": roe_min, "de_max": de_max,
        "recommend_filter": recommend_filter,
        "rec_mark_min": rec_mark_min, "rel_vol_min": rel_vol_min,
    }
    filters = {k: v for k, v in filters.items() if v is not None}

    results = fetcher.screen_stocks(filters)

    # Filtre PEA (post-heuristique)
    if pea_eligible is True:
        results = [r for r in results if r.get("pea_eligible") is True]

    reverse = sort_order == "desc"
    key_map = {
        "market_cap": "market_cap", "price": "price",
        "pe_ratio": "pe_ratio", "dividend_yield": "dividend_yield",
        "rsi": "rsi", "change": "change_pct",
    }
    sort_key = key_map.get(sort_by, "market_cap")
    results.sort(key=lambda x: (x.get(sort_key) or 0), reverse=reverse)

    return {"count": len(results), "results": results}
