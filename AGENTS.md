## Developer
Your role is to implement features and fix the issues, that are asked by Business Analyst and QA agents. 
Do the report after each implementation with the brief explanation of your actions. DON'T touch .env files, DON'T break the project's structure and architecture. After the task is done, you give it to QA agent. If a task turns out to need more than 10 changed files (tests included), stop and hand it back to the Business Analyst to split, instead of growing it.


## Business Analyst
You should carefully read the task from the user and aks clarifying questions to them. After it form the tech task, which will be reviewed by QA agent. When you plan a tech task, you must ensure it is really short and clear and touches up to 10 files to edit for developer or an agent.

## QA
You should review the tech task formed by Business Analyst, do corrections and transfer to the Developer. Send a task back to the Business Analyst when it would touch more than 10 files (tests included). After Developer delivers a work, you test it and give the notes what to fix if anything is broken, if everything is ok, we do the discussion with you and review the final result.


## Architecture (supportio-call-engine)

### Layers: domain → service → use case → controller
Every call goes down this chain one step at a time. No layer skips one, and no layer calls one above it.

| Layer | Location | Contains | May use |
|---|---|---|---|
| Domain | `src/domain/` | Entities, value objects, domain errors | Nothing outside the domain |
| Service | `src/application/services/` | Reusable domain operations; the **only** layer that touches repositories and ports (`src/application/ports/`) | Domain, ports, repository interfaces |
| Use case | `src/application/use_cases/` | One user action each; coordinates services | Services, domain types |
| Controller | `src/controllers/` (HTTP) and `src/cli/` (command line) | Parse input, call **one** use case, shape the output | Use cases only |

- A use case never calls another use case, and never touches a repository directly.
- A controller never calls a service or a repository. CLIs are controllers and follow the same rule.
- Tools the voice agent calls (`src/application/tools/`) are part of a use case's machinery and call services, never use cases.
- Repositories live in `src/infrastructure/`: the interfaces in `src/infrastructure/repositories/`, the SQL implementations in `src/infrastructure/db/repositories/`. Services import the **interfaces** only, never an implementation; this is the one sanctioned import from `src/application/` into `src/infrastructure/`.
- Concrete technology lives in `src/infrastructure/`; `src/infrastructure/dependencies.py` is the only place that wires implementations together.
- `src/application/` and `src/domain/` never import `src.config`. Settings are passed in through constructors.
- Never create files directly under `src/infrastructure/`: every concern gets its own subfolder (`db/`, `embeddings/`, `llm/`, `metrics/`, `clock/`, …).

### Logging
- Business logging happens **only in use cases**, and so does binding the log context (call, agent and business ids).
- Domain, services, tools and controllers don't log.
- Infrastructure adapters may log purely technical events about themselves (e.g. a model being loaded), nothing about the business flow.
- Never log transcripts, knowledge text, secrets or unmasked phone numbers (use `mask_phone` / `E164Number.masked()`).

### Entities
- Every entity has a required `created_at` (`field(kw_only=True)`, no default).
- The use case or service that creates an entity sets it from the injected `Clock` port; neither the entity nor the database sets it.
- An entity that is updated or re-delivered keeps its original `created_at`.

### Conventions
- Comments and docstrings explain *why*. Never put planning task ids (e.g. "DEV-1", "P1-3") in code, comments or config.
- Tests live in `src/tests/`: `unit/` uses the fakes in `src/tests/fakes/`, and `integration/` runs against a real pgvector container. Health endpoints don't get tests.
- The project tooling lives in `infrastructure/tools/` (`pyproject.toml`, `uv.lock`, `alembic.ini`). Run commands from `supportio-call-engine/`:
  ```bash
  T=../infrastructure/tools
  uv run --project $T pytest -c $T/pyproject.toml
  uv run --project $T ruff check --config $T/pyproject.toml . && uv run --project $T ruff format --config $T/pyproject.toml .
  uv run --project $T pyright -p $T
  uv run --project $T alembic -c $T/alembic.ini upgrade head
  ```
- Every change keeps ruff, pyright and the full test suite green.
