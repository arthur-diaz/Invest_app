"""Tests du moteur de calcul du portefeuille."""
import pytest
from app.services.engine import compute_quantity, compute_pmp


def _tx(type_, qty, price, date="2024-01-01"):
    return {"type": type_, "quantity": qty, "price": price, "fees": 0, "date": date}


def test_compute_quantity_buy():
    txs = [_tx("buy", 10, 100)]
    assert compute_quantity(txs) == pytest.approx(10)


def test_compute_quantity_buy_sell():
    txs = [_tx("buy", 10, 100), _tx("sell", 4, 110)]
    assert compute_quantity(txs) == pytest.approx(6)


def test_compute_quantity_zero_after_full_sell():
    txs = [_tx("buy", 5, 100), _tx("sell", 5, 120)]
    assert compute_quantity(txs) == pytest.approx(0)


def test_compute_pmp_single_buy():
    txs = [_tx("buy", 10, 50)]
    assert compute_pmp(txs) == pytest.approx(50)


def test_compute_pmp_two_buys():
    txs = [_tx("buy", 10, 40), _tx("buy", 10, 60)]
    assert compute_pmp(txs) == pytest.approx(50)
