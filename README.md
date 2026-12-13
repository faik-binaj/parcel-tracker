# Parcel Tracker

[![CI](https://github.com/faik-binaj/parcel-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/faik-binaj/parcel-tracker/actions/workflows/ci.yml)

A small parcel-tracking system: shops create shipments and follow them, and a carrier reports progress through a signed webhook.

- **Backend:** Go (standard `net/http`), PostgreSQL
- **Frontend:** Angular (standalone components, signals)
- **Repository:** an Nx workspace with `apps/api` and `apps/web`

## Run it

You need Docker with Compose.

```sh
docker compose up --build
```

| What | Where |
|---|---|
| The app | http://localhost:4200 |
| API | http://localhost:8080 |
| API documentation (Swagger UI) | http://localhost:8080/docs |

Two shops are seeded. Log in with one of their API keys (the login page has a button for each):

| Shop | API key |
|---|---|
| Shop A | `key_shop_a_dev` |
| Shop B | `key_shop_b_dev` |

To stop: `docker compose down`. Add `-v` to delete the data as well.

Ports, the webhook secret and the database password have development defaults in `docker-compose.yml`. Copy `.env.example` to `.env` to change them.

The API reads all of its configuration from the environment:

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | none; the API refuses to start without it |
| `WEBHOOK_SECRET` | Shared secret for the carrier's signature | none; the API refuses to start without it |
| `PORT` | Port the API listens on | `8080` |
| `ENV` | Reported by the health check | `development` |
| `SEED_DEMO_DATA` | Fill an empty database with demo shipments | `false` (Compose and `nx serve api` set it to `true`) |

### Try the whole flow

The first start fills the empty database with demo data: six shipments for each shop, one in every status. In the list, the newest is the one just created and the oldest is the delivered one. Set `SEED_DEMO_DATA=false` to start empty; a database that already has shipments is never touched.

1. Open http://localhost:4200 and log in as Shop A. Open the newest shipment (status Created, `PT-100005` on a fresh database), or create one of your own.
2. Keep its detail page open and play the carrier from a terminal:

   ```sh
   docker compose run --rm simulator --tracking=PT-100005 --scenario=happy-path
   ```

3. The status, progress bar and history update on the page by themselves, within five seconds of each event. The happy path waits 60 to 90 seconds between stages, so the whole journey takes about four minutes.

The simulator sends signed events to the webhook and checks every answer. Its scenarios:

| Scenario | What it sends |
|---|---|
| `happy-path` | Picked up, in transit, out for delivery, delivered, 60 to 90 seconds apart |
| `exception` | An exception on the way, then the journey continues (stops before delivery) |
| `duplicates` | Every event twice, and the first once more at the end |
| `out-of-order` | A newer event before an older one |
| `after-delivery` | Delivered, then a later stray scan that must not change the status |
| `bad-signature` | Unsigned, wrongly signed and tampered calls; all must be refused |
| `unknown-tracking` | An event for a tracking number that does not exist |

`happy-path` waits a random 60 to 90 seconds between events and the other scenarios 2 seconds; `--delay=5s` sets a fixed pause for any of them, and `--delay=0s` sends everything at once. A delivered shipment keeps its status, so use a new shipment for each scenario you want to read cleanly.

## API

Full request and response shapes are in Swagger UI. In short:

| Endpoint | Purpose |
|---|---|
| `POST /api/shipments` | Create a shipment |
| `GET /api/shipments` | List the shop's shipments, newest first. `status` (one or several, comma-separated), `search` (tracking number), `page`, `page_size` |
| `GET /api/shipments/{id}` | One shipment with its history, oldest first |
| `GET /api/me` | The shop a key belongs to; the login page uses it to check a key |
| `POST /webhooks/carrier` | The carrier reports an event |
| `GET /healthz` | Health check: 200 when the database answers, 503 when it does not |
| `GET /metrics` | Request count, responses per status code, and latency since the server started |
| `GET /docs`, `GET /openapi.yaml` | Swagger UI and the OpenAPI description it reads |

Shop endpoints need `Authorization: Bearer <key>`. The webhook needs `X-Carrier-Signature`: the hex HMAC-SHA256 of the raw request body, keyed with `WEBHOOK_SECRET`.

## Tests

```sh
npm ci

# Backend unit tests (no database needed)
npx nx test api

# Backend tests against a real PostgreSQL; each test runs the migrations in a throwaway schema
TEST_DATABASE_URL='postgres://localhost:5432/parcel_tracker?sslmode=disable' npx nx run api:test-integration

# Frontend unit tests
npx nx test web
```

Formatting and linters: `npx prettier --check apps/web` (Prettier), `npx nx lint web` (ESLint) and `npx nx lint api` (`golangci-lint` v2, configured in `apps/api/.golangci.yml`). The Go linter must be built with the module's Go version or newer; CI pins v2.16.0.

Every push and pull request runs all of this in GitHub Actions (`.github/workflows/ci.yml`), in three parallel jobs:

| Job | What it runs |
|---|---|
| API | `gofmt` check, `go vet`, `golangci-lint`, and `go test -race` against a real PostgreSQL |
| Web | Prettier check, ESLint, the unit tests, and a production build |
| Docker | `docker compose build` |

The backend tests cover what the brief asks for by name: the status rules, the signature check, duplicates (including twenty copies arriving at once), out-of-order events, and the unknown tracking number.

## Run it without Docker

You need Go 1.27, Node 26 and a PostgreSQL database with the three `.up.sql` files in `apps/api/migrations` applied in order (for example with [golang-migrate](https://github.com/golang-migrate/migrate), or `psql -f`).

```sh
npm ci
DATABASE_URL='postgres://localhost:5432/parcel_tracker?sslmode=disable' npx nx serve api
npx nx serve web
npx nx run api:simulate --tracking=PT-100005 --scenario=happy-path
```

`nx serve api` and `nx run api:simulate` share a development webhook secret. `nx serve api` also seeds the demo shipments into an empty database (`SEED_DEMO_DATA=false` switches that off). A plain `go run ./cmd/api` refuses to start until `DATABASE_URL` and `WEBHOOK_SECRET` are set.

## Design decisions

### Router and database access

- **Router: the standard library's `net/http`.** Since Go 1.22 its `ServeMux` matches on method and path parameters (`GET /api/shipments/{id}`), which is everything the routes here need. Middleware is plain `func(http.Handler) http.Handler`. A router library would add a dependency without removing any code.
- **Database access: `pgx` with hand-written SQL, no ORM.** The webhook's correctness lives in the SQL itself: `SELECT … FOR UPDATE` on the shipment, `INSERT … ON CONFLICT DO NOTHING` on the event, and both in one transaction. I want those statements visible and reviewable, not generated. `pgx` is the native PostgreSQL driver, with a built-in connection pool and context support for the per-query timeouts. With this few queries, `sqlc` would be the next step if the number grew.

### The webhook

- **The signature is checked on the raw bytes, before anything is parsed.** A body that is not signed is never interpreted. The comparison is constant-time, and the API will not start without a secret.
- **Duplicates are stopped by the database.** `events.event_id` is unique and the insert uses `ON CONFLICT DO NOTHING`. A repeated event is answered with 200 so the carrier stops retrying, and nothing changes. This holds when copies arrive at the same instant, because the constraint decides, not a check-then-insert in code.
- **One transaction per event.** It locks the shipment row, inserts the event and updates the status. Either both happen or neither, and two events for the same shipment are handled one after the other.
- **The status rule is a pure function** (`internal/services/tracking`), with no HTTP or database in it, so every case is a plain table test:
  - Once delivered, nothing changes the status.
  - A delivery always applies, even if an event with a later time arrived first.
  - Otherwise the event with the latest `occurredAt` wins; on equal times the first to arrive stays.

  The aim is that the final status is the same whatever order the events arrive in. A test replays each journey in 200 shuffled orders to check that.
- **Every event is kept in the history,** including late ones and ones that arrive after delivery. Only the status is selective.
- **Answers tell the carrier whether to retry:** 200 for accepted and duplicate events, 4xx for what a retry cannot fix, 5xx when storing failed and the same event should be sent again.

### Shops and their data

- **API keys are stored as SHA-256 hashes,** never in plain text.
- **Another shop's shipment is a 404, not a 403,** so its existence is not revealed. The owner filter is part of the SQL query, not a check afterwards.
- **A shop cannot set server-controlled fields.** The create endpoint rejects unknown fields, so a body with `status` or `tracking_number` gets a 400 and not a silent ignore.
- **Tracking numbers come from a database sequence,** which makes them unique without a retry loop.

### Structure

- **Backend layers under `internal/`:** `handlers` (HTTP), `middleware`, `services` (the status rule and the signature), `repositories` (SQL), `validators`, `response`. Dependencies are built once in `main` and passed in; nothing uses package globals. Handlers depend on small interfaces, so their tests use in-memory fakes.
- **Frontend:** `core` (API clients, auth, models), `components` (reusable, with no knowledge of shipments), `layout`, and `features`. Each page has a small store that holds its state as signals; the page component only wires the store to presentational components.
- **The API key lives in one place.** An HTTP interceptor adds it to requests and signs the user out on a 401; no component touches it.

### Fresh data

- **Polling every five seconds,** on the list and the detail page. A background refresh never shows a loading state. If one fails, the data stays on screen and the page says live updates are paused.
- **A hidden tab asks for nothing** and refreshes at once when it is shown again.
- I chose polling over SSE because it is enough for this load, needs nothing extra on the server, and recovers by itself after a network drop.

### Running in production terms

- **Graceful shutdown.** On SIGTERM or SIGINT the server stops accepting connections and gives running requests up to 20 seconds to finish.
- **Timeouts.** Every repository method puts its own deadline on the database call (3 seconds for shop queries, 4 for the webhook's transaction), and the HTTP server has read and write timeouts. The webhook's 4 seconds sit inside the 5 the carrier waits, so the carrier gets an answer from the API and not its own timeout.
- **Structured logging** with `log/slog` as JSON: one line per request with its status code, and a warning with the caller's address for every rejected signature.
- **Health and metrics.** `/healthz` pings the database and answers 503 when it is down, so a probe never sends traffic to an API that cannot serve it; `/metrics` for request counts per status code and average latency.

### Migrations

Versioned SQL files in `apps/api/migrations`, applied by a one-off `golang-migrate` container before the API starts. This keeps schema changes out of the API's startup path.

## Bonus items

Done: the OpenAPI description (Swagger UI at `/docs`), the CI pipeline with tests and `golangci-lint`, the health endpoint with basic metrics, and frontend tests (about 320, across services, stores and components). Not done: SSE; see "Fresh data" for why polling.

## Assumptions

- **Carrier statuses.** The carrier may send every status except `CREATED`, which only the API sets. Otherwise a carrier event could move a shipment back to the start.
- **A delivery that arrives late still applies.** If "in transit, 14:00" arrives before "delivered, 13:00", a strict "latest time wins" would leave the parcel in transit for good. I treat `DELIVERED` as final in both directions.
- **The first carrier event always applies,** even if its time is slightly before the shipment's creation time. The two timestamps come from different clocks.
- **Two events with the same `occurredAt`:** the first to arrive keeps the status.
- **A reused `eventId` with different content** is treated as a duplicate; the first copy stands.
- **Address is one text field in the API.** The form has street, postal code, city and country, and joins them into one multi-line string.
- **A "Created" entry starts every history.** The API writes it when the shipment is created.
- **`occurredAt` must be RFC 3339 with a time zone.** A time without one is ambiguous and is rejected.
- **Extra fields in a carrier event are ignored,** so the carrier can add fields without breaking tracking.
- **An event dated in the future is accepted.** The carrier's clock is the only source for `occurredAt`, so I do not second-guess it. The cost: an event dated far ahead holds the status until a `DELIVERED` arrives.
- **Text must be storable.** A null character or invalid UTF-8 in a text field gets a 422. PostgreSQL cannot store either, and on the webhook a 500 would make the carrier resend the same event for ever.
- **Pagination:** 20 per page by default, 100 at most.
- **Weight:** 0.01 kg to 30 kg, the same limits in the form and the API.

## What I would change with more time

- **Replay protection on the webhook.** A captured, validly signed request can be sent again. It does no harm today because the event id makes it a duplicate, but signing a timestamp as well would close it properly.
- **Rotating the webhook secret** without downtime, by accepting two secrets for a while.
- **SSE or WebSockets** in place of polling, if the number of open pages grew.
- **The latest event's location in the list.** The list shows when a shipment last changed but not where.
- **Filters and page in the URL,** so a reload or a shared link keeps them.
- **Real credentials.** The two shop keys are seeded by a migration and shown on the login page, and Compose falls back to a known webhook secret and database password. That is right for a one-command demo and wrong for production: keys would be issued per shop and never shipped in the frontend, and the secrets would have no defaults and a minimum length.
- **Rate limiting** on the API.
- **Prometheus metrics.** `/metrics` reports totals and an average latency as JSON, kept in memory with the standard library. A real deployment would export histograms per route for Prometheus, and keep the endpoint off the public network.
- **Keyboard focus trapped inside the "New shipment" dialog.**
- **The API key is kept in the browser's local storage,** which is acceptable for this exercise; a real product would use a session cookie.

## AI tools used

`I used **Claude Code** (Anthropic's coding agent) throughout:

- to read the brief and my design and list what was missing;
- to write code and tests, one feature at a time;
- to review and simplify the code.
`
I decided the scope and order of the work, made the design for the frontend, made the product decisions listed under "Assumptions", and reviewed and committed every change myself.
