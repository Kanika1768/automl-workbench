# Local setup

This guide covers running AutoML Workbench locally, including the PostgreSQL database and test environment. Run the commands from a terminal; the database commands are for the `psql` shell where indicated.

## Requirements

The project was developed on macOS using Python 3.11.18, Node.js 24.14.0, npm 11.9.0 and PostgreSQL 17.12. Install Git and Conda (or use a Python 3.11 virtual environment).

## 1. Clone and install dependencies

```bash
git clone https://github.com/Kanika1768/automl-workbench.git
cd automl-workbench
conda create -n automl-workbench python=3.11 -y
conda activate automl-workbench
python -m pip install -r backend/requirements.txt
python -m pip check
```

Install the frontend dependencies from the lockfile:

```bash
cd frontend
npm ci
cd ..
```

## 2. Set up PostgreSQL

On macOS with Homebrew:

```bash
brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
brew services start postgresql@17
pg_isready -h 127.0.0.1 -p 5432
```

On other systems, install PostgreSQL 17 using the appropriate package manager or installer and start its service. The remaining database commands assume a local server on port 5432.

Connect as a PostgreSQL administrator. On a standard Homebrew installation:

```bash
psql -d postgres
```

Inside `psql`, create a dedicated application role:

```sql
CREATE ROLE automl_user WITH LOGIN
    NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS;
SET password_encryption = 'scram-sha-256';
```

Set its password interactively:

```text
\password automl_user
```

Create the application and test databases:

```sql
CREATE DATABASE automl_workbench OWNER automl_user;
CREATE DATABASE automl_workbench_test OWNER automl_user;
REVOKE ALL ON DATABASE automl_workbench FROM PUBLIC;
REVOKE ALL ON DATABASE automl_workbench_test FROM PUBLIC;
```

If these resources already exist, inspect their ownership and permissions rather than recreating them. Do not drop an existing database to follow this guide.

### Password authentication

Check the server's authentication configuration if password authentication is not already enforced for the application role:

```sql
SHOW hba_file;
```

Back up the indicated file before editing. On a dedicated local development server, place the following rules before broader matching rules in `pg_hba.conf`:

```text
local   automl_workbench,automl_workbench_test   automl_user                  scram-sha-256
host    automl_workbench,automl_workbench_test   automl_user   127.0.0.1/32    scram-sha-256
host    automl_workbench,automl_workbench_test   automl_user   ::1/128         scram-sha-256
```

Review existing rules and avoid changing a shared server without administrator approval. Reload the configuration from the administrator session:

```sql
SELECT pg_reload_conf();
```

Exit with `\q`, then verify the connection:

```bash
psql -h 127.0.0.1 -p 5432 -U automl_user -d automl_workbench -W
```

```sql
SELECT current_user, current_database();
```

The expected role and database are `automl_user` and `automl_workbench`. Exit with `\q`.

## 3. Configure the environment

From the repository root:

```bash
cp -n .env.example .env
chmod 600 .env
python -c "import secrets; print(secrets.token_hex(32))"
```

Open `.env` in your editor. Set `DB_PASSWORD` to the password created above and `JWT_SECRET_KEY` to the generated secret. Keep `ENVIRONMENT=development` for local use. Preserve the other defaults unless your setup differs.

| Variable | Local default / purpose |
|---|---|
| `DB_HOST` | `127.0.0.1` |
| `DB_PORT` | `5432` |
| `DB_NAME` | `automl_workbench` |
| `DB_USER` | `automl_user` |
| `DB_PASSWORD` | Required database password |
| `JWT_SECRET_KEY` | Private signing secret; at least 32 UTF-8 bytes |
| `JWT_ALGORITHM` | `HS256` |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `automl-workbench` / `automl-workbench-api` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` |
| `BROWSER_ORIGIN` | `http://127.0.0.1:5173` |
| `DATASET_STORAGE_DIR` | `storage/datasets` |
| `MODEL_STORAGE_DIR` | `storage/models` |
| `MAX_DATASET_SIZE_MB` | `50` |
| `MAX_DATASET_ROWS` / `MAX_DATASET_COLUMNS` | `100000` / `200` |
| `DEFAULT_PREVIEW_ROWS` / `MAX_PREVIEW_ROWS` | `10` / `100` |
| `MAX_MODEL_SIZE_MB` | `200` |

The backend reads the root `.env` file through Pydantic Settings. Process environment variables take precedence. Relative storage paths are resolved from the repository root. Dataset and model storage must be separate, private and writable by the backend. On a fresh local checkout, restrict access with `chmod 700 storage/datasets storage/models`.

Never commit `.env`, share its contents or reuse a development signing secret in production.

## 4. Apply migrations

With the Python environment activated:

```bash
cd backend
python -m alembic upgrade head
python -m alembic current
python -m alembic heads
python -m alembic check
```

The current revision should match the migration head. At application commit `080b1ec`, the head is `38892a6d46f3`.

Prepare the separate test database using a command-scoped override:

```bash
DB_NAME=automl_workbench_test python -m alembic upgrade head
DB_NAME=automl_workbench_test python -m alembic current
```

Do not permanently change `DB_NAME` in `.env` to the test database.

## 5. Run the application

Backend terminal (from `backend/`):

```bash
conda activate automl-workbench
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal (from the repository root):

```bash
cd frontend
npm run dev
```

| URL | Purpose |
|---|---|
| http://127.0.0.1:5173 | Application |
| http://127.0.0.1:8000/docs | Interactive API documentation |
| http://127.0.0.1:8000/health | Application liveness |
| http://127.0.0.1:8000/ready | Database connectivity |

Use the exact frontend origin above rather than switching between `localhost` and `127.0.0.1`. Vite proxies API requests to the backend during development.

Check both backend endpoints:

```bash
curl -f http://127.0.0.1:8000/health
curl -f http://127.0.0.1:8000/ready
```

Register an account in the frontend, upload a CSV with a classification target, configure an experiment, train a model and try a prediction from the model registry. This checks more of the application than the health endpoints alone.

## 6. Run tests

From `backend/`, with PostgreSQL running and the test database migrated:

```bash
python -m pytest -m 'not integration' -q
python -m pytest -m integration -q
python -m pytest -q
```

The shared integration fixture explicitly selects `automl_workbench_test` and verifies the connected database name. It uses an outer transaction and savepoints to isolate records. Never point test database configuration at valuable application data.

From `frontend/`:

```bash
npm test
npm run lint
npm run build
```

The production frontend build is written to `frontend/dist/`. A successful build is not a hosted deployment.

## Troubleshooting

| Symptom | What to check |
|---|---|
| `psql: command not found` | Install PostgreSQL client tools and check PATH. |
| Connection refused | Check PostgreSQL is running on the configured host and port. |
| Password authentication failed | Check the role password, `.env` and matching `pg_hba.conf` rule. |
| `/ready` returns 503 | Check database connectivity and configuration. `/health` may still succeed. |
| Missing tables | Run Alembic migrations against the intended database. |
| Browser authentication returns 403 | Check that the frontend origin exactly matches `BROWSER_ORIGIN`. |
| Port already in use | Stop the conflicting local process or deliberately update the corresponding configuration and proxy settings. |
| Python import errors | Activate the correct environment and run the backend from `backend/`. |
| Frontend dependency errors | Check Node/npm versions and run `npm ci` in `frontend/`. |
| Storage permission errors | Check the configured storage directories and backend user permissions. |

## Local vs production

These instructions are for local development. Production requires HTTPS, same-origin reverse proxy routing, persistent private storage, request and resource limits, database security and operational verification. Do not expose the development servers directly to the internet.

See [Architecture](architecture.md) for the application design and [README](../README.md) for the project overview.
