# YT Trend Tracker — Agent Instructions

## Monorepo

pnpm workspace with two packages under `apps/`, orchestrated by **Turborepo** (`turbo.json` at root, TUI mode enabled). Use `pnpm --filter <name>` for package-scoped commands; root scripts run through `turbo`.

```bash
pnpm install            # install all
pnpm dev                # both apps via turbo TUI (api :8080, web :3000) — press 1/2 to toggle task logs, ctrl+z to suspend
pnpm dev:api            # NestJS only
pnpm dev:web            # Next.js only (Turbopack)
pnpm lint               # ESLint across all packages (turbo)
pnpm lint:fix           # auto-fix
pnpm lint:format        # Prettier across all packages
pnpm build              # build both (cached by turbo)
pnpm --filter api test  # API unit tests (no spec files exist yet)
pnpm --filter api test:e2e  # API e2e tests
```

The `api` package exposes both `start:dev` and its `dev` alias (`nest start --watch`) so `turbo run dev` picks it up alongside web's `dev`.

## Env

`.env` lives at the **monorepo root** (not inside each app).

- `apps/web` loads it via `dotenv-cli -e ../../.env` (see `apps/web/package.json` scripts).
- `apps/api` loads it via NestJS `ConfigModule` with `envFilePath: ['.env', '../../.env']`.
- `DATABASE_PROVIDER` selects `sqlite`, `postgres`, or `supabase`. Compose uses `TRACKER_API_URL` to point the dashboard at the tracker on its private network.
- `TARGET_CHANNEL_IDS` accepts comma-separated values: channel IDs (`UC...`), YouTube URLs, or `@handles`.
- App configuration uses `NEXT_PUBLIC_APP_TITLE` and `NEXT_PUBLIC_APP_DESCRIPTION` to set the branding for the project.

## Database & Migrations

SQLite is the default on new installs and uses a Compose volume. PostgreSQL runs through the optional `postgres` Compose profile or connects using `DATABASE_URL`. Both use the SQL schema in `apps/api/src/database/sql-tracking-store.ts` and create tracker tables at startup. Supabase deployments use the files in `supabase/migrations/` instead.

Keep the API dashboard response types in `apps/api/src/database/tracking-store.ts` aligned with the web types in `apps/web/src/types/database.ts`.

## Architecture

```text
YouTube API v3 → NestJS tracker → SQLite, PostgreSQL, or Supabase
Next.js dashboard → NestJS dashboard API → selected database
```

- **API** (`apps/api`): NestJS 11, port 8080. Collects snapshots and computes VPH. Internal scheduling runs on startup and on the UTC cron. External scheduling uses token-protected `POST /cron/track`. `GET /cron/status` reports the latest cycle for the running instance.
- **Web** (`apps/web`): Next.js 16 App Router, port 3000. The server renders the leaderboard and serves the snapshot history route. Standalone Vercel deployments with Supabase public env still read Supabase directly on the web server.

## Security

- Compose publishes the dashboard only. Keep database credentials in the Tracker environment.
- Legacy Supabase web deployments use `NEXT_PUBLIC_SUPABASE_ANON_KEY` with read-only RLS access.
- Never commit `.env`. The `.env.example` documents the settings.

## Conventions

- **Formatting**: Prettier with `singleQuote: true`, `trailingComma: "all"` (configured independently in each app's `.prettierrc`).
- **Linting**: ESLint flat config. API uses `typescript-eslint`; web uses `eslint-config-next` with `core-web-vitals` + TypeScript presets.
- **No shared packages** — each app has independent tsconfig, ESLint, and type definitions.
- **No CI/CD** — no GitHub Actions, no pre-commit hooks.
- **Tests** — API end-to-end tests cover tracker setup and the HTTP trigger with mocked external services. There are no API unit specs or web test framework.
- **render.yaml** at root deploys the API to Render.com.

## Quirks

- **Next.js 16 has breaking changes.** The existing `apps/web/AGENTS.md` warns to check `node_modules/next/dist/docs/` before writing Next.js code.
- **NestJS requires `experimentalDecorators: true` and `emitDecoratorMetadata: true`** in tsconfig. Module is `nodenext`.
- **Tailwind CSS v4** — config is in CSS, not `tailwind.config.ts`.
- **Shadcn/ui v4** — styled with `base-nova` theme. Component config is in `apps/web/components.json`.
