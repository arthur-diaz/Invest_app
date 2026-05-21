from fastapi import APIRouter
from ..services.macro import get_macro_overview, get_market_indicators, get_countries_data, get_ecb_data

router = APIRouter(prefix="/macro", tags=["macro"])


@router.get("/overview")
async def macro_overview():
    """Toutes les données macro en une requête (marché + pays + BCE)."""
    return await get_macro_overview()


@router.get("/market")
async def market_indicators():
    """VIX, DXY, taux obligataires, matières premières — TTL 30min."""
    return await get_market_indicators()


@router.get("/countries")
async def countries_data():
    """Inflation, chômage, PIB, taux directeurs G7+Chine via FRED — TTL 4h."""
    return await get_countries_data()


@router.get("/ecb")
async def ecb_data():
    """Taux directeur BCE officiel — TTL 6h."""
    return await get_ecb_data()
