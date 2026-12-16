import asyncio

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.core.config import Settings
from app.db.session import create_database_engine, get_session


def test_database_url_is_optional_until_database_work_is_requested() -> None:
    settings = Settings(_env_file=None, database_url=None)
    with pytest.raises(RuntimeError, match="not configured"):
        settings.require_database_url()


def test_database_url_requires_async_postgresql_driver() -> None:
    with pytest.raises(ValueError, match=r"postgresql\+asyncpg"):
        create_database_engine("postgresql://localhost/example")


def test_session_dependency_fails_closed_when_database_is_not_configured() -> None:
    async def run() -> None:
        app = type("App", (), {"state": type("State", (), {})()})()
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": "/",
            "raw_path": b"/",
            "query_string": b"",
            "headers": [],
            "server": ("testserver", 80),
            "client": ("testclient", 123),
            "root_path": "",
            "app": app,
        }
        request = Request(scope)
        dependency = get_session(request)
        with pytest.raises(HTTPException) as error:
            await anext(dependency)
        assert error.value.status_code == 503

    asyncio.run(run())
