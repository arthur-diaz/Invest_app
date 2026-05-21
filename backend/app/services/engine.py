import logging
import math
import json
from collections import deque
from datetime import datetime, date as date_type, timedelta
from typing import Optional
import numpy as np
import pandas as pd
import yfinance as yf
from .fetcher import fetcher, _cache, _cache_key

logger = logging.getLogger(__name__)

RISK_FREE    = 0.03
TRADING_DAYS = 252


# ── Calculs sur transactions ──────────────────────────────────────────────────

def _sort(txs: list) -> list:
    return sorted(txs, key=lambda t: t.get("date") or datetime.min)


def compute_quantity(transactions: list) -> float:
    """Quantité nette = achats - ventes, avec splits appliqués."""
    qty = 0.0
    for tx in _sort(transactions):
        t = tx["type"]
        if t == "buy":
            qty += tx["quantity"]
        elif t == "sell":
            qty -= tx["quantity"]
        elif t == "split":
            qty *= tx["quantity"]   # quantity = ratio (ex: 2 pour un 2-for-1)
    return round(qty, 10)


def compute_pmp(transactions: list) -> float:
    """Prix Moyen Pondéré incluant les frais. Splits ajustent le prix."""
    qty   = 0.0
    cost  = 0.0
    for tx in _sort(transactions):
        t = tx["type"]
        if t == "buy":
            q = tx["quantity"]
            qty  += q
            cost += q * tx["price"] + (tx.get("fees") or 0)
        elif t == "sell":
            if qty > 0:
                unit_cost = cost / qty
                cost -= unit_cost * tx["quantity"]
                qty  -= tx["quantity"]
        elif t == "split":
            ratio = tx["quantity"]
            if ratio and qty:
                qty  *= ratio
                # cost total inchangé, le PMP diminue automatiquement
    return round(cost / qty, 6) if qty > 0 else 0.0


def compute_realized_pnl(transactions: list) -> float:
    """P&L réalisé via méthode FIFO. Splits ajustent la file FIFO."""
    lots     = deque()   # [qty, unit_cost]
    realized = 0.0
    for tx in _sort(transactions):
        t = tx["type"]
        if t == "buy":
            q = tx["quantity"]
            uc = (q * tx["price"] + (tx.get("fees") or 0)) / q if q else 0
            lots.append([q, uc])
        elif t == "sell":
            remaining = tx["quantity"]
            proceeds  = tx["quantity"] * tx["price"] - (tx.get("fees") or 0)
            cost_sold = 0.0
            while remaining > 0 and lots:
                lot_q, lot_uc = lots[0]
                if lot_q <= remaining:
                    cost_sold += lot_q * lot_uc
                    remaining -= lot_q
                    lots.popleft()
                else:
                    cost_sold     += remaining * lot_uc
                    lots[0][0]    -= remaining
                    remaining      = 0
            realized += proceeds - cost_sold
        elif t == "split":
            ratio = tx["quantity"]
            lots = deque([[q * ratio, uc / ratio] for q, uc in lots])
    return round(realized, 4)


def compute_total_fees(transactions: list) -> float:
    return round(sum((tx.get("fees") or 0) for tx in transactions), 4)


def compute_dividends(transactions: list) -> float:
    return round(sum(
        tx["price"] * (tx.get("quantity") or 1)
        for tx in transactions if tx["type"] == "dividend"
    ), 4)


def position_summary(pos_meta: dict, transactions: list, quote: dict) -> dict:
    """Assemble le résumé complet d'une position à partir des transactions."""
    ticker = pos_meta["ticker"]
    qty    = compute_quantity(transactions)
    pmp    = compute_pmp(transactions)
    price  = (quote.get("price") or pmp) if quote else pmp

    cost_basis      = round(pmp * qty, 4)
    market_value    = round(price * qty, 4)
    unreal_pnl      = round(market_value - cost_basis, 4)
    unreal_pnl_pct  = round(unreal_pnl / cost_basis * 100, 4) if cost_basis else 0.0
    real_pnl        = compute_realized_pnl(transactions)
    total_fees      = compute_total_fees(transactions)
    total_divs      = compute_dividends(transactions)

    buys = [t for t in transactions if t["type"] == "buy"]
    dates = [t.get("date") for t in transactions if t.get("date")]

    return {
        "ticker":               ticker,
        "name":                 pos_meta.get("name") or quote.get("name"),
        "asset_type":           pos_meta.get("asset_type", "stock"),
        "currency":             pos_meta.get("currency", "EUR"),
        "notes":                pos_meta.get("notes"),
        "quantity":             round(qty, 6),
        "avg_buy_price":        round(pmp, 4),
        "current_price":        round(price, 4),
        "market_value":         market_value,
        "cost_basis":           cost_basis,
        "unrealized_pnl":       unreal_pnl,
        "unrealized_pnl_pct":   unreal_pnl_pct,
        "realized_pnl":         real_pnl,
        "total_fees":           total_fees,
        "total_dividends":      total_divs,
        "transactions_count":   len(transactions),
        "first_buy_date":       min(t["date"] for t in buys).date().isoformat() if buys else None,
        "last_transaction_date": max(dates).date().isoformat() if dates else None,
        "closed":               qty <= 1e-8,
        "weight":               0.0,   # rempli par l'appelant si nécessaire
    }


# ── PortfolioEngine (métriques agrégées) ─────────────────────────────────────

class PortfolioEngine:

    def compute_portfolio_value(self, summaries: list) -> dict:
        total_cost = sum(s["cost_basis"]   for s in summaries)
        total_mval = sum(s["market_value"] for s in summaries)
        total_pnl  = total_mval - total_cost
        pnl_pct    = total_pnl / total_cost * 100 if total_cost else 0

        by_position = []
        for s in summaries:
            w = round(s["market_value"] / total_mval * 100, 2) if total_mval else 0
            by_position.append({**s, "weight": w, "pnl": s["unrealized_pnl"], "pnl_pct": s["unrealized_pnl_pct"],
                                 "invested": s["cost_basis"], "current": s["market_value"]})

        return {
            "total_invested":  round(total_cost, 2),
            "current_value":   round(total_mval, 2),
            "total_pnl":       round(total_pnl, 2),
            "total_pnl_pct":   round(pnl_pct, 2),
            "by_position":     by_position,
        }

    def compute_performance(self, summaries: list, benchmark: str = "^GSPC") -> dict:
        if not summaries:
            return {}
        try:
            port_ret  = self._portfolio_returns(summaries)
            bench_h   = fetcher.get_history(benchmark, period="2y", interval="1d")
            bench_ret = pd.Series(dtype=float)
            if not bench_h.empty and "Close" in bench_h.columns:
                bench_ret = bench_h.set_index("Date")["Close"].sort_index().pct_change().dropna()

            result = {}
            for label, days in [("1m", 21), ("3m", 63), ("6m", 126), ("1y", 252)]:
                result[f"portfolio_return_{label}"] = self._period_return(port_ret, days)
                result[f"benchmark_return_{label}"]  = self._period_return(bench_ret, days)

            if len(port_ret) > 30 and len(bench_ret) > 30:
                aligned = pd.concat([port_ret.rename("p"), bench_ret.rename("b")], axis=1).dropna()
                if len(aligned) > 10:
                    cov  = aligned.cov()
                    beta = cov.loc["p", "b"] / cov.loc["b", "b"] if cov.loc["b", "b"] else 1
                    alpha = (aligned["p"].mean() - RISK_FREE / TRADING_DAYS) - beta * (
                        aligned["b"].mean() - RISK_FREE / TRADING_DAYS)
                    result["beta"]  = round(float(beta), 4)
                    result["alpha"] = round(float(alpha) * TRADING_DAYS, 4)
                else:
                    result["beta"] = result["alpha"] = None
                excess = port_ret - RISK_FREE / TRADING_DAYS
                sharpe = excess.mean() / excess.std() * math.sqrt(TRADING_DAYS) if excess.std() > 0 else None
                result["sharpe_ratio"] = round(float(sharpe), 4) if sharpe else None
                cum = (1 + port_ret).cumprod()
                result["max_drawdown"]          = round(float(((cum - cum.cummax()) / cum.cummax()).min() * 100), 2)
                result["volatility_annualized"] = round(float(port_ret.std() * math.sqrt(TRADING_DAYS) * 100), 2)
            else:
                result.update({"beta": None, "alpha": None, "sharpe_ratio": None,
                                "max_drawdown": None, "volatility_annualized": None})
            return result
        except Exception as e:
            logger.error("compute_performance: %s", e)
            return {}

    def compute_allocation(self, summaries: list) -> dict:
        total = sum(s["market_value"] for s in summaries)
        by_sector, by_country, by_currency, by_asset = {}, {}, {}, {}
        for s in summaries:
            v = s["market_value"]
            fund = fetcher.get_fundamentals(s["ticker"])
            sector   = fund.get("sector")   or "Unknown"
            country  = fund.get("country")  or "Unknown"
            currency = s.get("currency", "EUR")
            atype    = s.get("asset_type", "stock")
            by_sector[sector]     = by_sector.get(sector, 0) + v
            by_country[country]   = by_country.get(country, 0) + v
            by_currency[currency] = by_currency.get(currency, 0) + v
            by_asset[atype]       = by_asset.get(atype, 0) + v

        def pct(d):
            return {k: round(v / total * 100, 2) for k, v in d.items()} if total else d

        return {"by_sector": pct(by_sector), "by_country": pct(by_country),
                "by_currency": pct(by_currency), "by_asset_type": pct(by_asset)}

    def compute_risk_metrics(self, summaries: list) -> dict:
        if not summaries:
            return {}
        try:
            returns_map, betas = {}, []
            for s in summaries:
                ticker = s["ticker"]
                hist   = fetcher.get_history(ticker, period="1y", interval="1d")
                if not hist.empty and "Close" in hist.columns:
                    returns_map[ticker] = hist.set_index("Date")["Close"].sort_index().pct_change().dropna()
                fund = fetcher.get_fundamentals(ticker)
                if fund.get("beta"):
                    betas.append(float(fund["beta"]))
            portfolio_beta = round(float(np.mean(betas)), 4) if betas else None
            if returns_map:
                df = pd.DataFrame(returns_map).dropna()
                port = df.mean(axis=1) if not df.empty else pd.Series()
                return {
                    "portfolio_beta":       portfolio_beta,
                    "portfolio_volatility": round(float(port.std() * math.sqrt(TRADING_DAYS) * 100), 2) if not port.empty else None,
                    "var_95":               round(float(np.percentile(port, 5) * 100), 4) if not port.empty else None,
                    "correlation_matrix":   df.corr().round(4).to_dict() if len(df.columns) > 1 else None,
                }
            return {"portfolio_beta": portfolio_beta}
        except Exception as e:
            logger.error("compute_risk_metrics: %s", e)
            return {}

    def _portfolio_returns(self, summaries: list) -> pd.Series:
        total_val = sum(s["market_value"] for s in summaries)
        combined  = pd.Series(dtype=float)
        for s in summaries:
            hist = fetcher.get_history(s["ticker"], period="2y", interval="1d")
            if hist.empty or "Close" not in hist.columns:
                continue
            ret    = hist.set_index("Date")["Close"].sort_index().pct_change().dropna()
            weight = s["market_value"] / total_val if total_val else 0
            combined = combined.add(ret * weight, fill_value=0)
        return combined.dropna()

    def _period_return(self, returns: pd.Series, days: int) -> Optional[float]:
        if len(returns) < days:
            return None
        return round(float((1 + returns.tail(days)).prod() - 1) * 100, 2)


engine = PortfolioEngine()


# ── Historique de valeur du portefeuille ──────────────────────────────────────

_PERIOD_DAYS = {"3m": 90, "6m": 180, "1y": 365, "2y": 730}


def _tx_date(tx) -> date_type:
    d = tx.get("date") or tx.get("created_at")
    if isinstance(d, datetime):
        return d.date()
    if isinstance(d, date_type):
        return d
    return datetime.fromisoformat(str(d)).date()


def invalidate_portfolio_history_cache(portfolio_id: int):
    """À appeler après toute modification de transaction."""
    for p in list(_PERIOD_DAYS.keys()) + ["max"]:
        _cache.delete(_cache_key("pf_history", str(portfolio_id), period=p))


def compute_portfolio_history(transactions: list, period: str = "1y", portfolio_id: int = 0) -> dict:
    """
    Reconstitue l'historique jour par jour de la valeur du portefeuille.
    Résultat mis en cache 15 minutes ; invalidé par invalidate_portfolio_history_cache().
    """
    cache_key = _cache_key("pf_history", str(portfolio_id), period=period)
    cached = _cache.get(cache_key)
    if cached is not None:
        return cached

    result = _compute_portfolio_history_inner(transactions, period)
    _cache.set(cache_key, result, 900)
    return result


def _build_price_map(tickers: list, start_date: date_type) -> dict:
    """Télécharge tous les cours en une requête et retourne un dict ticker → pd.Series."""
    today = date_type.today()
    prices = {}
    if not tickers:
        return prices
    try:
        raw = yf.download(
            tickers if len(tickers) > 1 else tickers[0],
            start=start_date,
            end=today + timedelta(days=1),
            progress=False,
            auto_adjust=True,
        )
        if isinstance(raw.columns, pd.MultiIndex):
            close_df = raw["Close"] if "Close" in raw else pd.DataFrame()
        else:
            close_df = raw[["Close"]] if "Close" in raw.columns else pd.DataFrame()
            if len(tickers) == 1 and not close_df.empty:
                close_df.columns = [tickers[0]]
        for t in tickers:
            if t in close_df.columns:
                prices[t] = close_df[t].dropna()
    except Exception as e:
        logger.error("_build_price_map: %s", e)
    return prices


def _add_twr(portfolio_data: list, buy_sell_txs: list, start_date: date_type) -> list:
    """
    Ajoute twr_pct (Time-Weighted Return) à chaque point de portfolio_data.

    Méthode : Modified Dietz journalier.
    Pour chaque jour d :
      daily_return  = (V_d - CF_d) / V_{d-1}  - 1
      twr_factor_d  = twr_factor_{d-1} × (1 + daily_return)
      twr_pct       = (twr_factor - 1) × 100

    CF_d = capital net injecté ce jour (achats - ventes en espèces).
    Seuls les cash flows >= start_date entrent dans le calcul.
    Les positions antérieures sont traitées comme valeur initiale.
    """
    # Construire le map date_str → cash flow net
    cf_map: dict[str, float] = {}
    for tx in buy_sell_txs:
        tx_d = _tx_date(tx)
        if tx_d < start_date:
            continue
        d_str = tx_d.strftime("%Y-%m-%d")
        if tx["type"] == "buy":
            cf = tx["quantity"] * tx["price"] + (tx.get("fees") or 0)
        else:  # sell
            cf = -(tx["quantity"] * tx["price"] - (tx.get("fees") or 0))
        cf_map[d_str] = cf_map.get(d_str, 0.0) + cf

    twr_factor = 1.0
    prev_mv = None

    for d in portfolio_data:
        mv = d["market_value"]
        d_str = d["date"]

        if prev_mv is None:
            daily_return = 0.0
            twr_factor = 1.0
        elif prev_mv > 0:
            cf = cf_map.get(d_str, 0.0)
            mv_before_cf = mv - cf
            daily_return = mv_before_cf / prev_mv - 1
            # Garde-fou : un return > 50% ou < -50% sur une journée est probablement
            # une erreur de données (cours manquant, etc.) → on neutralise
            if not (-0.5 <= daily_return <= 0.5):
                daily_return = 0.0
            twr_factor *= (1 + daily_return)
        else:
            daily_return = 0.0

        d["twr_pct"] = round((twr_factor - 1) * 100, 4)
        d["daily_return"] = round(daily_return * 100, 4)
        prev_mv = mv

    return portfolio_data


def _compute_portfolio_history_inner(transactions: list, period: str) -> dict:
    buy_sell = [t for t in transactions if t.get("type") in ("buy", "sell")]
    if not buy_sell:
        return {"portfolio": [], "benchmark": [], "stats": {}, "cash_flow_events": []}

    sorted_txs = sorted(buy_sell, key=_tx_date)
    first_date = _tx_date(sorted_txs[0])
    today = date_type.today()

    if period in _PERIOD_DAYS:
        start_date = max(first_date, today - timedelta(days=_PERIOD_DAYS[period]))
    else:
        start_date = first_date

    tickers = list(set(t["ticker"] for t in sorted_txs))
    prices = _build_price_map(tickers, start_date)

    # ── Valeurs journalières ──────────────────────────────────────────────────
    date_range = pd.bdate_range(start=start_date, end=today)
    portfolio_data = []

    for d in date_range:
        d_date = d.date()
        txs_to_d = [t for t in sorted_txs if _tx_date(t) <= d_date]
        if not txs_to_d:
            continue

        mkt_val = 0.0
        invested = 0.0
        for ticker in set(t["ticker"] for t in txs_to_d):
            t_txs = [t for t in txs_to_d if t["ticker"] == ticker]
            qty = compute_quantity(t_txs)
            if qty <= 1e-8:
                continue
            pmp = compute_pmp(t_txs)
            invested += qty * pmp
            close_px = pmp
            if ticker in prices:
                s = prices[ticker]
                avail = s[s.index <= d]
                if len(avail) > 0:
                    close_px = float(avail.iloc[-1])
            mkt_val += qty * close_px

        pnl = mkt_val - invested
        portfolio_data.append({
            "date": d.strftime("%Y-%m-%d"),
            "market_value": round(mkt_val, 2),
            "invested_capital": round(invested, 2),
            "unrealized_pnl": round(pnl, 2),
            "unrealized_pnl_pct": round(pnl / invested * 100, 2) if invested else 0.0,
            "daily_return": 0.0,
            "twr_pct": 0.0,
        })

    # ── TWR ───────────────────────────────────────────────────────────────────
    portfolio_data = _add_twr(portfolio_data, sorted_txs, start_date)

    # ── Stats (basées sur TWR) ────────────────────────────────────────────────
    stats = _history_stats_twr(portfolio_data)
    if portfolio_data:
        stats["start_date"] = portfolio_data[0]["date"]
        stats["initial_value"] = portfolio_data[0]["market_value"] or portfolio_data[0]["invested_capital"] or 1.0

    # ── Cash flow events (pour les marqueurs ▲▼ sur le graphique) ────────────
    cf_events = []
    for tx in sorted_txs:
        if _tx_date(tx) >= start_date:
            cf_events.append({
                "date": _tx_date(tx).strftime("%Y-%m-%d"),
                "type": tx["type"],
                "ticker": tx["ticker"],
                "amount": round(tx["quantity"] * tx["price"], 2),
            })

    return {"portfolio": portfolio_data, "benchmark": [], "stats": stats, "cash_flow_events": cf_events}


def _history_stats_twr(data: list) -> dict:
    """Stats de performance basées sur la série TWR."""
    if not data:
        return {}
    twr_values = [d["twr_pct"] for d in data]
    returns    = [d["daily_return"] for d in data[1:] if d["daily_return"] != 0]

    twr_total = twr_values[-1] if twr_values else 0

    # Max drawdown (sur la courbe TWR)
    peak, max_dd = twr_values[0], 0.0
    for v in twr_values:
        if v > peak:
            peak = v
        dd = v - peak
        if dd < max_dd:
            max_dd = dd

    n = len(data)
    ann_ret = ((1 + twr_total / 100) ** (252 / n) - 1) * 100 if n > 1 else 0
    vol = float(np.std(returns) * math.sqrt(252)) if returns else 0
    sharpe = 0.0
    if returns and vol > 0:
        excess = np.mean(returns) - RISK_FREE / TRADING_DAYS * 100
        sharpe = float(excess / (np.std(returns) * math.sqrt(252) / 100))

    best  = max(data, key=lambda x: x["daily_return"])
    worst = min(data, key=lambda x: x["daily_return"])

    return {
        "twr_total":          round(twr_total, 2),
        "annualized_return":  round(ann_ret, 2),
        "max_drawdown":       round(max_dd, 2),
        "volatility":         round(vol, 2),
        "sharpe_ratio":       round(sharpe, 2),
        "best_day":  {"date": best["date"],  "return_pct": round(best["daily_return"], 2)},
        "worst_day": {"date": worst["date"], "return_pct": round(worst["daily_return"], 2)},
    }


def compute_mwr(transactions: list, current_value: float) -> float | None:
    """
    Money-Weighted Return (= TRI / IRR).
    Résout NPV = 0 → r tel que la valeur actualisée des cash flows = 0.
    cash flows : buy = sortie (négatif), sell = entrée (positif), valeur_finale = entrée.
    """
    from scipy.optimize import brentq

    cfs = []
    for tx in transactions:
        if tx.get("type") not in ("buy", "sell"):
            continue
        d = _tx_date(tx)
        if tx["type"] == "buy":
            amount = -(tx["quantity"] * tx["price"] + (tx.get("fees") or 0))
        else:
            amount = tx["quantity"] * tx["price"] - (tx.get("fees") or 0)
        cfs.append((d, amount))

    if not cfs:
        return None
    cfs.sort(key=lambda x: x[0])
    t0 = cfs[0][0]
    t_end = date_type.today()
    T = (t_end - t0).days / 365.25
    if T <= 0:
        return None
    cfs.append((t_end, current_value))

    def npv(r: float) -> float:
        total = 0.0
        for d, amount in cfs:
            t = (d - t0).days / 365.25
            denom = (1 + r) ** t
            if denom == 0:
                return float("inf")
            total += amount / denom
        return total

    try:
        mwr = brentq(npv, -0.999, 10.0, maxiter=200)
        return round(mwr * 100, 2)
    except Exception:
        return None


def compute_benchmark_twr_series(benchmark: str, start_date_str: str) -> list:
    """
    Retourne la série TWR du benchmark : [{date, twr_pct}].
    Pour un benchmark sans cash flows, TWR = simple performance prix.
    Démarre à 0% le même jour que le portefeuille.
    """
    try:
        start = datetime.fromisoformat(start_date_str).date()
        raw = yf.download(
            benchmark,
            start=start,
            end=date_type.today() + timedelta(days=1),
            progress=False,
            auto_adjust=True,
        )
        if raw.empty:
            return []
        if isinstance(raw.columns, pd.MultiIndex):
            close = raw["Close"].iloc[:, 0].dropna() if "Close" in raw else pd.Series()
        else:
            close = raw["Close"].dropna() if "Close" in raw.columns else pd.Series()
        if close.empty:
            return []
        base = float(close.iloc[0])
        if base <= 0:
            return []
        return [
            {"date": idx.strftime("%Y-%m-%d"), "twr_pct": round((float(px) / base - 1) * 100, 4)}
            for idx, px in close.items()
            if float(px) > 0
        ]
    except Exception as e:
        logger.error("compute_benchmark_twr_series %s: %s", benchmark, e)
        return []


def compute_benchmark_history(benchmark: str, start_date_str: str, initial_value: float) -> list:
    """Normalise le benchmark sur la valeur initiale du portefeuille (toujours > 0)."""
    try:
        start = datetime.fromisoformat(start_date_str).date()
        raw = yf.download(benchmark, start=start,
                          end=date_type.today() + timedelta(days=1),
                          progress=False, auto_adjust=True)
        if raw.empty:
            return []
        # Gérer multi-index (yfinance v0.2+)
        if isinstance(raw.columns, pd.MultiIndex):
            close = raw["Close"].iloc[:, 0].dropna() if "Close" in raw else pd.Series()
        else:
            close = raw["Close"].dropna() if "Close" in raw.columns else pd.Series()
        if close.empty:
            return []
        first_px = float(close.iloc[0])
        if first_px <= 0:
            return []
        # Fallback à 100 si initial_value non défini (graphique en base 100)
        base = initial_value if initial_value > 0 else 100.0
        return [
            {"date": idx.strftime("%Y-%m-%d"), "value": round(base * float(px) / first_px, 2)}
            for idx, px in close.items()
            if float(px) > 0
        ]
    except Exception as e:
        logger.error("compute_benchmark_history %s: %s", benchmark, e)
        return []


def _history_stats(data: list) -> dict:
    if not data:
        return {}
    values = [d["market_value"] for d in data]
    returns = [d["daily_return"] for d in data[1:] if d["daily_return"] != 0]

    first_invested = data[0]["invested_capital"] or data[0]["market_value"]
    last_value = data[-1]["market_value"]
    total_ret = (last_value / first_invested - 1) * 100 if first_invested else 0

    # Max drawdown
    peak, max_dd = values[0], 0.0
    for v in values:
        if v > peak:
            peak = v
        dd = (v - peak) / peak * 100 if peak else 0
        if dd < max_dd:
            max_dd = dd

    n = len(data)
    ann_ret = ((last_value / first_invested) ** (252 / n) - 1) * 100 if n > 1 and first_invested > 0 else 0

    vol = float(np.std(returns) * math.sqrt(252)) if returns else 0
    sharpe = 0.0
    if returns and vol > 0:
        excess = np.mean(returns) - RISK_FREE / TRADING_DAYS * 100
        sharpe = float(excess / (np.std(returns) * math.sqrt(252) / 100))

    best = max(data, key=lambda x: x["daily_return"])
    worst = min(data, key=lambda x: x["daily_return"])

    return {
        "total_return": round(total_ret, 2),
        "annualized_return": round(ann_ret, 2),
        "max_drawdown": round(max_dd, 2),
        "volatility": round(vol, 2),
        "sharpe_ratio": round(sharpe, 2),
        "best_day": {"date": best["date"], "return_pct": round(best["daily_return"], 2)},
        "worst_day": {"date": worst["date"], "return_pct": round(worst["daily_return"], 2)},
    }
