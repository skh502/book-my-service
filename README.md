# Book My Service

A service booking app. Monorepo with a Next.js frontend and a FastAPI backend (PostgreSQL + SQLAlchemy + Alembic).

```
book-my-service/
├── frontend/   # Next.js app
├── backend/    # FastAPI app, models, Alembic migrations
├── .husky/     # Git hooks (pre-commit formatting)
└── package.json  # root tooling only (Husky + lint-staged)
```

## Prerequisites

Install these first:

| Tool       | Version | Notes                                         |
| ---------- | ------- | --------------------------------------------- |
| Git        | any     |                                               |
| Node.js    | 20+     | includes `npm`                                |
| Python     | 3.12+   | the backend targets Python 3.12               |
| PostgreSQL | 14+     | **required** to run the app and the migrations |

> **You must have a running PostgreSQL database.** The tables are created by Alembic migrations, so `alembic upgrade head` will fail without a database to connect to.

## 1. Clone the repository

```bash
git clone <your-repo-url> book-my-service
cd book-my-service
```

## 2. Install root tooling (Husky)

From the repository root:

```bash
npm install
```

This installs Husky and lint-staged and activates the Git pre-commit hook. On every commit, staged files are formatted automatically:

- `frontend/` files with Prettier (using `frontend/.prettierrc.json`)
- `backend/` `.py` files with `ruff format` (using `backend/pyproject.toml`)

> The hook calls `backend/.venv/bin/ruff`, so create the backend virtual environment (step 4) using the name `.venv`.

## 3. Set up the database

Create an empty PostgreSQL database and note its username, password, host and port.

**Option A: Postgres installed locally**

```bash
# macOS (Homebrew)
brew install postgresql@16
brew services start postgresql@16

# Ubuntu / Debian
sudo apt install postgresql
sudo systemctl start postgresql

# Windows: install from https://www.postgresql.org/download/windows/
```

Then create the database:

```bash
# macOS / Linux
psql -U postgres -c "CREATE DATABASE book_my_service;"
# Ubuntu may need: sudo -u postgres psql -c "CREATE DATABASE book_my_service;"
```

On Windows, run the same `psql` command from "SQL Shell (psql)" or PowerShell.

**Option B: Docker**

```bash
docker run --name bms-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=book_my_service -p 5432:5432 -d postgres:16
```

With either option, the connection URL looks like this (this is the Docker example):

```
postgresql+psycopg://postgres:postgres@localhost:5432/book_my_service
```

## 4. Backend setup

```bash
cd backend
```

### Create and activate a virtual environment

**macOS / Linux**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

**Windows (PowerShell)**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

**Windows (Command Prompt)**

```cmd
python -m venv .venv
.venv\Scripts\activate.bat
```

> On Windows, if PowerShell blocks the activation script, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

### Install dependencies

```bash
pip install -r requirements.txt
```

### Configure environment variables

Copy the example file and edit it.

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Set at least these values in `backend/.env`:

```env
DATABASE_URL=postgresql+psycopg://<username>:<password>@<host>:<port>/<database_name>
SECRET_KEY=<a-long-random-string>
```

You can generate a secret key with `python -c "import secrets; print(secrets.token_hex(32))"`.

### Apply database migrations

With the virtual environment active and PostgreSQL running, from `backend/`:

```bash
alembic upgrade head
```

This creates the `users`, `services` and `bookings` tables. Run it again after pulling new migrations. To undo the last migration, run `alembic downgrade -1`.

### Run the backend

```bash
uvicorn app.main:app --reload
```

or `make dev` (macOS/Linux). The API runs at http://localhost:8000 and the interactive docs are at http://localhost:8000/docs.

## 5. Frontend setup

Open a new terminal, from the repository root:

```bash
cd frontend
npm install
```

Copy the environment file:

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Check that `NEXT_PUBLIC_API_URL` in `frontend/.env` points to the backend (default `http://localhost:8000`).

Run the dev server:

```bash
npm run dev
```

The app runs at http://localhost:3000.

## Useful commands

**Backend** (from `backend/`, venv active)

| Command                          | What it does              |
| -------------------------------- | ------------------------- |
| `ruff format .`                  | format code               |
| `ruff check .`                   | lint                      |
| `alembic upgrade head`           | apply migrations          |
| `alembic revision --autogenerate -m "message"` | create a new migration |

**Frontend** (from `frontend/`)

| Command                | What it does       |
| ---------------------- | ------------------ |
| `npm run dev`          | start dev server   |
| `npm run build`        | production build   |
| `npm run lint`         | lint               |
| `npm run format`       | format with Prettier |

## Troubleshooting

- **`alembic upgrade head` can't connect:** check PostgreSQL is running and `DATABASE_URL` in `backend/.env` is correct (user, password, port, database name).
- **`database "book_my_service" does not exist`:** create the database first (step 3).
- **Commit fails with `backend/.venv/bin/ruff: not found`:** create the backend venv named `.venv` and run `pip install -r requirements.txt` (step 4). On Windows the hook is best run from Git Bash or WSL.
- **Hooks not running after clone:** run `npm install` at the repository root.

## Database

Tables are created by Alembic migrations (see step 4).

### Tables

- **users**: `id`, `name`, `email` (unique), `hashed_password`, `role` (`CUSTOMER` or `ADMIN`), `is_active`, timestamps.
- **services**: `id`, `name`, `description`, `category`, `price` (>= 0), `duration_minutes` (> 0), `is_active` (availability flag), timestamps.
- **bookings**: `id`, `user_id`, `service_id`, `scheduled_at`, `status` (`PENDING`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`), `notes`, `total_price` (service price copied at booking time), timestamps.

One user has many bookings, and one service has many bookings. Foreign keys use `ON DELETE RESTRICT`, so a user or service with bookings cannot be deleted. Deactivate services with `is_active = false` instead.
