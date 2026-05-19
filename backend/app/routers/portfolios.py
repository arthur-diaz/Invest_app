"""
Routers portfolio & portfolios (fusionnés).

- portfolios_router : CRUD multi-portefeuilles (/portfolios)
- portfolio_router  : positions, transactions, métriques, watchlist (/portfolio)
"""
from fastapi import APIRouter, Depends, HTTPException, Query as QParam
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, date

from ..database import get_db
from ..models import Portfolio, Position, Transaction, Watchlist, WatchlistGroup, WatchlistItem
from ..services.engine import (
    engine as portfolio_engine,
    position_summary, compute_quantity, compute_pmp,
    compute_portfolio_history, compute_benchmark_twr_series,
    compute_mwr, invalidate_portfolio_history_cache,
)
from ..services.fetcher import fetcher

# ── Routeurs ──────────────────────────────────────────────────────────────────

portfolios_router = APIRouter(prefix="/portfolios", tags=["portfolios"])
portfolio_router  = APIRouter(prefix="/portfolio",  tags=["portfolio"])

# Pour la compatibilité avec main.py qui fait `include_router(portfolios.router, ...)`
router = portfolios_router

RISK_BENCHMARK = {
    "conservative": "^FCHI",
    "balanced":     "IWDA.AS",
    "aggressive":   "^IXIC",
    "custom":       "^GSPC",
}

# ── Pydantic schemas ──────────────────────────────────────────────────────────

class PortfolioCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: str = "#4f7fff"
    risk_profile: str = "balanced"
    benchmark: Optional[str] = None
    is_default: bool = False


class PortfolioUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    risk_profile: Optional[str] = None
    benchmark: Optional[str] = None


class TransactionCreate(BaseModel):
    ticker: str
    type: str
    quantity: float = 0.0
    price: float = 0.0
    fees: float = 0.0
    date: date
    notes: Optional[str] = None
    portfolio_id: Optional[int] = None
    name: Optional[str] = None
    asset_type: str = "stock"
    currency: str = "EUR"


class PositionPatch(BaseModel):
    name: Optional[str] = None
    asset_type: Optional[str] = None
    currency: Optional[str] = None
    notes: Optional[str] = None


class WatchlistCreate(BaseModel):
    ticker: str
    name: Optional[str] = None
    notes: Optional[str] = None


class WatchlistGroupCreate(BaseModel):
    name: str


class WatchlistItemCreate(BaseModel):
    ticker: str
    name: Optional[str] = None
    notes: Optional[str] = None

# ── Helpers partagés ──────────────────────────────────────────────────────────

def _tx_to_dict(tx: Transaction) -> dict:
    return {
        "id":         tx.id,
        "ticker":     tx.ticker,
        "type":       tx.type,
        "quantity":   tx.quantity,
        "price":      tx.price,
        "fees":       tx.fees,
        "date":       tx.date if isinstance(tx.date, datetime) else datetime.combine(tx.date, datetime.min.time()),
        "notes":      tx.notes,
        "created_at": tx.created_at,
    }


async def _get_default_portfolio_id(db: AsyncSession) -> int:
    res = await db.execute(
        select(Portfolio).where(Portfolio.is_default == True).limit(1)  # noqa: E712
    )
    p = res.scalar_one_or_none()
    if not p:
        res2 = await db.execute(select(Portfolio).limit(1))
        p = res2.scalar_one_or_none()
    return p.id if p else None


async def _default_portfolio_id(db: AsyncSession) -> int:
    """Alias strict qui lève une exception si aucun portfolio n'existe."""
    pid = await _get_default_portfolio_id(db)
    if not pid:
        raise HTTPException(status_code=500, detail="Aucun portefeuille trouvé")
    return pid


async def _summaries(
    db: AsyncSession,
    include_closed: bool = False,
    portfolio_id: Optional[int] = None,
) -> list:
    q = select(Position)
    if not include_closed:
        q = q.where(Position.closed == False)  # noqa: E712
    if portfolio_id:
        q = q.where(Position.portfolio_id == portfolio_id)
    positions = (await db.execute(q)).scalars().all()

    summaries = []
    for pos in positions:
        txs = (await db.execute(
            select(Transaction)
            .where(Transaction.ticker == pos.ticker,
                   Transaction.portfolio_id == pos.portfolio_id)
            .order_by(Transaction.date)
        )).scalars().all()
        quote = fetcher.get_quote(pos.ticker)
        s = position_summary(
            {"ticker": pos.ticker, "name": pos.name, "asset_type": pos.asset_type,
             "currency": pos.currency, "notes": pos.notes},
            [_tx_to_dict(t) for t in txs],
            quote,
        )
        s["portfolio_id"] = pos.portfolio_id
        summaries.append(s)
    return summaries


async def _enrich_summaries(summaries: list) -> list:
    total = sum(s["market_value"] for s in summaries)
    for s in summaries:
        s["weight"] = round(s["market_value"] / total * 100, 2) if total else 0
    return summaries


async def _portfolio_metrics(portfolio_id: int, db: AsyncSession) -> dict:
    txs = (await db.execute(
        select(Transaction)
        .where(Transaction.portfolio_id == portfolio_id)
        .order_by(Transaction.date)
    )).scalars().all()

    positions = (await db.execute(
        select(Position)
        .where(Position.portfolio_id == portfolio_id, Position.closed == False)  # noqa: E712
    )).scalars().all()

    def _tx_dict(t):
        return {"id": t.id, "ticker": t.ticker, "type": t.type, "quantity": t.quantity,
                "price": t.price, "fees": t.fees, "date": t.date, "notes": t.notes}

    summaries = []
    for pos in positions:
        pos_txs = [_tx_dict(t) for t in txs if t.ticker == pos.ticker]
        quote = fetcher.get_quote(pos.ticker)
        s = position_summary(
            {"ticker": pos.ticker, "name": pos.name, "asset_type": pos.asset_type,
             "currency": pos.currency},
            pos_txs, quote,
        )
        summaries.append(s)

    if not summaries:
        return {"market_value": 0, "total_pnl": 0, "total_pnl_pct": 0, "positions_count": 0}

    total_mval = sum(s["market_value"] for s in summaries)
    total_cost = sum(s["cost_basis"] for s in summaries)
    total_pnl  = total_mval - total_cost
    pnl_pct    = total_pnl / total_cost * 100 if total_cost else 0

    return {
        "market_value":     round(total_mval, 2),
        "total_pnl":        round(total_pnl, 2),
        "total_pnl_pct":    round(pnl_pct, 2),
        "positions_count":  len(summaries),
    }

# ══════════════════════════════════════════════════════════════════════════════
# PORTFOLIOS CRUD  (/portfolios)
# ══════════════════════════════════════════════════════════════════════════════

@portfolios_router.get("")
async def list_portfolios(db: AsyncSession = Depends(get_db)):
    portfolios = (await db.execute(
        select(Portfolio).order_by(Portfolio.created_at)
    )).scalars().all()
    result = []
    for p in portfolios:
        metrics = await _portfolio_metrics(p.id, db)
        result.append({
            "id": p.id, "name": p.name, "description": p.description,
            "color": p.color, "risk_profile": p.risk_profile, "benchmark": p.benchmark,
            "is_default": p.is_default,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            **metrics,
        })
    return result


@portfolios_router.post("", status_code=201)
async def create_portfolio(data: PortfolioCreate, db: AsyncSession = Depends(get_db)):
    if (await db.execute(select(Portfolio).where(Portfolio.name == data.name))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Un portefeuille avec ce nom existe déjà")
    benchmark = data.benchmark or RISK_BENCHMARK.get(data.risk_profile, "^GSPC")
    p = Portfolio(
        name=data.name, description=data.description, color=data.color,
        risk_profile=data.risk_profile, benchmark=benchmark, is_default=data.is_default,
    )
    if data.is_default:
        others = (await db.execute(select(Portfolio))).scalars().all()
        for o in others:
            o.is_default = False
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return {"id": p.id, "name": p.name, "color": p.color}


@portfolios_router.put("/{portfolio_id}")
async def update_portfolio(portfolio_id: int, data: PortfolioUpdate, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Portfolio).where(Portfolio.id == portfolio_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="Portefeuille introuvable")
    if data.name is not None:         p.name = data.name
    if data.description is not None:  p.description = data.description
    if data.color is not None:        p.color = data.color
    if data.risk_profile is not None: p.risk_profile = data.risk_profile
    if data.benchmark is not None:    p.benchmark = data.benchmark
    p.updated_at = datetime.utcnow()
    await db.commit()
    return {"id": p.id, "name": p.name}


@portfolios_router.patch("/{portfolio_id}/set-default", status_code=200)
async def set_default(portfolio_id: int, db: AsyncSession = Depends(get_db)):
    portfolios = (await db.execute(select(Portfolio))).scalars().all()
    for p in portfolios:
        p.is_default = (p.id == portfolio_id)
    await db.commit()
    return {"default_id": portfolio_id}


@portfolios_router.delete("/{portfolio_id}", status_code=204)
async def delete_portfolio(
    portfolio_id: int,
    migrate_to: Optional[int] = None,
    db: AsyncSession = Depends(get_db),
):
    count = (await db.execute(func.count(Portfolio.id))).scalar() or 0
    if count <= 1:
        raise HTTPException(status_code=400, detail="Impossible de supprimer le seul portefeuille")
    p = (await db.execute(select(Portfolio).where(Portfolio.id == portfolio_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="Portefeuille introuvable")

    if migrate_to:
        positions = (await db.execute(
            select(Position).where(Position.portfolio_id == portfolio_id)
        )).scalars().all()
        for pos in positions:
            pos.portfolio_id = migrate_to
        txs = (await db.execute(
            select(Transaction).where(Transaction.portfolio_id == portfolio_id)
        )).scalars().all()
        for tx in txs:
            tx.portfolio_id = migrate_to
    else:
        txs = (await db.execute(
            select(Transaction).where(Transaction.portfolio_id == portfolio_id)
        )).scalars().all()
        for tx in txs:
            await db.delete(tx)
        positions = (await db.execute(
            select(Position).where(Position.portfolio_id == portfolio_id)
        )).scalars().all()
        for pos in positions:
            await db.delete(pos)

    await db.delete(p)
    await db.commit()


@portfolios_router.get("/{portfolio_id}/summary")
async def portfolio_summary(portfolio_id: int, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Portfolio).where(Portfolio.id == portfolio_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="Portefeuille introuvable")
    metrics = await _portfolio_metrics(portfolio_id, db)
    return {
        "id": p.id, "name": p.name, "color": p.color,
        "benchmark": p.benchmark, "risk_profile": p.risk_profile,
        **metrics,
    }


@portfolios_router.get("/{portfolio_id}/history")
async def portfolio_history(
    portfolio_id: int,
    period: str = "1y",
    db: AsyncSession = Depends(get_db),
):
    p = (await db.execute(select(Portfolio).where(Portfolio.id == portfolio_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="Portefeuille introuvable")

    txs = (await db.execute(
        select(Transaction)
        .where(Transaction.portfolio_id == portfolio_id)
        .order_by(Transaction.date)
    )).scalars().all()

    tx_list = [
        {"ticker": t.ticker, "type": t.type, "quantity": t.quantity,
         "price": t.price, "fees": t.fees, "date": t.date}
        for t in txs
    ]

    data = compute_portfolio_history(tx_list, period=period, portfolio_id=portfolio_id)

    if data["portfolio"] and p.benchmark:
        start_date = data["stats"].get("start_date", data["portfolio"][0]["date"])
        bench_series = compute_benchmark_twr_series(p.benchmark, start_date)
        data["benchmark"] = bench_series
        data["benchmark_ticker"] = p.benchmark

    current_value = data["portfolio"][-1]["market_value"] if data["portfolio"] else 0
    mwr = compute_mwr(tx_list, current_value) if current_value > 0 else None
    data["stats"]["mwr"] = mwr
    data["cash_flow_events"] = data.get("cash_flow_events", [])

    return data

# ══════════════════════════════════════════════════════════════════════════════
# PORTFOLIO OPERATIONS  (/portfolio)
# ══════════════════════════════════════════════════════════════════════════════

# ── Transactions ──────────────────────────────────────────────────────────────

@portfolio_router.post("/transactions", status_code=201)
async def create_transaction(data: TransactionCreate, db: AsyncSession = Depends(get_db)):
    ticker = data.ticker.upper()
    pf_id  = data.portfolio_id or await _get_default_portfolio_id(db)

    res = await db.execute(
        select(Position).where(Position.ticker == ticker, Position.portfolio_id == pf_id)
    )
    pos = res.scalar_one_or_none()
    if not pos:
        pos = Position(
            ticker=ticker, portfolio_id=pf_id,
            name=data.name, asset_type=data.asset_type, currency=data.currency,
        )
        db.add(pos)
        await db.flush()

    tx_date = datetime.combine(data.date, datetime.min.time()) if isinstance(data.date, date) else data.date
    tx = Transaction(
        ticker=ticker, portfolio_id=pf_id, type=data.type,
        quantity=data.quantity, price=data.price, fees=data.fees,
        date=tx_date, notes=data.notes,
    )
    db.add(tx)
    await db.flush()

    if pf_id:
        invalidate_portfolio_history_cache(pf_id)

    all_txs = (await db.execute(
        select(Transaction)
        .where(Transaction.ticker == ticker, Transaction.portfolio_id == pf_id)
        .order_by(Transaction.date)
    )).scalars().all()
    qty = compute_quantity([_tx_to_dict(t) for t in all_txs])
    pos.closed = qty <= 1e-8
    pos.updated_at = datetime.utcnow()

    await db.commit()

    quote = fetcher.get_quote(ticker)
    return position_summary(
        {"ticker": ticker, "name": pos.name, "asset_type": pos.asset_type,
         "currency": pos.currency, "notes": pos.notes},
        [_tx_to_dict(t) for t in all_txs],
        quote,
    )


@portfolio_router.get("/transactions")
async def list_transactions(ticker: str = QParam(...), db: AsyncSession = Depends(get_db)):
    txs = (await db.execute(
        select(Transaction)
        .where(Transaction.ticker == ticker.upper())
        .order_by(Transaction.date)
    )).scalars().all()
    return [_tx_to_dict(t) for t in txs]


@portfolio_router.delete("/transactions/{tx_id}", status_code=200)
async def delete_transaction(tx_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Transaction).where(Transaction.id == tx_id))
    tx  = res.scalar_one_or_none()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction introuvable")
    ticker = tx.ticker
    pf_id  = tx.portfolio_id
    await db.delete(tx)
    await db.flush()

    if pf_id:
        invalidate_portfolio_history_cache(pf_id)

    remaining = (await db.execute(
        select(Transaction)
        .where(Transaction.ticker == ticker, Transaction.portfolio_id == pf_id)
        .order_by(Transaction.date)
    )).scalars().all()
    qty = compute_quantity([_tx_to_dict(t) for t in remaining])

    pos_res = await db.execute(
        select(Position).where(Position.ticker == ticker, Position.portfolio_id == pf_id)
    )
    pos = pos_res.scalar_one_or_none()
    if pos:
        pos.closed = qty <= 1e-8
        pos.updated_at = datetime.utcnow()

    await db.commit()

    if not remaining or qty <= 1e-8:
        return {"closed": True, "ticker": ticker}

    quote = fetcher.get_quote(ticker)
    return position_summary(
        {"ticker": ticker, "name": pos.name if pos else None,
         "asset_type": pos.asset_type if pos else "stock",
         "currency": pos.currency if pos else "EUR"},
        [_tx_to_dict(t) for t in remaining],
        quote,
    )

# ── Positions ─────────────────────────────────────────────────────────────────

@portfolio_router.get("/positions")
async def list_positions(
    include_closed: bool = False,
    portfolio_id: Optional[int] = None,
    db: AsyncSession = Depends(get_db),
):
    pf_id = portfolio_id or await _get_default_portfolio_id(db)
    sums  = await _summaries(db, include_closed, portfolio_id=pf_id)
    return await _enrich_summaries(sums)


@portfolio_router.get("/positions/{ticker}")
async def get_position(ticker: str, db: AsyncSession = Depends(get_db)):
    ticker = ticker.upper()
    res = await db.execute(select(Position).where(Position.ticker == ticker))
    pos = res.scalar_one_or_none()
    if not pos:
        raise HTTPException(status_code=404, detail="Position introuvable")
    txs = (await db.execute(
        select(Transaction).where(Transaction.ticker == ticker).order_by(Transaction.date)
    )).scalars().all()
    quote   = fetcher.get_quote(ticker)
    summary = position_summary(
        {"ticker": ticker, "name": pos.name, "asset_type": pos.asset_type,
         "currency": pos.currency, "notes": pos.notes},
        [_tx_to_dict(t) for t in txs],
        quote,
    )
    summary["transactions"] = [_tx_to_dict(t) for t in txs]
    return summary


@portfolio_router.patch("/positions/{ticker}")
async def patch_position(ticker: str, data: PositionPatch, db: AsyncSession = Depends(get_db)):
    ticker = ticker.upper()
    res = await db.execute(select(Position).where(Position.ticker == ticker))
    pos = res.scalar_one_or_none()
    if not pos:
        raise HTTPException(status_code=404, detail="Position introuvable")
    if data.name is not None:       pos.name       = data.name
    if data.asset_type is not None: pos.asset_type = data.asset_type
    if data.currency is not None:   pos.currency   = data.currency
    if data.notes is not None:      pos.notes      = data.notes
    pos.updated_at = datetime.utcnow()
    await db.commit()
    return {"ticker": ticker, "updated": True}


@portfolio_router.delete("/positions/{ticker}", status_code=204)
async def delete_position(
    ticker: str, confirm: bool = False, db: AsyncSession = Depends(get_db),
):
    if not confirm:
        raise HTTPException(status_code=400, detail="Ajoutez ?confirm=true pour confirmer la suppression")
    ticker = ticker.upper()
    res = await db.execute(select(Position).where(Position.ticker == ticker))
    pos = res.scalar_one_or_none()
    if not pos:
        raise HTTPException(status_code=404, detail="Position introuvable")
    txs = (await db.execute(select(Transaction).where(Transaction.ticker == ticker))).scalars().all()
    for tx in txs:
        await db.delete(tx)
    await db.delete(pos)
    await db.commit()

# ── Métriques portefeuille ────────────────────────────────────────────────────

@portfolio_router.get("/value")
async def portfolio_value(portfolio_id: Optional[int] = None, db: AsyncSession = Depends(get_db)):
    pf_id = portfolio_id or await _get_default_portfolio_id(db)
    sums  = await _summaries(db, portfolio_id=pf_id)
    sums  = await _enrich_summaries(sums)
    return portfolio_engine.compute_portfolio_value(sums)


@portfolio_router.get("/performance")
async def portfolio_performance(portfolio_id: Optional[int] = None, db: AsyncSession = Depends(get_db)):
    pf_id = portfolio_id or await _get_default_portfolio_id(db)
    sums  = await _summaries(db, portfolio_id=pf_id)
    if not sums:
        return {}
    return portfolio_engine.compute_performance(sums)


@portfolio_router.get("/allocation")
async def portfolio_allocation(portfolio_id: Optional[int] = None, db: AsyncSession = Depends(get_db)):
    pf_id = portfolio_id or await _get_default_portfolio_id(db)
    sums  = await _summaries(db, portfolio_id=pf_id)
    if not sums:
        return {}
    return portfolio_engine.compute_allocation(sums)


@portfolio_router.get("/risk")
async def portfolio_risk(portfolio_id: Optional[int] = None, db: AsyncSession = Depends(get_db)):
    pf_id = portfolio_id or await _get_default_portfolio_id(db)
    sums  = await _summaries(db, portfolio_id=pf_id)
    if not sums:
        return {}
    return portfolio_engine.compute_risk_metrics(sums)

# ── Watchlist (flat legacy) ───────────────────────────────────────────────────

@portfolio_router.get("/watchlist")
async def list_watchlist(db: AsyncSession = Depends(get_db)):
    items    = (await db.execute(select(Watchlist))).scalars().all()
    enriched = []
    for w in items:
        q = fetcher.get_quote(w.ticker)
        enriched.append({
            "id": w.id, "ticker": w.ticker, "name": w.name or q.get("name"),
            "notes": w.notes, "added_at": w.added_at.isoformat() if w.added_at else None,
            "price": q.get("price"), "change_pct": q.get("change_pct"),
        })
    return enriched


@portfolio_router.post("/watchlist", status_code=201)
async def add_to_watchlist(data: WatchlistCreate, db: AsyncSession = Depends(get_db)):
    existing = (await db.execute(
        select(Watchlist).where(Watchlist.ticker == data.ticker.upper())
    )).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Ticker already in watchlist")
    item = Watchlist(ticker=data.ticker.upper(), name=data.name, notes=data.notes)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {"id": item.id, "ticker": item.ticker, "name": item.name}


@portfolio_router.delete("/watchlist/{item_id}", status_code=204)
async def remove_from_watchlist(item_id: int, db: AsyncSession = Depends(get_db)):
    item = (await db.execute(select(Watchlist).where(Watchlist.id == item_id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Watchlist item not found")
    await db.delete(item)
    await db.commit()

# ── Watchlist groups ──────────────────────────────────────────────────────────

@portfolio_router.get("/watchlist/groups")
async def list_groups(db: AsyncSession = Depends(get_db)):
    groups = (await db.execute(
        select(WatchlistGroup).order_by(WatchlistGroup.created_at)
    )).scalars().all()
    out = []
    for g in groups:
        count = len((await db.execute(
            select(WatchlistItem).where(WatchlistItem.group_id == g.id)
        )).scalars().all())
        out.append({"id": g.id, "name": g.name, "count": count,
                    "created_at": g.created_at.isoformat() if g.created_at else None})
    return out


@portfolio_router.post("/watchlist/groups", status_code=201)
async def create_group(data: WatchlistGroupCreate, db: AsyncSession = Depends(get_db)):
    if (await db.execute(select(WatchlistGroup).where(WatchlistGroup.name == data.name))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Watchlist already exists")
    g = WatchlistGroup(name=data.name)
    db.add(g)
    await db.commit()
    await db.refresh(g)
    return {"id": g.id, "name": g.name, "count": 0}


@portfolio_router.delete("/watchlist/groups/{group_id}", status_code=204)
async def delete_group(group_id: int, db: AsyncSession = Depends(get_db)):
    g = (await db.execute(select(WatchlistGroup).where(WatchlistGroup.id == group_id))).scalar_one_or_none()
    if not g:
        raise HTTPException(status_code=404, detail="Watchlist not found")
    await db.delete(g)
    await db.commit()


@portfolio_router.get("/watchlist/groups/{group_id}/items")
async def get_group_items(group_id: int, db: AsyncSession = Depends(get_db)):
    items    = (await db.execute(
        select(WatchlistItem).where(WatchlistItem.group_id == group_id).order_by(WatchlistItem.added_at)
    )).scalars().all()
    enriched = []
    for w in items:
        q = fetcher.get_quote(w.ticker)
        enriched.append({
            "id": w.id, "ticker": w.ticker, "name": w.name or q.get("name"),
            "notes": w.notes, "added_at": w.added_at.isoformat() if w.added_at else None,
            "price": q.get("price"), "change": q.get("change"),
            "change_pct": q.get("change_pct"), "volume": q.get("volume"),
            "market_cap": q.get("market_cap"), "pe_ratio": q.get("pe_ratio"),
            "dividend_yield": q.get("dividend_yield"),
            "week_52_high": q.get("week_52_high"), "week_52_low": q.get("week_52_low"),
            "currency": q.get("currency"),
        })
    return enriched


@portfolio_router.post("/watchlist/groups/{group_id}/items", status_code=201)
async def add_item_to_group(group_id: int, data: WatchlistItemCreate, db: AsyncSession = Depends(get_db)):
    if not (await db.execute(select(WatchlistGroup).where(WatchlistGroup.id == group_id))).scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Watchlist not found")
    if (await db.execute(
        select(WatchlistItem).where(WatchlistItem.group_id == group_id, WatchlistItem.ticker == data.ticker.upper())
    )).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Ticker already in this watchlist")
    item = WatchlistItem(group_id=group_id, ticker=data.ticker.upper(), name=data.name, notes=data.notes)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {"id": item.id, "ticker": item.ticker, "name": item.name, "group_id": group_id}


@portfolio_router.delete("/watchlist/groups/{group_id}/items/{item_id}", status_code=204)
async def remove_item_from_group(group_id: int, item_id: int, db: AsyncSession = Depends(get_db)):
    item = (await db.execute(
        select(WatchlistItem).where(WatchlistItem.id == item_id, WatchlistItem.group_id == group_id)
    )).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    await db.delete(item)
    await db.commit()
