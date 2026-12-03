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
git clone https://github.com/skh502/book-my-service.git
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

Create an empty PostgreSQL database named `book_my_service` and note your Postgres username, password, host and port.

Install and start PostgreSQL:

```bash
# macOS (Homebrew)
brew install postgresql@16
brew services start postgresql@16

# Ubuntu / Debian
sudo apt install postgresql
sudo systemctl start postgresql

# Windows: install from https://www.postgresql.org/download/windows/
```

Then create the database (it must be named `book_my_service`, or change the name in `DATABASE_URL` later):

```bash
# macOS / Linux
psql -U postgres -c "CREATE DATABASE book_my_service;"
# Ubuntu may need: sudo -u postgres psql -c "CREATE DATABASE book_my_service;"
```

On Windows, run the same `psql` command from "SQL Shell (psql)" or PowerShell.

The connection URL then looks like this (change the username and password to yours):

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

### Seed demo data (optional but recommended)

Creates the demo admin and customer accounts, services and bookings (see the credentials table under "Seed demo data" below):

```bash
python -m scripts.seed
```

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

### ER diagram

![ER diagram](docs/bms-dbdiagram.png)

### Tables

- **users**: `id`, `name`, `email` (unique), `hashed_password`, `role` (`CUSTOMER` or `ADMIN`), `is_active`, timestamps.
- **services**: `id`, `name` (unique, ignoring case), `description`, `category`, `price` (> 0), `duration_minutes` (> 0), `is_active` (availability flag), timestamps.
- **bookings**: `id`, `user_id`, `service_id`, `scheduled_at`, `status` (`PENDING`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`), `address`, `contact_phone`, `notes`, `total_price` (service price copied at booking time), `cancelled_at`, `cancellation_reason`, timestamps.

One user has many bookings, and one service has many bookings. Foreign keys use `ON DELETE RESTRICT`, so a user or service with bookings cannot be deleted. Deactivate services with `is_active = false` instead.

## Auth

JWT bearer auth with two roles: `CUSTOMER` and `ADMIN`. Registration always creates a `CUSTOMER`.

### Seed demo data

From `backend/` (after `alembic upgrade head`):

```bash
python -m scripts.seed   # or: make seed
```

This creates demo users, services and bookings. It is safe to run again: existing users and services are matched by email and name, and a customer who already has bookings is skipped. Re-running also **resets the demo accounts' passwords** to the values below (only the emails in the table are touched).

| Role     | Name          | Email                  | Password        |
| -------- | ------------- | ---------------------- | --------------- |
| Admin    | Admin User    | `admin@example.com`    | `admin@1234`    |
| Customer | Demo Customer | `customer@example.com` | `customer@1234` |
| Customer | Sita Sharma   | `sita@example.com`     | `customer@1234` |
| Customer | Ram Thapa     | `ram@example.com`      | `customer@1234` |
| Customer | Maya Gurung   | `maya@example.com`     | `customer@1234` |

- **Services (12):** Home Cleaning, Sofa & Carpet Cleaning, AC Repair, Laptop Repair, Plumbing, Electrician, Wall Painting, Pest Control, Salon at Home, Car Wash, Garden Maintenance, and the inactive Water Tank Cleaning (hidden from customers).
- **Bookings (11):** spread over the four customers and over all statuses, in the past and future, each with an address and phone. They cover 10 of the 12 services, so those services can be deactivated but **not** deleted permanently (`409 SERVICE_HAS_BOOKINGS`), which keeps booking history safe. Sofa & Carpet Cleaning and Garden Maintenance have no bookings, so they can be deleted permanently.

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

`SECRET_KEY`, `ALGORITHM` (default `HS256`), `BOOKING_CANCEL_CUTOFF_HOURS` (default `2`), `ACCESS_TOKEN_EXPIRE_MINUTES` (default `15`), `REFRESH_TOKEN_EXPIRE_DAYS` (default `7`), `COOKIE_SECURE` (default `false`), `COOKIE_SAMESITE` (default `lax`), `COOKIE_DOMAIN`, `LOG_LEVEL`, `DATABASE_URL`.

### Tests

> **Tests drop and recreate all tables in the database from `DATABASE_URL`.** Never run them against your real database. Create a separate one (`CREATE DATABASE book_my_service_test;`) and run `DATABASE_URL=postgresql+psycopg://<user>:<password>@localhost:5432/book_my_service_test pytest` from `backend/`.

The tests run against `DATABASE_URL` and **drop and recreate all tables**, so point it at a throwaway database, not one with data you want to keep. Then from `backend/`:

```bash
pytest
```

The test database must differ from `DATABASE_URL`. Tables are created and dropped by the test run. To keep your dev data safe, point one run at a separate database without editing `.env`:

```bash
DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/book-my-service-test pytest
```

### Frontend routes

`/login`, `/register`, `/dashboard` (customer), `/admin` (admin, everything under `/admin/*` is admin-only). Logged-out users are sent to `/login`; a customer opening an admin page is sent to `/dashboard`.

## Services

Services are what customers book. Admins manage the catalog; customers browse the active ones. All endpoints need a logged-in user (`401` otherwise) and use the common response format. Run `alembic upgrade head` to apply the services migration (price must be above 0, category is required, indexes on `is_active`, `category` and `name`, unique name ignoring case).

### Endpoints

| Method | Path                          | Who      | Description                                                                                                          |
| ------ | ----------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/services`            | admin    | Create a service. `201`, `403`, `422`, or `409 SERVICE_ALREADY_EXISTS`                                               |
| GET    | `/api/v1/services`            | any user | Paginated list with search, filters and sorting. Customers only get active services                                  |
| GET    | `/api/v1/services/categories` | any user | Distinct categories for filter dropdowns (active services only; admins also get categories of inactive services)     |
| GET    | `/api/v1/services/{id}`       | any user | One service. `404 SERVICE_NOT_FOUND`, also for an inactive service when the caller is a customer                     |
| PATCH  | `/api/v1/services/{id}`       | admin    | Partial update. At least one field is required. `404`, `422`, or `409 SERVICE_ALREADY_EXISTS`                        |
| DELETE | `/api/v1/services/{id}`       | admin    | Deactivates (`is_active = false`), safe to repeat. `?permanent=true` deletes for good, or `409 SERVICE_HAS_BOOKINGS` |

Request body for create (all fields optional for `PATCH`, only `description` may be `null`):

```json
{
  "name": "Home Cleaning",
  "description": "Full home cleaning service",
  "category": "Cleaning",
  "price": 1500.0,
  "duration_minutes": 120,
  "is_active": true
}
```

`price` is a `Decimal` in Python (max 2 decimal places) and always a JSON number in responses.

### List query parameters

| Param                    | Description                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `page`                   | Default `1`, minimum `1`. A page past the last one returns an empty list                 |
| `limit`                  | Default `10`, maximum `100`                                                              |
| `search`                 | Case-insensitive match on name and description                                           |
| `category`               | Exact match, case-insensitive                                                            |
| `min_price`, `max_price` | Price range. `min_price` above `max_price` gives `422`                                   |
| `is_active`              | Admin only (`true` or `false`). Ignored for customers, who always get active services    |
| `sort_by`                | `name`, `price`, `duration_minutes` or `created_at` (default). Anything else gives `422` |
| `sort_order`             | `asc` or `desc` (default)                                                                |

The filtered query is built in one place (`build_list_query` in `app/services/service.py`), so a cache can wrap it later.

### Frontend routes

- `/services` (any logged-in user): searchable, filterable, paginated grid. Filters and the page live in the URL, so refresh and the back button work.
- `/services/{id}`: service details with a "Book now" link to `/bookings/new?serviceId={id}`.
- `/admin/services` (admin): table with search, category and status filters, create and edit form, activate or deactivate, and delete (deactivate by default, permanent delete fails with the API message if the service has bookings).

## Bookings

A booking is a customer's request for a service at a chosen date and time. It starts as `PENDING` and moves through fixed statuses. Customers create, view and cancel their own bookings. The admin list and status updates come in a later step and will reuse the status rules below. Run `alembic upgrade head` to apply the bookings migration (address, phone, cancellation fields, indexes and the slot-uniqueness index). Existing bookings get the placeholder address `Address not provided`.

### Endpoints

All need a logged-in user (`401` otherwise) and use the common response format.

| Method | Path                           | Who      | Description                                                                                                                        |
| ------ | ------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/bookings`             | customer | Create a booking. `201`, `403` for admins, `404 SERVICE_NOT_FOUND`, `409 SLOT_ALREADY_BOOKED`, `422` (`BOOKING_TIME_IN_PAST`, ...) |
| GET    | `/api/v1/bookings/my`          | customer | Your own bookings, paginated, with filters and sorting. Each booking includes a short `service` object                             |
| GET    | `/api/v1/bookings/{id}`        | any user | One booking. Customers only get their own, admins get any. Someone else's booking is `404 BOOKING_NOT_FOUND`, never `403`          |
| POST   | `/api/v1/bookings/{id}/cancel` | customer | Cancel your own booking. Optional body `{ "reason": "..." }`. `409 BOOKING_NOT_CANCELLABLE` or `409 CANCELLATION_WINDOW_CLOSED`    |

Create body (`status`, `user_id` and `total_price` are never read from it):

```json
{
  "service_id": 1,
  "scheduled_at": "2026-12-10T10:00:00+05:45",
  "address": "Pokhari Gau, Kathmandu",
  "contact_phone": "9800000000",
  "notes": "Please bring cleaning supplies"
}
```

- `scheduled_at` must include a timezone (a value without one is `422`) and be in the future. It is stored in UTC.
- The service must exist and be active. `total_price` is copied from the service price, so later price changes do not touch old bookings.
- `address` is required (max 255). `contact_phone` is optional (7 to 15 digits, may start with `+`). `notes` is optional (max 1000).

### My bookings query parameters

| Param                  | Description                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `page`, `limit`        | Default `1` and `10`, `limit` maximum `100`. A page past the last one returns an empty list                              |
| `status`               | One booking status. Anything else gives `422`                                                                            |
| `from_date`, `to_date` | Filter on `scheduled_at`, both inclusive, as date-times (no timezone means UTC). `from_date` after `to_date` gives `422` |
| `sort_by`              | `scheduled_at`, `created_at` (default) or `total_price`. Anything else gives `422`                                       |
| `sort_order`           | `asc` or `desc` (default)                                                                                                |

### Status rules

Allowed changes are defined once, in `app/services/status_rules.py`. Every status change goes through `change_status`, and no code writes `booking.status` directly.

| From          | Allowed next statuses      |
| ------------- | -------------------------- |
| `PENDING`     | `CONFIRMED`, `CANCELLED`   |
| `CONFIRMED`   | `IN_PROGRESS`, `CANCELLED` |
| `IN_PROGRESS` | `COMPLETED`                |
| `COMPLETED`   | none                       |
| `CANCELLED`   | none                       |

Any other change, including a status to itself, is `409 INVALID_STATUS_TRANSITION` ("Cannot change booking from COMPLETED to PENDING"). Cancelling also sets `cancelled_at`. Completed and cancelled bookings cannot be reopened.

A customer can cancel only their own booking, only while it is `PENDING` or `CONFIRMED`, and only if it starts more than `BOOKING_CANCEL_CUTOFF_HOURS` (default `2`) from now. Cancelling frees the slot.

### Preventing double booking

A booking occupies `scheduled_at` to `scheduled_at + service.duration_minutes`. Two layers keep two customers from getting the same slot, even when requests arrive at the same moment:

1. **Row lock.** Creating a booking runs in one transaction. It locks the service row (`SELECT ... FOR UPDATE`), checks for an overlapping `PENDING`, `CONFIRMED` or `IN_PROGRESS` booking of that service, then inserts. Concurrent requests for the same service wait for each other, so the second one sees the first booking and gets a clean `409 SLOT_ALREADY_BOOKED`.
2. **Unique index.** A partial unique index on `(service_id, scheduled_at)` where the status is `PENDING`, `CONFIRMED` or `IN_PROGRESS` is the backstop. If it still rejects an insert, the `IntegrityError` is caught and returned as `409 SLOT_ALREADY_BOOKED`, never a 500. A cancelled booking is outside the index, so its slot can be booked again.

Bookings for different services never block each other. Back-to-back bookings (one ends exactly when the next starts) are allowed.

### Frontend routes

- `/bookings/new?serviceId={id}` (customers only): booking form with a service summary, date and time, address, optional phone and notes, and the total price. Date and time are sent with the browser's timezone offset. A taken slot shows the API message and keeps what you typed.
- `/bookings` (customers only): your bookings as cards on phones and a table on larger screens, with status, date range and sort filters (kept in the URL), a details view, and cancel with an optional reason.

Admins who open either page are sent to the admin dashboard.

## Admin

Admins oversee all bookings, move them through their lifecycle, browse users and see a dashboard. Log in with the demo admin from the seed data: `admin@example.com` / `admin@1234` (see [Seed demo data](#seed-demo-data); demo credentials only, never use them in production). Run `alembic upgrade head` to add the list indexes (`bookings.scheduled_at`, `bookings.created_at`, `users.role`).

Every admin route lives under one router, `/api/v1/admin`, with the `get_current_admin` check on the router itself, so a new admin route cannot be added without it. No token gives `401`, a customer token gives `403`.

### Endpoints

| Method | Path                                 | Description                                                                                           |
| ------ | ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/admin/bookings`             | All bookings from all customers, paginated, with filters, search and sorting                          |
| GET    | `/api/v1/admin/bookings/{id}`        | Any booking with the customer's details. `404 BOOKING_NOT_FOUND`                                      |
| PATCH  | `/api/v1/admin/bookings/{id}/status` | Change the status. Body `{ "status": "CONFIRMED", "reason": "..." }`. `409 INVALID_STATUS_TRANSITION` |
| GET    | `/api/v1/admin/users`                | All users, read only, with `bookings_count`. Never includes password data                             |
| GET    | `/api/v1/admin/dashboard`            | Totals, revenue and the 5 latest bookings                                                             |

Each booking has `customer` (`id`, `name`, `email`), the nested `service`, and `allowed_next_statuses`: the statuses it can move to right now, taken from the status rules (empty for `COMPLETED` and `CANCELLED`). The frontend shows only those actions and does not copy the rules.

### Booking list query parameters

| Param                   | Description                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `page`, `limit`         | Default `1` and `10`, `limit` maximum `100`. A page past the last one returns an empty list                      |
| `status`                | One booking status. Anything else gives `422`                                                                    |
| `from_date`, `to_date`  | Filter on `scheduled_at`, both inclusive, handled like in "My bookings". `from_date` after `to_date` gives `422` |
| `service_id`, `user_id` | Only bookings of this service or customer                                                                        |
| `search`                | Case-insensitive match on the customer's name or email                                                           |
| `sort_by`               | `scheduled_at`, `created_at` (default), `total_price` or `status`. Anything else gives `422`                     |
| `sort_order`            | `asc` or `desc` (default)                                                                                        |

### Changing a booking's status

The change goes through `change_status` from `app/services/status_rules.py`, the same rules customers use (see [Status rules](#status-rules)). Nothing here repeats them. An admin can cancel a `PENDING` or `CONFIRMED` booking without the customer cancellation window. Cancelling stores `cancelled_at` and the optional `reason`, and frees the slot. Completed and cancelled bookings are final.

Two admins changing the same booking at once cannot corrupt it: the update locks the booking row (`SELECT ... FOR UPDATE`), reads the status as it is at that moment, then validates the change. The second admin gets `409 INVALID_STATUS_TRANSITION`.

### Users list query parameters

`page`, `limit`, `search` (name or email), `role` (`CUSTOMER` or `ADMIN`), `is_active` (`true` or `false`), `sort_by` (`created_at` default, `name` or `email`) and `sort_order`. `bookings_count` comes from one subquery, not one query per user.

### Dashboard

One object: `bookings` (`total` and `by_status`, with `0` for statuses that have no bookings), `services` (`total`, `active`, `inactive`), `users.customers`, `revenue` (sum of the stored `total_price` of `COMPLETED` bookings, `0` when none) and `recent_bookings`. It uses a few grouped queries, so the number of queries stays the same however much data there is.

### Frontend routes

Everything under `/admin` is admin-only (customers are sent to `/dashboard`). The navbar shows Dashboard, Services, Bookings and Users to admins only.

- `/admin`: stat cards, recent bookings (each opens that booking in the management page), recent customers, and quick links.
- `/admin/bookings`: table on large screens and cards on small ones, with status, date range, search and sort filters kept in the URL. Open a booking for full details, then use the action buttons (Confirm, Start, Complete, Cancel) after a confirm dialog. Cancel asks for an optional reason. If someone changed the booking first (`409`), the message is shown and the booking is reloaded.
- `/admin/services`: manage the service catalog (see [Services](#services)).
- `/admin/users`: read-only list of users with search, role, status and sort filters, and paging.
