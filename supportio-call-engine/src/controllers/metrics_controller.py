"""Prometheus scrape endpoint.

Only mounted when `settings.expose_internal_endpoints` is on: the numbers
are harmless one by one, but together they describe traffic and failures
to anyone who can reach the service.
"""

from fastapi import APIRouter, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from src.infrastructure.metrics import METRICS

router = APIRouter(tags=["internal"])


# Kept out of the OpenAPI schema: it is for the scraper, not for API clients.
@router.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    return Response(generate_latest(METRICS.registry), media_type=CONTENT_TYPE_LATEST)
