from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "NalaNet API"
    app_version: str = "0.1.0"
    environment: str = "development"
    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'data' / 'nalanet.db').as_posix()}"
    upload_dir: str = str(BACKEND_ROOT / "data" / "uploads")
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
