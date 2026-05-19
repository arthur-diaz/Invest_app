import logging
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from .config import get_settings
import os

logger = logging.getLogger(__name__)
settings = get_settings()
os.makedirs("data", exist_ok=True)

_connect_args = {"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {}
engine = create_async_engine(
    settings.DATABASE_URL,
    echo=(settings.ENVIRONMENT == "development"),
    connect_args=_connect_args,
)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


async def _col_names(conn, table: str) -> set:
    """Retourne l'ensemble des noms de colonnes d'une table SQLite."""
    try:
        rows = (await conn.execute(text(f"PRAGMA table_info({table})"))).fetchall()
        return {r[1] for r in rows}
    except Exception:
        return set()


async def _table_exists(conn, table: str) -> bool:
    r = (await conn.execute(
        text("SELECT name FROM sqlite_master WHERE type='table' AND name=:t"),
        {"t": table},
    )).fetchone()
    return r is not None


async def _migrate(conn):
    """Migrations incrémentales idempotentes."""

    # ── 1. Transactions : migration old schema (position_id) → ticker ─────
    tx_cols = await _col_names(conn, "transactions")
    if "position_id" in tx_cols and "ticker" not in tx_cols:
        logger.info("Migration transactions: remplacement position_id → ticker")
        await conn.execute(text(
            "CREATE TABLE IF NOT EXISTS transactions_new ("
            "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
            "  ticker TEXT NOT NULL,"
            "  type TEXT NOT NULL,"
            "  quantity REAL NOT NULL DEFAULT 0,"
            "  price REAL NOT NULL DEFAULT 0,"
            "  fees REAL DEFAULT 0,"
            "  date DATETIME NOT NULL,"
            "  notes TEXT,"
            "  created_at DATETIME"
            ")"
        ))
        await conn.execute(text(
            "INSERT INTO transactions_new (id, ticker, type, quantity, price, fees, date, notes, created_at)"
            " SELECT t.id, COALESCE(p.ticker,'UNKNOWN'), t.type, t.quantity, t.price,"
            "        COALESCE(t.fees,0), t.date, t.notes, CURRENT_TIMESTAMP"
            " FROM transactions t LEFT JOIN positions p ON t.position_id = p.id"
        ))
        await conn.execute(text("DROP TABLE transactions"))
        await conn.execute(text("ALTER TABLE transactions_new RENAME TO transactions"))
        logger.info("Migration transactions terminée")

    # ── 2. Positions : détection ancien schéma (quantity NOT NULL) ─────────
    pos_cols = await _col_names(conn, "positions")
    old_schema = "quantity" in pos_cols   # ancienne table avec données stockées

    if old_schema:
        logger.info("Migration positions: conversion données → transactions + nettoyage schéma")

        # 2a. Convertir chaque ligne position en transaction 'buy'
        #     (seulement si quantity > 0 et si la transaction n'existe pas déjà)
        tx_cols_now = await _col_names(conn, "transactions")
        if "ticker" in tx_cols_now:
            await conn.execute(text(
                "INSERT INTO transactions (ticker, type, quantity, price, fees, date, created_at)"
                " SELECT p.ticker, 'buy', p.quantity, COALESCE(p.avg_buy_price, 0), 0,"
                "        COALESCE(p.buy_date, p.created_at, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP"
                " FROM positions p"
                " WHERE p.quantity > 0"
                "   AND NOT EXISTS ("
                "     SELECT 1 FROM transactions t WHERE t.ticker = p.ticker"
                "   )"
            ))
            logger.info("Lignes positions converties en transactions buy")

        # 2b. Recréer la table positions avec le bon schéma
        #     (GROUP BY ticker pour dédupliquer — EXENS.PA avec 2 lignes → 1 ligne)
        await conn.execute(text(
            "CREATE TABLE IF NOT EXISTS positions_v2 ("
            "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
            "  ticker TEXT NOT NULL UNIQUE,"
            "  name TEXT,"
            "  asset_type TEXT DEFAULT 'stock',"
            "  currency TEXT DEFAULT 'EUR',"
            "  notes TEXT,"
            "  closed BOOLEAN DEFAULT 0,"
            "  created_at DATETIME,"
            "  updated_at DATETIME"
            ")"
        ))
        await conn.execute(text(
            "INSERT OR IGNORE INTO positions_v2"
            "  (ticker, name, asset_type, currency, notes, closed, created_at, updated_at)"
            " SELECT"
            "   ticker,"
            "   MAX(name),"
            "   MAX(COALESCE(asset_type,'stock')),"
            "   MAX(COALESCE(currency,'EUR')),"
            "   MAX(notes),"
            "   0,"
            "   MIN(created_at),"
            "   MAX(updated_at)"
            " FROM positions"
            " GROUP BY ticker"
        ))
        await conn.execute(text("DROP TABLE positions"))
        await conn.execute(text("ALTER TABLE positions_v2 RENAME TO positions"))
        logger.info("Table positions recréée avec schéma propre")

    # ── 3. Ajout colonne closed si absente ────────────────────────────────
    pos_cols_now = await _col_names(conn, "positions")
    if pos_cols_now and "closed" not in pos_cols_now:
        try:
            await conn.execute(text("ALTER TABLE positions ADD COLUMN closed BOOLEAN DEFAULT 0"))
        except Exception:
            pass

    # ── 4. Multi-portefeuilles ─────────────────────────────────────────────
    if not await _table_exists(conn, "portfolios"):
        logger.info("Migration: création table portfolios + portefeuille par défaut")
        await conn.execute(text(
            "CREATE TABLE portfolios ("
            "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
            "  name TEXT NOT NULL UNIQUE,"
            "  description TEXT,"
            "  color TEXT DEFAULT '#4f7fff',"
            "  risk_profile TEXT DEFAULT 'balanced',"
            "  benchmark TEXT DEFAULT '^GSPC',"
            "  is_default BOOLEAN DEFAULT 0,"
            "  created_at DATETIME,"
            "  updated_at DATETIME"
            ")"
        ))
        await conn.execute(text(
            "INSERT INTO portfolios (name, description, color, risk_profile, benchmark,"
            "  is_default, created_at, updated_at)"
            " VALUES ('Mon portefeuille', 'Portefeuille par défaut', '#4f7fff',"
            "  'balanced', '^GSPC', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ))
        logger.info("Portefeuille par défaut créé")

    # Ajouter portfolio_id aux positions si absent
    pos_cols = await _col_names(conn, "positions")
    if pos_cols and "portfolio_id" not in pos_cols:
        # Recréer la table positions pour retirer UNIQUE(ticker) et ajouter portfolio_id
        await conn.execute(text(
            "CREATE TABLE IF NOT EXISTS positions_pf ("
            "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
            "  ticker TEXT NOT NULL,"
            "  portfolio_id INTEGER REFERENCES portfolios(id),"
            "  name TEXT,"
            "  asset_type TEXT DEFAULT 'stock',"
            "  currency TEXT DEFAULT 'EUR',"
            "  notes TEXT,"
            "  closed BOOLEAN DEFAULT 0,"
            "  created_at DATETIME,"
            "  updated_at DATETIME,"
            "  UNIQUE(ticker, portfolio_id)"
            ")"
        ))
        # Copier en assignant le portefeuille par défaut
        await conn.execute(text(
            "INSERT OR IGNORE INTO positions_pf"
            "  (id, ticker, portfolio_id, name, asset_type, currency, notes, closed, created_at, updated_at)"
            " SELECT p.id, p.ticker,"
            "   (SELECT id FROM portfolios WHERE is_default=1 LIMIT 1),"
            "   p.name, p.asset_type, p.currency, p.notes, p.closed, p.created_at, p.updated_at"
            " FROM positions p"
        ))
        await conn.execute(text("DROP TABLE positions"))
        await conn.execute(text("ALTER TABLE positions_pf RENAME TO positions"))
        logger.info("Migration positions: portfolio_id ajouté")

    # Ajouter portfolio_id aux transactions si absent
    tx_cols = await _col_names(conn, "transactions")
    if tx_cols and "portfolio_id" not in tx_cols:
        await conn.execute(text(
            "ALTER TABLE transactions ADD COLUMN portfolio_id INTEGER REFERENCES portfolios(id)"
        ))
        await conn.execute(text(
            "UPDATE transactions SET portfolio_id ="
            "  (SELECT id FROM portfolios WHERE is_default=1 LIMIT 1)"
            " WHERE portfolio_id IS NULL"
        ))
        logger.info("Migration transactions: portfolio_id ajouté")


async def init_db():
    async with engine.begin() as conn:
        from . import models  # noqa: F401
        # Les migrations manuelles utilisent du SQL SQLite (PRAGMA, sqlite_master).
        # Sur PostgreSQL (Render prod), create_all suffit pour créer le schéma.
        if "sqlite" in settings.DATABASE_URL:
            await _migrate(conn)
        await conn.run_sync(Base.metadata.create_all)
