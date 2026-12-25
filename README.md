# APIWatch

**Your APIs. Always under control.** API monitoring for developers: uptime, incidents and latency.

| Part | Stack |
| --- | --- |
| `frontend/` | React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Recharts |
| `backend/` | FastAPI, SQLAlchemy, Pydantic, HTTPX, PostgreSQL, Redis |
| Worker | `python -m app.worker`, same image as the API |

## Run it

```sh
docker compose up --build   # http://localhost:8080
```

Without Docker, with Postgres and Redis running:

```sh
cd backend
cp .env.example .env
uv sync && uv run alembic upgrade head
uv run uvicorn app.main:app --reload      # API on :8000, docs at /api/docs
uv run python -m app.worker               # in a second terminal

cd frontend
npm install && npm run dev                # http://localhost:5173
```

To monitor something on your own machine during development, set `ALLOW_PRIVATE_TARGETS=true`.
The application refuses to start with it in production.

## Test

```sh
cd frontend && npm run lint && npm test && npm run build
cd backend  && uv run ruff check . && uv run pytest
```

Backend tests need real Postgres and Redis and **erase the database they use**. Point
`TEST_DATABASE_URL` and `TEST_REDIS_URL` at disposable ones.

## How it works

**Scheduling.** Postgres is the schedule. Each second the worker claims due monitors with
`FOR UPDATE SKIP LOCKED` and books their next run in the same transaction, so several workers can
run side by side.

**Incidents.** An incident opens after N consecutive failures and closes on the next success. A
partial unique index allows one open incident per monitor. Results that arrive after a monitor was
paused or retargeted are discarded.

**Email.** Messages go into an outbox table in the transaction that caused them, and the worker
sends them with retries. Without `SMTP_HOST` they are marked `skipped` and the interface says so.

**Uptime** is passed checks divided by all checks in the period. Average and 95th percentile
latency use successful checks only.

**Demo.** `/demo` runs on data generated in the browser (`frontend/src/app/demo.ts`), is labelled
as sample data, and shares no route, cache key or endpoint with live data.

**Liquid Glass.** `frontend/src/glass/engine.ts` drives every surface from one set of listeners and
one animation loop, which stops when nothing is moving. It writes CSS variables; `glass.css` turns
them into tilt, light, edge and shadow. Reduced motion switches it off.

## Security

- Argon2id passwords; opaque session tokens, stored hashed, in `HttpOnly` cookies; password changes end other sessions.
- Every monitor and incident query is scoped to its owner. Other people's IDs return 404.
- State-changing requests need a custom header, plus a matching `Origin` in production.
- Rate limits in Redis, falling back to per-process limits if Redis is unavailable.
- SSRF: each request resolves DNS once, requires every address to be public, and connects to that
  exact address, which defeats DNS rebinding. Redirects are checked hop by hop, one deadline covers
  the whole check, and bodies are never read. See `backend/app/services/ssrf.py`.
- Tables have row-level security with no policies, so Supabase's public REST API exposes nothing.

## Deploy

1. **Supabase.** Create a project and copy the *session pooler* URL (port 5432). For the transaction
   pooler (port 6543), also set `DATABASE_TRANSACTION_POOLER=true`. The role must own the tables.
2. **Render.** Create a blueprint from `render.yaml` and fill in the secrets. Background workers
   need a paid plan. `PUBLIC_URL` is your Vercel address, for example `https://apiwatch.vercel.app`.
3. **Vercel.** Import the repository with `frontend` as the root directory. If Render gave the API a
   different hostname, change it in `frontend/vercel.json`. The browser only talks to the Vercel
   domain, which keeps session cookies first-party.
4. **Check** `https://<render-host>/health/ready`: database, redis and worker should all be `ok`.
   Confirm that `TRUSTED_PROXY_HOPS` (2 for Vercel and Render) matches your setup, because
   per-address rate limits depend on it.
