"""Contract for a job the worker runs from the outbox.

Jobs are use-case machinery, like the voice agent's tools: they call
services, never use cases, and they never log. What happened travels back
in a `JobOutcome` for the use case that ran the job to log.
"""

from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class JobOutcome:
    """What a job did, in a few words fit for a log line.

    Never anything a caller said: counts and fixed phrases only.
    """

    summary: str


class Job(ABC):
    @property
    @abstractmethod
    def type(self) -> str: ...

    @abstractmethod
    async def run(self, payload: Mapping[str, Any]) -> JobOutcome:
        """Do the work. Raising means "try again later", unless the error is
        a `PermanentMessageError`, which fails the message at once.

        A job may run more than once for the same payload -- after a crash,
        or a retry -- so it must be safe to repeat.
        """
