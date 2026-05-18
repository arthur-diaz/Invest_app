"""
Module d'éligibilité PEA (Plan d'Épargne en Actions).

Fonctionne par ordre de priorité :
  1. Liste blanche/noire JSON (haute confiance)
  2. Suffixe ticker (haute confiance)
  3. Pays de domiciliation (confiance moyenne)
  4. Inconnu (faible confiance)

⚠ Heuristique uniquement — vérifier auprès du courtier avant d'investir.
"""

import json
import logging
import re
from datetime import datetime
from pathlib import Path

logger = logging.getLogger(__name__)

_DATA_DIR = Path(__file__).parent.parent.parent / "data"
_PEA_JSON = _DATA_DIR / "pea_eligible.json"

# ── Pays dont les entreprises sont éligibles PEA ─────────────────────────────
PEA_ELIGIBLE_COUNTRIES = {
    "France","Germany","Italy","Spain","Netherlands","Belgium","Portugal",
    "Sweden","Finland","Denmark","Austria","Luxembourg","Ireland","Poland",
    "Czech Republic","Hungary","Romania","Greece","Croatia","Slovakia",
    "Slovenia","Estonia","Latvia","Lithuania","Cyprus","Malta","Bulgaria",
    "Norway","Iceland","Liechtenstein",
}

PEA_INELIGIBLE_COUNTRIES = {
    "United States","United Kingdom","Switzerland","Japan","China",
    "Canada","Australia","Hong Kong","South Korea","Brazil","India","Singapore",
    "Taiwan","Russia","Mexico","Indonesia","Turkey","Saudi Arabia","Israel",
}

# ── Suffixes de tickers ──────────────────────────────────────────────────────
ELIGIBLE_EXCHANGE_SUFFIXES = {
    ".PA",".DE",".AS",".BR",".LS",".MI",".MC",".ST",".HE",
    ".CO",".OL",".VI",".WA",".AT",".IR",".AQ",".PR",".BU",
    ".F",   # Frankfurt Boerse
}

INELIGIBLE_EXCHANGE_SUFFIXES = {
    ".L",   # London Stock Exchange
    ".SW",  # SIX Swiss Exchange
    ".T",   # Tokyo
    ".HK",  # Hong Kong
    ".TO",  # Toronto
    ".AX",  # ASX Australia
    ".SI",  # Singapore
    ".KS",  # Korea
    ".KQ",  # Korea Kosdaq
    ".SS",  # Shanghai
    ".SZ",  # Shenzhen
}


# ── Chargement / sauvegarde JSON ─────────────────────────────────────────────

def load_pea_json() -> dict:
    if not _PEA_JSON.exists():
        return {"stocks": [], "etf_eligible": [], "etf_ineligible": [], "last_updated": ""}
    try:
        with open(_PEA_JSON, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error("load_pea_json: %s", e)
        return {"stocks": [], "etf_eligible": [], "etf_ineligible": [], "last_updated": ""}


def save_pea_json(data: dict):
    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    data["last_updated"] = datetime.utcnow().strftime("%Y-%m-%d")
    with open(_PEA_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ── Vérification d'éligibilité ────────────────────────────────────────────────

def check_pea_eligibility(
    ticker: str,
    country: str | None = None,
    asset_type: str = "stock",
    name: str | None = None,
) -> dict:
    """
    Retourne :
      { "eligible": True|False|None, "confidence": "high"|"medium"|"low", "reason": str }
    """
    pea = load_pea_json()
    t = ticker.upper().strip()

    stocks_set      = {s.upper() for s in pea.get("stocks", [])}
    etf_elig_set    = {s.upper() for s in pea.get("etf_eligible", [])}
    etf_inelig_set  = {s.upper() for s in pea.get("etf_ineligible", [])}

    # 0. Nom contient le mot "PEA" (mot entier) → éligible avec certitude ─────
    # \bPEA\b évite les faux positifs : "European" contient "pea" mais pas \bPEA\b
    if name and re.search(r"\bPEA\b", name, re.IGNORECASE):
        return {"eligible": True, "confidence": "high",
                "reason": "Mention explicite 'PEA' dans le nom du fonds"}

    # 1. Liste blanche / noire ────────────────────────────────────────────────
    if t in stocks_set:
        return {"eligible": True,  "confidence": "high",
                "reason": "Dans la liste blanche PEA (actions éligibles)"}
    if t in etf_elig_set:
        return {"eligible": True,  "confidence": "high",
                "reason": "ETF éligible PEA (liste blanche — réplication synthétique UCITS)"}
    if t in etf_inelig_set:
        return {"eligible": False, "confidence": "high",
                "reason": "ETF non éligible PEA (liste noire)"}

    # 2. ETF — heuristique domicile + asset_class ────────────────────────────
    if asset_type == "etf":
        # Domicile hors EEE → non éligible (règle ferme)
        if country and country in PEA_INELIGIBLE_COUNTRIES:
            return {"eligible": False, "confidence": "high",
                    "reason": f"ETF domicilié hors EEE ({country}), non éligible PEA"}

        # Domicile EEE + asset_class Equity → probablement éligible via swap UCITS
        # (la plupart des ETFs UCITS equity sont éligibles PEA même sur indices mondiaux)
        if country and country in PEA_ELIGIBLE_COUNTRIES:
            return {"eligible": True, "confidence": "medium",
                    "reason": f"ETF UCITS domicilié en zone EEE ({country}) — éligibilité probable, "
                               "confirmez la mention 'PEA' dans le DICI du fonds."}

        # Domicile inconnu
        return {"eligible": None, "confidence": "low",
                "reason": "ETF non répertorié. Vérifiez la mention 'éligible PEA' dans le DICI du fonds."}

    # 3. Suffixe éligible ─────────────────────────────────────────────────────
    for sfx in ELIGIBLE_EXCHANGE_SUFFIXES:
        if t.endswith(sfx):
            return {"eligible": True,  "confidence": "high",
                    "reason": f"Coté sur une bourse européenne éligible ({sfx})"}

    # 4. Suffixe inéligible ───────────────────────────────────────────────────
    for sfx in INELIGIBLE_EXCHANGE_SUFFIXES:
        if t.endswith(sfx):
            return {"eligible": False, "confidence": "high",
                    "reason": f"Coté hors zone éligible PEA ({sfx})"}

    # Ticker sans suffixe = marché US
    if "." not in t:
        return {"eligible": False, "confidence": "high",
                "reason": "Ticker sans suffixe d'échange = marché US, non éligible PEA"}

    # 5. Pays de domiciliation ────────────────────────────────────────────────
    if country:
        if country in PEA_ELIGIBLE_COUNTRIES:
            return {"eligible": True,  "confidence": "medium",
                    "reason": f"Entreprise domiciliée en zone UE/EEE ({country})"}
        if country in PEA_INELIGIBLE_COUNTRIES:
            return {"eligible": False, "confidence": "medium",
                    "reason": f"Entreprise domiciliée hors zone éligible ({country})"}

    # 6. Inconnu ──────────────────────────────────────────────────────────────
    return {"eligible": None, "confidence": "low",
            "reason": "Impossible de déterminer — vérifiez auprès de votre courtier."}
