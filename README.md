# School Management Platform — Python Foundation

This branch starts the approved FastAPI + Aiogram foundation. It is intentionally separate from the existing TypeScript review branches.

## Scope of this bootstrap

- FastAPI application with process liveness and deliberately-not-ready readiness endpoints.
- Aiogram bot factory that requires an explicit non-empty token; it does not start polling or register a webhook.
- Python 3.14 and uv dependency management, with a committed `uv.lock` for repeatable installs.
- pytest, Ruff, and mypy checks in GitHub Actions.

## Development

```bash
uv sync --locked --all-groups
uv run pytest -q
uv run ruff check .
uv run mypy apps/api/app apps/telegram_bot/telegram_service
uv run uvicorn app.main:app --app-dir apps/api --reload
```

No database connection, Neon migration, Telegram token, webhook, worker, dashboard, deployment, or production configuration is included in this foundation step. The readiness endpoint intentionally returns HTTP 503 until real dependencies and checks are implemented.
