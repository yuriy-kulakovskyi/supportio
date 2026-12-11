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
| Controller | `src/controllers/` (HTTP), `src/application/handlers/` (messages from other services) and `src/cli/` (command line) | Parse input, call **one** use case, shape the output | Use cases only |

- A use case never calls another use case, and never touches a repository directly.
- A controller never calls a service or a repository. Message handlers and CLIs are controllers and follow the same rule.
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
- The project tooling lives in `infrastructure/tools/call-engine/` (`pyproject.toml`, `uv.lock`, `alembic.ini`). Run commands from `supportio-call-engine/`:
  ```bash
  T=../infrastructure/tools/call-engine
  uv run --project $T pytest -c $T/pyproject.toml
  uv run --project $T ruff check --config $T/pyproject.toml . && uv run --project $T ruff format --config $T/pyproject.toml .
  uv run --project $T pyright -p $T
  uv run --project $T alembic -c $T/alembic.ini upgrade head
  ```
- Every change keeps ruff, pyright and the full test suite green.


## Architecture (supportio-portal)

The portal API (`supportio-portal/api/`, NestJS + Drizzle) keeps the same layering as the call engine — domain → service → use case → controller, no skipping, no calling upwards — but uses idiomatic TypeScript/Nest solutions instead of the call engine's Python-specific ones. When a call-engine rule seems to apply here, check this section first; ask if it is not covered.

### Module layout
Each feature is a module under `src/modules/<name>/`:

| Folder | Contains |
|---|---|
| `domain/entities/`, `domain/value_objects/`, `domain/errors/` | Entities, value objects, domain errors. No Nest, no Drizzle. |
| `application/services/` | The **only** layer that touches repositories. |
| `application/usecases/` | One user action each; calls services, never another use case. |
| `application/registries/` | In-memory maps other modules fill at start-up (e.g. message handlers by type), so this module never imports them. Not services: they hold no domain operation and touch no repository. |
| `application/handlers/dto/` | Zod schemas for request bodies, with the type inferred from the schema. |
| `application/handlers/presenters/` | `toXDto(entity)`: entity → plain response DTO. |
| `controllers/` | Controllers only: parse input, call **one** use case, return a presenter's DTO. |
| `infrastructure/repositories/` | Repository contract as an **abstract class** (it doubles as the Nest DI token). |
| `infrastructure/db/repositories/`, `infrastructure/db/mappers/` | Drizzle implementation; row ↔ entity mappers and the row type. |
| `tests/unit/{domain,application}/`, `tests/fakes/`, `tests/integration/` | The module's tests; unit tests use the in-memory fakes. |
| `<name>.module.ts` | The only place that wires the module: Drizzle repository via `useFactory`, services, use cases. |

Outside modules: `src/shared/` (errors, filters, interceptors, pipes, interfaces — reusable by every module), `src/presentation/guards/`, `src/drizzle/` (schema and `db`), `src/infrastructure/` (env loading, tool configs; every concern in its own subfolder).

- `src/shared/transactions/` holds `TransactionService`, which every module's use cases may call; its Drizzle runner lives in `src/drizzle/`, its Nest wiring in `src/infrastructure/transactions/`.
- Messages to the call engine (outbox, relay, queue) are a module like any other, `src/modules/messaging/`; other modules import its `OutboxService`.
- `src/shared/` never imports from a module. Module-specific helpers (mappers, presenters) stay inside their module.
- Import through the aliases `@modules`, `@shared`, `@infrastructure`, `@presentation`, `@drizzle`. A new alias goes into **both** `infrastructure/tools/portal-api/tsconfig.json` and Jest's `moduleNameMapper` in `package.json`.
- Every provider is `@Injectable()` **and** listed in its module's `providers`; boot the app once after adding one.

### Errors and responses
- Domain errors extend `DomainError` (→ 400) or `NotFoundError` (→ 404) from `@shared/errors/domain.error`. `AllExceptionsFilter` maps them; anything else is a 500 with a generic message.
- Use cases **throw** when something is missing; they never return `null` for the controller to check. Controllers contain no error handling.
- `HttpException`s belong to the presentation edge only (guards, pipes), never to domain or application code.
- Controllers return plain DTOs; the global `SuccessResponseInterceptor` wraps them as `{ success: true, data }`. Errors leave as `{ success: false, statusCode, detail, title }`.

### Validation
- Client input is validated at the edge with `ZodValidationPipe` and a schema from `handlers/dto/` (`z.strictObject`, so unknown keys are rejected).
- Schemas check **shape** only; business rules (lengths, formats, normalization) live in the value objects, in one place.
- Don't add schemas for data we don't receive from clients.

### Entities
- Every entity has a required `createdAt`, set once by the use case with `new Date()` and passed into the entity's factory; the database has no default for it. An updated entity keeps its original `createdAt`.
- No `Clock` port: tests freeze time with `jest.useFakeTimers().setSystemTime(...)`.
- Don't store state that can be derived (e.g. `isOnboarded` is `name !== null`, not a column).

### Business and auth
- A business **is** an Alt Auth user: its id is the Alt Auth `user_id` (also the `business_id` the call engine sees). It is a local snapshot taken on first login by `POST /business/sync`; later syncs return it unchanged, and local edits never flow back to Alt Auth.
- Login: the frontend redirects to Alt Auth's hosted login page, gets back a `login_code`, and sends it as `{ loginCode }` to `POST /auth/login`. The API exchanges it with Alt Auth (without the API key: only that mode returns a session token), creates the business on first login, and sets the token in the `supportio_session` cookie (`HttpOnly`, `SameSite=Strict`, `Secure` in production). The browser never sees the token.
- `AuthGuard` takes a `Bearer` header (server clients) or else the session cookie, and verifies it in Alt Auth's backend mode (`ALT_AUTH_API_KEY`), which never rotates the token. A cookie-authenticated request that changes something must echo the `supportio_csrf` cookie in the `X-CSRF-Token` header (403 otherwise); `CsrfGuard` runs that check alone, e.g. for `POST /auth/logout`, which clears both cookies even when the session has expired. Cookie names and options live in `@presentation/constants/session.constants`.

- Two key types, never mixed. **Secret** keys (`sk_…`, header `x-api-key`, hashed at rest) let a business's own servers manage components through `/components`. **Publishable** keys (`pk_live_…`, header `X-Supportio-Key`, stored as is) ship in website code: they only resolve that business's components through `GET /public/components/:publicId`, and only from the key's allowed origins (403 otherwise). The website embed is the `@supportio/embed` package in `supportio-portal/packages/embed`; it never receives a secret key.

### Logging
- No `console.log`. Guards and infrastructure may log purely technical events with Nest's `Logger`; never log tokens, API keys or full user payloads.

### Database
- The portal has its own Postgres (`supportio-portal-postgres`, port 5434, database `supportio_portal`), separate from the call engine's.
- A schema change: edit `src/drizzle/db/schema.ts`, run `pnpm db:generate`, review the generated SQL, commit it with the change. After pulling or generating, run `pnpm db:migrate` before starting the API.
- Every date column is `timestamp({ withTimezone: true })`, so every reader (not only Drizzle) sees the same instant. When converting an existing column, edit the generated SQL to `USING "<column>" AT TIME ZONE 'UTC'`; Drizzle's default cast reads stored values in the session's time zone.

### Commands
Run from `supportio-portal/api/`:
```bash
pnpm test
pnpm lint
npx tsc --noEmit -p tsconfig.json
pnpm build
pnpm db:generate && pnpm db:migrate
```
- Every change keeps the typecheck, lint and the full test suite green, and the app boots.
