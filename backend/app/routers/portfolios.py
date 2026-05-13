from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from ..database import get_db
from ..models import Portfolio, Position, Transaction
from ..services.engine import (
    engine as portfolio_engine, position_summary,
    compute_portfolio_history, compute_benchmark_twr_series,
    compute_mwr, invalidate_portfolio_history_cache,
)
from ..services.fetcher import fetcher

router = APIRouter(prefix="/portfolios", tags=["portfolios"])

RISK_BENCHMARK = {
    "conservative": "^FCHI",
    "balanced":     "IWDA.AS",
    "aggressive":   "^IXIC",
    "custom":       "^GSPC",
}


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


async def _default_portfolio_id(db: AsyncSession) -> int:
    res = await db.execute(
        select(Portfolio).where(Portfolio.is_default == True).limit(1)  # noqa: E712
    )
    p = res.scalar_one_or_none()
    if not p:
        res2 = await db.execute(select(Portfolio).limit(1))
        p = res2.scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=500, detail="Aucun portefeuille trouvé")
    return p.id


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
    total_pnl = total_mval - total_cost
    pnl_pct = total_pnl / total_cost * 100 if total_cost else 0

    return {
        "market_value": round(total_mval, 2),
        "total_pnl": round(total_pnl, 2),
        "total_pnl_pct": round(pnl_pct, 2),
        "positions_count": len(summaries),
    }


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("")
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


@router.post("", status_code=201)
async def create_portfolio(data: PortfolioCreate, db: AsyncSession = Depends(get_db)):
    if (await db.execute(select(Portfolio).where(Portfolio.name == data.name))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Un portefeuille avec ce nom existe déjà")
    benchmark = data.benchmark or RISK_BENCHMARK.get(data.risk_profile, "^GSPC")
    p = Portfolio(
        name=data.name, description=data.description, color=data.color,
        risk_profile=data.risk_profile, benchmark=benchmark, is_default=data.is_default,
    )
    if data.is_default:
        await db.execute(
            select(Portfolio).where(Portfolio.is_default == True)  # noqa: E712
        )
        # Retirer le flag par défaut des autres
        others = (await db.execute(select(Portfolio))).scalars().all()
        for o in others:
            o.is_default = False
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return {"id": p.id, "name": p.name, "color": p.color}


@router.put("/{portfolio_id}")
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


@router.patch("/{portfolio_id}/set-default", status_code=200)
async def set_default(portfolio_id: int, db: AsyncSession = Depends(get_db)):
    portfolios = (await db.execute(select(Portfolio))).scalars().all()
    for p in portfolios:
        p.is_default = (p.id == portfolio_id)
    await db.commit()
    return {"default_id": portfolio_id}


@router.delete("/{portfolio_id}", status_code=204)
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
        # Transférer positions et transactions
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
        # Supprimer tout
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


@router.get("/{portfolio_id}/summary")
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


@router.get("/{portfolio_id}/history")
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

    # Calcul historique + TWR
    data = compute_portfolio_history(tx_list, period=period, portfolio_id=portfolio_id)

    # Benchmark TWR (même base temporelle, pas de cash flows → TWR = performance prix)
    if data["portfolio"] and p.benchmark:
        start_date = data["stats"].get("start_date", data["portfolio"][0]["date"])
        bench_series = compute_benchmark_twr_series(p.benchmark, start_date)
        data["benchmark"] = bench_series
        data["benchmark_ticker"] = p.benchmark

    # MWR (Money-Weighted Return = TRI)
    current_value = data["portfolio"][-1]["market_value"] if data["portfolio"] else 0
    mwr = compute_mwr(tx_list, current_value) if current_value > 0 else None
    data["stats"]["mwr"] = mwr

    # Cash flow events pour les marqueurs ▲▼
    data["cash_flow_events"] = data.get("cash_flow_events", [])

    return data
