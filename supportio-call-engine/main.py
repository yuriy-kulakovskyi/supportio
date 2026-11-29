import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import text

from src.controllers import vapi_router
from src.infrastructure.dependencies import SessionDep, get_embedding_provider

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load the embedding model before serving: the first caller should not
    # pay the several seconds it takes to read the weights off disk.
    provider = get_embedding_provider()
    logger.info("Warming up embedding model %s", provider.model)
    await provider.warmup()
    logger.info("Embedding model ready")
    yield


app = FastAPI(title="supportio-call-engine", lifespan=lifespan)

app.include_router(vapi_router)


@app.get("/health")
async def health():
    """Liveness: the process is up. Deliberately touches no dependencies."""
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(session: SessionDep):
    """Readiness: the database is reachable."""
    await session.execute(text("SELECT 1"))
    return {"database": "ok"}
