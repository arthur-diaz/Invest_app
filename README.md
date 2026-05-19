# Invest App

Application web analytique d'aide à la décision pour investisseurs.

## Stack
- **Frontend** : React + Vite + Tailwind CSS
- **Backend**  : Python + FastAPI
- **BDD**      : SQLite (dev) / PostgreSQL (prod)
- **Cache**    : diskcache (dev) / Redis Upstash (prod)

## Démarrage rapide

### Prérequis
- Python 3.11+
- Node.js 20+

### Installation
```bash
cd backend && pip install .
cd frontend && npm install
```

### Lancement
```bash
make dev
```

### Accès
| Service | URL |
|---------|-----|
| App     | http://localhost:5173 |
| API     | http://localhost:8000 |
| Swagger | http://localhost:8000/docs |

## Fonctionnalités

### Dashboard
- KPI portefeuille (valeur, P&L, meilleure/pire position)
- Bandeau indices mondiaux (S&P 500, CAC 40, DAX, VIX, EUR/USD…)
- Graphique TWR vs benchmark (3M → Max)
- Heatmap sectorielle × 5 périodes

### Screener
- Filtres actions et ETF (pays, secteur, cap, P/E, RSI, MA200…)
- Éligibilité PEA avec badge et explication
- Export CSV, tri, pagination

### Portfolio (multi-portefeuilles)
- Transactions : achat, vente, dividende, split
- TWR + MWR (TRI), P&L latent/réalisé, PMP
- Allocation sectorielle, géographique, devise
- Table de sensibilité (−20% → +20%)
- Métriques de risque : beta, VaR, Sharpe, drawdown

### Watchlists
- Groupes nommés, ajout depuis le screener
- Drawer de détail avec analyse technique TradingView

## Structure
```
Invest_app/
├── backend/          # FastAPI + SQLAlchemy + services
├── frontend/         # React + Vite + Tailwind
├── notebooks/        # Exploration de données
├── Makefile          # Commandes make dev/test/build
└── docker-compose.yml
```

## Déploiement
Voir [DEPLOY.md](DEPLOY.md)
