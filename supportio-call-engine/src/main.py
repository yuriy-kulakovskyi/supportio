import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response, status
from sqlalchemy import text

from src.config import settings
from src.controllers import metrics_router, vapi_router
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import engine
from src.infrastructure.dependencies import (
    EmbeddingProviderDep,
    SessionDep,
    get_embedding_provider,
)

# At import, not in `lifespan`: uvicorn imports this module after setting up
# its own logging, so this is the last word on the format -- and it is in
# place before the warmup below logs anything.
configure_logging()

logger = logging.getLogger(__name__)

# A probe that hangs is worse than one that fails: Docker would wait on it
# instead of marking the container unhealthy.
READINESS_DB_TIMEOUT_SECONDS = 2.0


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not settings.webhook_auth_enabled:
        logger.warning(
            "WEBHOOK_AUTH_ENABLED is off: /vapi/webhook accepts calls without "
            "a secret. Local development only."
        )
    # Load the embedding model before serving: the first caller should not
    # pay the several seconds it takes to read the weights off disk.
    provider = get_embedding_provider()
    logger.info("Warming up embedding model %s", provider.model)
    await provider.warmup()
    logger.info("Embedding model ready")
    yield


async def _database_is_up() -> bool:
    # A bare connection rather than `SessionDep`: the session commits on exit,
    # and committing after a failed query would turn a clean 503 into a 500.
    try:
        async with asyncio.timeout(READINESS_DB_TIMEOUT_SECONDS):
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
    except Exception:
        logger.warning("Readiness: database check failed", exc_info=True)
        return False
    return True


# With the switch off these paths are simply not routed, so they 404 like
# any other unknown path instead of advertising that they exist.
_internal = settings.expose_internal_endpoints

app = FastAPI(
    title="supportio-call-engine",
    lifespan=lifespan,
    docs_url="/docs" if _internal else None,
    redoc_url="/redoc" if _internal else None,
    openapi_url="/openapi.json" if _internal else None,
)

app.include_router(vapi_router)
if _internal:
    app.include_router(metrics_router)


@app.get("/health")
async def health():
    """Liveness: the process is up. Deliberately touches no dependencies."""
    return {"status": "ok"}


@app.get("/health/ready")
async def health_ready(provider: EmbeddingProviderDep, response: Response):
    """Readiness: safe to send traffic -- the database and the model are up.

    Every check runs on every probe, so a 503 says which part is down. The
    body never carries error details; those go to the log.
    """
    database_ok = await _database_is_up()
    model_ok = provider.is_ready

    if not (database_ok and model_ok):
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {
        "status": "ready" if database_ok and model_ok else "not_ready",
        "database": "ok" if database_ok else "error",
        "embedding_model": "ok" if model_ok else "not_loaded",
    }


@app.get("/health/db")
async def health_db(session: SessionDep):
    """Readiness: the database is reachable."""
    await session.execute(text("SELECT 1"))
    return {"database": "ok"}
