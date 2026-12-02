"""Lookup of the jobs the worker can run."""

from collections.abc import Iterable

from src.application.jobs.base import Job
from src.domain.entities.outbox_message import KIND_JOB
from src.domain.errors.outbox import UnknownMessageTypeError


class JobRegistry:
    def __init__(self, jobs: Iterable[Job]) -> None:
        self._jobs = {job.type: job for job in jobs}

    def get(self, job_type: str) -> Job:
        try:
            return self._jobs[job_type]
        except KeyError:
            raise UnknownMessageTypeError(KIND_JOB, job_type) from None

    @property
    def types(self) -> frozenset[str]:
        return frozenset(self._jobs)
