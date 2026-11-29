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

    model_config = SettingsConfigDict(env_file=".env")


settings = Settings()
