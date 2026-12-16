import asyncio
import os

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine


@pytest.mark.skipif(
    not os.getenv("SCHOOL_PLATFORM_DATABASE_URL"),
    reason="PostgreSQL test database is not configured",
)
def test_temporary_postgresql_connection() -> None:
    async def run() -> None:
        database_url = os.environ["SCHOOL_PLATFORM_DATABASE_URL"]
        engine = create_async_engine(database_url, pool_pre_ping=True)
        try:
            async with engine.connect() as connection:
                result = await connection.execute(text("SELECT 1"))
                assert result.scalar_one() == 1
        finally:
            await engine.dispose()

    asyncio.run(run())
