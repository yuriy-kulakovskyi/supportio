"""Settings for every test run, applied before anything imports `config`.

`config.settings` is built at import time and refuses to start without its
required values, so they are provided here. Tests never depend on a
developer's `.env`: variables set here win over it, and a value already
exported in the shell still wins over these.
"""

import os

TEST_ENV = {
    "DATABASE_URL": "postgresql+asyncpg://test:test@localhost:1/test",
    "GROQ_API_KEY": "test-groq-key",
    "VAPI_API_KEY": "test-vapi-key",
    "EMBEDDING_MODEL": "fake-embedding-model",
    # Matches the fake embedding provider, so the vector columns that the
    # migrations create in the test database have the same width.
    "EMBEDDING_DIM": "3",
    "BOTTLENECK_EXTRACTION_ENABLED": "true",
}

for key, value in TEST_ENV.items():
    os.environ.setdefault(key, value)
