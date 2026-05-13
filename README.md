# Invest app — Tableau de bord d'investissement

Application web analytique d'aide à la décision pour investisseurs particuliers avertis.
100% locale (localhost), aucune donnée envoyée à des serveurs tiers. Aucune fonctionnalité de trading réel.

## Démarrage rapide

### Option A — via le script (recommandé)

Double-cliquer sur **`start.bat`** à la racine du projet.
Deux fenêtres s'ouvrent (backend + frontend). Ctrl+C dans chaque fenêtre pour arrêter.

### Option B — manuellement

**Backend** (terminal 1) :
```bash
cd backend
..\. venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**Frontend** (terminal 2) :
```bash
cd frontend
npm install   # uniquement au premier lancement
npm run dev
```

| Service  | URL                              |
|----------|----------------------------------|
| App      | http://localhost:5173            |
| API      | http://localhost:8000            |
| Swagger  | http://localhost:8000/docs       |

## Stack technique

| Couche          | Technologies                                                    |
|-----------------|-----------------------------------------------------------------|
| **Backend**     | Python 3.12 · FastAPI · SQLAlchemy 2 · SQLite · Alembic        |
| **Données**     | yfinance · TradingView Screener · pandas-ta · scipy            |
| **Cache**       | diskcache (TTL 15 min cours, 24 h fondamentaux, 6 h événements)|
| **Frontend**    | React 18 · Vite · Recharts · TanStack Table v8                 |
| **UI**          | Zustand · Tailwind CSS · Lucide React                          |
| **Base de données** | SQLite local `backend/data/invest.db` (créée au 1er démarrage)|

## Fonctionnalités

### Dashboard
- KPI portefeuille (valeur, P&L, meilleure/pire position)
- Bandeau indices mondiaux en temps quasi-réel (S&P 500, CAC 40, DAX, VIX, EUR/USD…)
- Graphique de performance TWR vs benchmark (sélecteur de période 3M→Max)
- Heatmap sectorielle (11 secteurs SPDR × 5 périodes)
- P&L par position + performance % par position
- Prochains événements corporate (résultats, ex-dividende, paiement dividende)
- Vue des watchlists

### Screener
- Barre de filtres horizontale avec dropdowns (pays, secteur, type d'actif)
- Filtres avancés : capitalisation (Md€), P/E, rendement dividende, RSI, MA200
- **Filtre éligibilité PEA** (heuristique : suffixe ticker + pays de domiciliation + liste blanche)
- Colonne PEA avec badge coloré et tooltip explicatif
- Tableau trié/filtrable (TanStack Table) avec sparklines 1M
- Drawer de détail au clic : graphique interactif, indicateurs techniques, fondamentaux
- Export CSV des résultats

### Portfolio (multi-portefeuilles)
- Création de plusieurs portefeuilles avec couleur et profil de risque
- Saisie de transactions : achat, vente, dividende, split
- **Calcul TWR** (Time-Weighted Return — norme CFA/GIPS) + **MWR** (Money-Weighted Return = TRI)
- Graphique d'évolution TWR vs benchmark avec marqueurs de transactions
- Indicateurs : P&L latent/réalisé, PMP (Prix Moyen Pondéré), frais totaux, poids
- Allocation sectorielle, géographique, par devise (donuts + barres)
- Table de sensibilité (scénarios −20% → +20%)
- Métriques de risque : beta, volatilité, max drawdown, VaR 95%, Sharpe ratio
- Historique des transactions par position (drawer dédié)

### Watchlists
- Groupes de watchlists nommés et indépendants
- Ajout depuis le screener (bouton ★ → sélection du groupe)
- Vue détaillée : prix, variation, market cap, P/E, dividende, 52S haut/bas
- Drawer de détail identique au screener

## Structure du projet

```
invest-dashboard/
├── start.bat                  # Lanceur Windows (ouvre backend + frontend)
├── scripts/
│   ├── backend.bat            # Lanceur backend seul
│   └── frontend.bat           # Lanceur frontend seul
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app + CORS + lifespan
│   │   ├── models.py          # SQLAlchemy : portfolios, positions, transactions, watchlists
│   │   ├── database.py        # Engine async + migrations incrémentales
│   │   ├── routers/           # market, screener, portfolio, portfolios, pea
│   │   └── services/
│   │       ├── fetcher.py     # MarketDataFetcher (yfinance + diskcache)
│   │       ├── indicators.py  # TechnicalIndicators (pandas-ta)
│   │       ├── engine.py      # PortfolioEngine (TWR, MWR, FIFO P&L, allocation…)
│   │       └── pea_eligibility.py  # Éligibilité PEA par heuristique
│   ├── data/
│   │   ├── invest.db          # Base SQLite (ignorée par git)
│   │   ├── cache/             # Cache diskcache (ignoré par git)
│   │   └── pea_eligible.json  # Liste blanche/noire PEA
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── pages/             # Dashboard, Screener, Portfolio, Watchlist
    │   ├── components/
    │   │   ├── layout/        # Sidebar, TopBar
    │   │   ├── charts/        # PortfolioHistoryChart, WaterfallChart, HeatmapChart
    │   │   ├── stock/         # StockDetailDrawer
    │   │   └── ui/            # KPICard, SensitivityTable
    │   ├── api/client.js      # Axios + tous les endpoints
    │   └── store/index.js     # Zustand (theme, sidebar, portfolio, screener, watchlists)
    └── package.json
```

## Notes importantes

- **Éligibilité PEA** : basée sur heuristique (suffixe ticker + pays). Toujours vérifier auprès de votre courtier.
- **TWR vs MWR** : le TWR isole la performance du gestionnaire des effets d'apports. Le MWR (TRI) reflète votre rendement réel en tenant compte du timing de vos investissements.
- **Données** : yfinance peut avoir des délais ou des données manquantes pour certaines valeurs. Les cours affichés sont indicatifs.
