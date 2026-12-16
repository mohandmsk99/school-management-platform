from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SCHOOL_PLATFORM_", extra="ignore")

    database_url: SecretStr | None = None

    def require_database_url(self) -> str:
        if self.database_url is None:
            raise RuntimeError("SCHOOL_PLATFORM_DATABASE_URL is not configured")
        url = self.database_url.get_secret_value()
        if not url.startswith("postgresql+asyncpg://"):
            raise ValueError("DATABASE_URL must use the postgresql+asyncpg driver")
        return url
