"""Tests de l'éligibilité PEA."""
import pytest
from app.services.pea_eligibility import check_pea_eligibility


def test_french_blue_chip_eligible():
    result = check_pea_eligibility("MC.PA", country="France", asset_type="stock")
    assert result["eligible"] is True
    assert result["confidence"] in ("high", "medium")


def test_us_stock_not_eligible():
    result = check_pea_eligibility("AAPL", country="United States", asset_type="stock")
    assert result["eligible"] is False
    assert result["confidence"] in ("high", "medium")


def test_etf_result_has_expected_keys():
    result = check_pea_eligibility("CW8.PA", country=None, asset_type="etf")
    assert "eligible" in result
    assert "confidence" in result
    assert "reason" in result
