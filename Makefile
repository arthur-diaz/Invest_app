.PHONY: dev backend frontend migrate test lint build help

help:
	@echo "Commandes disponibles :"
	@echo "  make dev      - Lance backend + frontend"
	@echo "  make backend  - Lance uniquement le backend"
	@echo "  make frontend - Lance uniquement le frontend"
	@echo "  make migrate  - Applique les migrations Alembic"
	@echo "  make test     - Lance pytest"
	@echo "  make lint     - Lance ruff"
	@echo "  make build    - Build le frontend pour prod"

dev:
	make -j2 backend frontend

backend:
	cd backend && uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

migrate:
	cd backend && alembic upgrade head

test:
	cd backend && pytest tests/ -v

lint:
	cd backend && ruff check app/

build:
	cd frontend && npm run build
