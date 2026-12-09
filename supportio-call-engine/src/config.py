from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    groq_api_key: str
    database_url: str
    embedding_model: str
    embedding_dim: int

    # Defaults on purpose: an existing .env must stay valid, and `settings` is
    # built at import time by the app, the CLIs and Alembic alike.
    llm_model: str = "openai/gpt-oss-120b"
    bottleneck_extraction_enabled: bool = True
    # Learn stable facts about the caller (their name) at the end of a call.
    # One more LLM call per call; off means call history alone.
    caller_profile_enabled: bool = True

    # Every webhook call must carry its assistant's secret. Switch off for
    # local development only: the app warns at startup when it is.
    webhook_auth_enabled: bool = True
    # The secret the portal puts on every phone number's server, which Vapi
    # sends with the assistant-request that starts an inbound call. One for
    # all numbers: that request comes before any assistant, so no agent's
    # own secret can apply. Unset, every assistant-request is refused.
    vapi_routing_secret: SecretStr | None = None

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

    # The outbox worker (`python -m src.worker`). How often an idle worker
    # looks for new work, and how much it takes at once.
    worker_poll_seconds: float = 2.0
    worker_batch_size: int = 10
    # How long a claimed message is held before another worker may take it
    # over: longer than the slowest job, or a slow job would run twice.
    worker_lease_seconds: int = 300
    # Tries before a message is given up on and left as failed.
    outbox_max_attempts: int = 8
    # Touched on every loop; a health check reads its age.
    worker_heartbeat_file: str = "/tmp/worker-heartbeat"
    # The worker's own /metrics. Internal only: never published or tunnelled.
    worker_metrics_port: int = 9101
    # Warn when due work has waited this long: no worker, or one falling behind.
    outbox_stale_warning_seconds: int = 600

    # Messages from the portal (agent changes), read by the worker. Unset,
    # the worker does not read them and they wait on the queue. Credentials
    # come from the standard AWS variables (the supportio-engine user).
    sqs_inbound_queue_url: str | None = None
    # Where events for the portal go (call.recorded): the portal's inbound
    # queue. Unset, events are only logged and marked done.
    sqs_outbound_queue_url: str | None = None
    aws_region: str | None = None
    # Long polling: a receive waits up to this long for a message, so an
    # idle queue costs about one request every 20 seconds.
    sqs_wait_seconds: int = 20
    # The queue's visibility timeout (Terraform: 300 s); while a message is
    # being handled the worker extends it every sqs_visibility_extend_seconds,
    # so a long knowledge snapshot is not handed out a second time.
    sqs_visibility_seconds: int = 300
    sqs_visibility_extend_seconds: int = 60
    # Where the portal puts knowledge documents (Terraform's knowledge bucket).
    # Required with SQS_INBOUND_QUEUE_URL: the engine reads them from there.
    s3_knowledge_bucket: str | None = None

    # Knowledge: how long a chunk may be, and the most one business's
    # snapshot may hold. The portal refuses edits past 20 MB of UTF-8 text
    # too; chunks are packed, so 40,000 leaves room for 20 MB of short lines.
    knowledge_chunk_max_chars: int = 600
    knowledge_snapshot_max_bytes: int = 20 * 1024 * 1024
    knowledge_snapshot_max_chunks: int = 40_000

    # "ignore": a variable this service no longer reads, left behind in an
    # existing .env, must not stop it from starting.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


# The required fields come from the environment, which the type checker cannot see.
settings = Settings()  # pyright: ignore[reportCallIssue]
