from datetime import UTC, datetime, timedelta

from src.application.ports.clock import Clock

# The moment every test entity is created at, unless a test says otherwise.
NOW = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


class FixedClock(Clock):
    """Always the same time, until a test moves it on."""

    def __init__(self, now: datetime = NOW) -> None:
        self._now = now

    def now(self) -> datetime:
        return self._now

    def advance(self, delta: timedelta) -> None:
        self._now += delta
