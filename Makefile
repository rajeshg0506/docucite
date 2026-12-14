.PHONY: install dev test lint format build up

install:
	cd backend && python -m pip install -e ".[dev]"
	cd frontend && npm ci

dev:
	@echo "Start backend: cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
	@echo "Start frontend: cd frontend && npm run dev"
	$(MAKE) -j2 dev-backend dev-frontend

dev-backend:
	cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-frontend:
	cd frontend && npm run dev

test:
	cd backend && pytest
	cd frontend && npm test

lint:
	cd backend && ruff check app tests && ruff format --check app tests
	cd frontend && npm run lint && npm run format:check

format:
	cd backend && ruff check --fix app tests && ruff format app tests
	cd frontend && npm run format

build:
	cd frontend && npm run build
	docker compose build

up:
	docker compose up --build
