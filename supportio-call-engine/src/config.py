from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    groq_api_key: str
    database_url: str
    embedding_model: str
    embedding_dim: int
    vapi_api_key: str

    # Defaults on purpose: an existing .env must stay valid, and `settings` is
    # built at import time by the app, the CLIs and Alembic alike.
    llm_model: str = "openai/gpt-oss-120b"
    bottleneck_extraction_enabled: bool = True

    # Time limits. A live caller is waiting on the tool path, so a slow
    # dependency must degrade to a spoken fallback instead of dead air.
    llm_timeout_seconds: float = 30.0
    tool_timeout_seconds: float = 5.0
    db_statement_timeout_ms: int = 10000

    # "text" reads well in a terminal; "json" is one object per line, for a
    # log shipper to parse without guessing.
    log_level: str = "INFO"
    log_format: Literal["text", "json"] = "text"

    # /metrics and the OpenAPI pages. On by default so local runs and the
    # scraper inside the network just work; turn off where the service is
    # reachable from outside and nothing in front of it filters these paths.
    expose_internal_endpoints: bool = True

    model_config = SettingsConfigDict(env_file=".env")


# The required fields come from the environment, which the type checker cannot see.
settings = Settings()  # pyright: ignore[reportCallIssue]
