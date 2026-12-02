
.PHONY: format lint lint-fix check


# start server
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
