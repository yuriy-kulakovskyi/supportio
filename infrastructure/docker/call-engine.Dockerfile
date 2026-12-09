# syntax=docker/dockerfile:1.7
#
# supportio-call-engine. Build context is the repository root, because the
# project config lives in infrastructure/tools/call-engine and the code in the service
# folder; call-engine.Dockerfile.dockerignore lets in only what is needed.
#
# One image, several commands: the API (default), and `alembic upgrade head`
# for the one-off migrate step.

FROM ghcr.io/astral-sh/uv:0.13 AS uv

# --- dependencies ----------------------------------------------------------
FROM python:3.15-slim AS builder
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /app/infrastructure/tools/call-engine
COPY infrastructure/tools/call-engine/pyproject.toml infrastructure/tools/call-engine/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# --- embedding model -------------------------------------------------------
# Downloaded at build time, so a container never fetches anything at start.
# Must match EMBEDDING_MODEL in the runtime environment: the container runs
# offline, so a different model fails loudly at startup instead of silently
# downloading.
FROM builder AS model
ARG EMBEDDING_MODEL=intfloat/multilingual-e5-base
ENV HF_HOME=/opt/hf
RUN /app/infrastructure/tools/call-engine/.venv/bin/python -c \
    "import os; from sentence_transformers import SentenceTransformer; SentenceTransformer(os.environ['EMBEDDING_MODEL'])"

# --- runtime ---------------------------------------------------------------
FROM python:3.15-slim AS runtime
RUN useradd --create-home --uid 10001 app
COPY --from=builder /app/infrastructure/tools/call-engine/.venv /app/infrastructure/tools/call-engine/.venv
COPY --from=model /opt/hf /opt/hf
# The runtime needs only alembic.ini: the venv is already built, and nothing
# reads pyproject.toml or uv.lock once uv is gone.
COPY infrastructure/tools/call-engine/alembic.ini /app/infrastructure/tools/call-engine/
COPY supportio-call-engine/src /app/supportio-call-engine/src
ENV PATH=/app/infrastructure/tools/call-engine/.venv/bin:$PATH \
    HF_HOME=/opt/hf \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    PYTHONUNBUFFERED=1
# Same layout as the repository, so alembic.ini's relative paths hold and
# `src` is importable from the working directory.
WORKDIR /app/supportio-call-engine
USER app
EXPOSE 8000
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
