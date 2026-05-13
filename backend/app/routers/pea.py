from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from ..services.pea_eligibility import (
    load_pea_json, save_pea_json, check_pea_eligibility,
)

router = APIRouter(prefix="/pea", tags=["pea"])


class PEAEntry(BaseModel):
    ticker: str
    eligible: bool
    asset_type: str = "stock"   # "stock" | "etf"
    notes: Optional[str] = None


@router.get("/list")
async def get_pea_list():
    return load_pea_json()


@router.post("/list", status_code=201)
async def add_to_pea_list(entry: PEAEntry):
    data = load_pea_json()
    t = entry.ticker.upper().strip()

    if entry.asset_type == "etf":
        key = "etf_eligible" if entry.eligible else "etf_ineligible"
        other = "etf_ineligible" if entry.eligible else "etf_eligible"
    else:
        key = "stocks"
        other = None

    # Retirer de la liste opposée si besoin
    if other and t in [x.upper() for x in data.get(other, [])]:
        data[other] = [x for x in data[other] if x.upper() != t]

    if t not in [x.upper() for x in data.get(key, [])]:
        data.setdefault(key, []).append(t)

    save_pea_json(data)
    return {"added": t, "list": key}


@router.get("/check/{ticker}")
async def check_ticker(ticker: str, country: Optional[str] = None, asset_type: str = "stock"):
    result = check_pea_eligibility(ticker, country=country, asset_type=asset_type)
    return {"ticker": ticker.upper(), **result}
