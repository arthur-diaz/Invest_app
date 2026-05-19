"""Tests basiques du fetcher de données de marché."""
import pytest
from app.services.fetcher import fetcher


def test_get_quote_returns_dict():
    result = fetcher.get_quote("AAPL")
    assert isinstance(result, dict)
    assert "ticker" in result
    assert "price" in result


def test_get_quote_unknown_ticker_returns_dict():
    result = fetcher.get_quote("INVALID_TICKER_XYZ123")
    assert isinstance(result, dict)
    assert result.get("price") is None


def test_get_quote_expected_fields():
    result = fetcher.get_quote("MSFT")
    expected_keys = {"ticker", "price", "change", "change_pct", "volume",
                     "market_cap", "pe_ratio", "pb_ratio", "dividend_yield",
                     "week_52_high", "week_52_low", "name", "currency"}
    assert expected_keys.issubset(result.keys())
