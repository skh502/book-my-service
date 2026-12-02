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

| Tool       | Version | Notes                                          |
| ---------- | ------- | ---------------------------------------------- |
| Git        | any     |                                                |
| Node.js    | 20+     | includes `npm`                                 |
| Python     | 3.12+   | the backend targets Python 3.12                |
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

This creates the `users`, `services`, `bookings` and `refresh_tokens` tables. Run it again after pulling new migrations. To undo the last migration, run `alembic downgrade -1`.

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

| Command                                        | What it does           |
| ---------------------------------------------- | ---------------------- |
| `ruff format .`                                | format code            |
| `ruff check .`                                 | lint                   |
| `alembic upgrade head`                         | apply migrations       |
| `alembic revision --autogenerate -m "message"` | create a new migration |

**Frontend** (from `frontend/`)

| Command          | What it does         |
| ---------------- | -------------------- |
| `npm run dev`    | start dev server     |
| `npm run build`  | production build     |
| `npm run lint`   | lint                 |
| `npm run format` | format with Prettier |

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

## Auth

JWT bearer auth with two roles: `CUSTOMER` and `ADMIN`. Registration always creates a `CUSTOMER`.

### Seed demo users

From `backend/` (after `alembic upgrade head`):

```bash
python -m scripts.seed   # or: make seed
```

| Role     | Email                  | Password        |
| -------- | ---------------------- | --------------- |
| Admin    | `admin@example.com`    | `Admin@1234`    |
| Customer | `customer@example.com` | `Customer@1234` |

These are demo credentials only. Do not use them in production.

### Session security

Tokens live only in cookies, never in `localStorage` and never in a response body.

- **Access token**: JWT, 15 minutes, `HttpOnly` cookie `access_token`.
- **Refresh token**: random opaque value, 7 days, `HttpOnly` cookie `refresh_token` (path `/api/v1/auth`). Only its SHA-256 hash is stored, in the `refresh_tokens` table.
- **Rotation**: every refresh issues a new refresh token and revokes the used one. Replaying a revoked token revokes the whole session (`REFRESH_TOKEN_REUSED`).
- **CSRF**: unsafe requests (`POST`/`PUT`/`PATCH`/`DELETE`) must send the `X-CSRF-Token` header equal to the `csrf_token` cookie, and any `Origin` header must be in `CLIENT_URLS`. Otherwise `403 CSRF_FAILED`.
- **Cookie flags**: `HttpOnly` on the token cookies, `SameSite=lax` by default, `Secure` when `COOKIE_SECURE=true`. **Set `COOKIE_SECURE=true` in production (HTTPS).** If the frontend and API are on different sites, use `COOKIE_SAMESITE=none` (requires `COOKIE_SECURE=true`).
- Run `alembic upgrade head` to create the `refresh_tokens` table. Expired rows can be deleted at any time.

### Endpoints

| Method | Path                      | Auth                  | Description                                                                                         |
| ------ | ------------------------- | --------------------- | --------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/register`   | none                  | Create a customer (`name`, `email`, `password`). `201`, or `409 EMAIL_ALREADY_EXISTS`               |
| POST   | `/api/v1/auth/login`      | none                  | Sets the cookies, returns `{ user, csrf_token }`. `401 INVALID_CREDENTIALS`                         |
| POST   | `/api/v1/auth/refresh`    | refresh cookie + CSRF | Rotates both tokens. `401 INVALID_REFRESH_TOKEN` / `REFRESH_TOKEN_EXPIRED` / `REFRESH_TOKEN_REUSED` |
| POST   | `/api/v1/auth/logout`     | CSRF                  | Revokes the session, clears cookies                                                                 |
| POST   | `/api/v1/auth/logout-all` | cookie + CSRF         | Revokes all sessions of the user                                                                    |
| GET    | `/api/v1/auth/csrf`       | none                  | Returns `{ csrf_token }`                                                                            |
| GET    | `/api/v1/auth/me`         | access cookie         | Current user profile. `401 INVALID_TOKEN` / `TOKEN_EXPIRED`                                         |

Use the `get_current_user`, `require_role(...)` and `get_current_admin` dependencies from `app/core/dependencies.py` to protect routes (`403 FORBIDDEN` on wrong role). `get_current_user` also enforces the CSRF check on unsafe methods. Browser clients must call the API with `credentials: 'include'`. Swagger "Try it out" cannot send the `X-CSRF-Token` header automatically for write endpoints, so use the frontend or curl with a cookie jar for those.

### Response format

Every endpoint uses the same shapes (see `app/core/response.py` and `app/core/exceptions.py`).

```json
{ "success": true, "message": "User registered successfully", "data": {} }
```

Paginated responses add `page`, `limit`, `total`, `total_pages` next to a list in `data`.

```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      { "field": "email", "message": "value is not a valid email address" }
    ]
  }
}
```

Error codes are UPPER_SNAKE_CASE (`INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, ...). Raise `AppError` (or `NotFoundError`, `ConflictError`, `UnauthorizedError`, `ForbiddenError`) anywhere in the backend.

### Environment variables (backend)

`SECRET_KEY`, `ALGORITHM` (default `HS256`), `ACCESS_TOKEN_EXPIRE_MINUTES` (default `15`), `REFRESH_TOKEN_EXPIRE_DAYS` (default `7`), `COOKIE_SECURE` (default `false`), `COOKIE_SAMESITE` (default `lax`), `COOKIE_DOMAIN`, `LOG_LEVEL`, `DATABASE_URL`.

### Tests

The tests run against `DATABASE_URL` and **drop and recreate all tables**, so point it at a throwaway database, not one with data you want to keep. Then from `backend/`:

```bash
pytest
```

The test database must differ from `DATABASE_URL`. Tables are created and dropped by the test run.

### Frontend routes

`/login`, `/register`, `/dashboard` (customer), `/admin` (admin, everything under `/admin/*` is admin-only). Logged-out users are sent to `/login`; a customer opening an admin page is sent to `/dashboard`.
