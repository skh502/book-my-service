.PHONY: seed test dev start format lint lint-fix check db-revision db-upgrade db-downgrade db-current db-history

dev:
	uvicorn app.main:app --reload

start:
	uvicorn app.main:app --host 0.0.0.0 --port 8000

format:
	ruff format .

lint:
	ruff check .

lint-fix:
	ruff check . --fix

check:
	ruff format --check .
	ruff check .

db-revision:
	alembic revision --autogenerate -m "$(MSG)"

db-upgrade:
	alembic upgrade head

db-downgrade:
	alembic downgrade -1

db-current:
	alembic current

db-history:
	alembic history

seed:
	python -m scripts.seed

test:
	pytest
