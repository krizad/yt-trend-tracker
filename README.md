# YT Trend Tracker

Track views per hour (VPH) across YouTube channels and rank videos by how fast their views are growing. [Live demo](https://the-ghost-trend.vercel.app/)

The NestJS tracker reads YouTube Data API v3 and saves view-count snapshots. The Next.js dashboard reads rankings and history through the tracker's HTTP API when deployed with Compose. See the [project overview in Thai](PROJECT_OVERVIEW.md) for the dashboard features and how VPH is calculated.

## Quick start with Docker Compose

You'll need Docker with Compose v2.20.2 or later and a Google Cloud project with [YouTube Data API v3 enabled and an API key](https://console.cloud.google.com/apis/credentials).

```sh
git clone https://github.com/krizad/yt-trend-tracker.git
cd yt-trend-tracker
cp .env.example .env
```

Set `YOUTUBE_API_KEY` and `TARGET_CHANNEL_IDS` in `.env`. Keep `DATABASE_PROVIDER=sqlite` for the simplest setup. Separate multiple channel handles, channel IDs or URLs with commas.

```dotenv
YOUTUBE_API_KEY="your-youtube-api-key"
TARGET_CHANNEL_IDS="@Theghostradio"
DATABASE_PROVIDER=sqlite
```

Start the dashboard and tracker.

```sh
docker compose up -d --build
```

Open **http://localhost:3000** or your server's address on port 3000. Set `WEB_PORT` to change the host port. Compose publishes only the dashboard. Use a reverse proxy for public HTTPS.

SQLite is the default on a fresh install. The tracker creates the tables on first boot and saves the database in the `tracker_data` volume. Stopping or recreating the containers preserves volumes. Keep one tracker instance per database.

### Choose a database

Use the same Compose command after editing `.env`.

| Database | Settings |
| --- | --- |
| **SQLite** | `DATABASE_PROVIDER=sqlite` |
| **PostgreSQL in Compose** | `DATABASE_PROVIDER=postgres`, `COMPOSE_PROFILES=postgres`, and a strong `POSTGRES_PASSWORD`. Compose starts PostgreSQL on its internal network and keeps data in `postgres_data`. |
| **Existing PostgreSQL server** | `DATABASE_PROVIDER=postgres` and `DATABASE_URL`. Use the connection URL supplied by the database provider, including any required TLS settings. The database must already exist and the login must be able to create the tracker tables and indexes. |
| **Supabase** | `DATABASE_PROVIDER=supabase`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` (secret key or legacy `service_role`). Follow the [Supabase database setup](#set-up-a-supabase-database). |

SQLite and PostgreSQL create their tracker tables on startup. With the bundled PostgreSQL profile, leave `DATABASE_URL` unset so the tracker uses the Compose database.

Each backend has its own history. Changing `DATABASE_PROVIDER` switches the dashboard to that backend's data, and copying existing history is a separate operation. To keep using data from an existing Supabase installation, set `DATABASE_PROVIDER=supabase` and keep the same project credentials. Older configurations with Supabase credentials and no explicit provider continue to select Supabase.

### Check the first tracking run

```sh
docker compose logs -f tracker
```

The tracker collects data on boot and then every 2 hours by default. A successful run reports `snapshotsWritten` greater than zero. VPH needs a newer snapshot and one at least 2 hours old, so it can take more than one scheduled run.

```sh
docker compose exec tracker node -e "fetch('http://localhost:8080/cron/status').then(r => r.json()).then(console.log)"
```

The latest run result resets when the tracker restarts. The dashboard shows the last saved snapshot time for the videos currently displayed. The tracker `/health` and dashboard `/api/health` URLs check whether the processes answer HTTP.

### Operate and troubleshoot

| Situation | What to do |
| --- | --- |
| Check which containers are running | Run `docker compose ps`. |
| The tracker exits or the dashboard cannot load data | Run `docker compose logs --tail 100 tracker web`. Check the configured database and any missing credentials, then run `docker compose up -d` to apply changes to `.env`. |
| The tracker reports `failed` or `partial` | Check the tracker logs for YouTube API, channel lookup or database errors. A `partial` run saved some snapshots and encountered an error. |
| The dashboard has no ranked videos | Check the tracker result, then expand the upload date range or select all channels. The dashboard initially shows the past 7 days of regular videos. |
| Stop the stack and keep its data | Run `docker compose down`. For the bundled PostgreSQL setup, run `docker compose --profile postgres down` before removing the profile from `.env`. Adding `--volumes` deletes the stack's database volumes. |
| Apply source or dashboard branding changes | Run `docker compose up -d --build`. |

## Local development

Use Node.js 24 and the pnpm version pinned in [package.json](package.json). Copy `.env.example` to `.env` and set the YouTube key and target channels.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The dashboard listens on port 3000 and the tracker on port 8080. SQLite uses `apps/api/data/tracker.sqlite` by default when started with pnpm. Use `pnpm dev:web` or `pnpm dev:api` to run one app. The tracker reads `CRON_INTERVAL` from the root `.env` and evaluates it in UTC. Use `pnpm build` and `pnpm lint` to check both packages.

## Set up a Supabase database

For a new managed Supabase database, use the Supabase CLI:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Without the CLI, run the files in [supabase/migrations](supabase/migrations) in filename order in the Supabase SQL Editor, starting with `001_initial_schema.sql`. For an existing database, run only the missing migrations. If you used the SQL Editor previously, keep using it for that project or [reconcile its migration history](https://supabase.com/docs/guides/deployment/database-migrations) before running `db push`.

## Deploy on Vercel and Render

This split deployment uses Supabase. Use the same project for both services.

1. **Vercel dashboard.** Import the repo, set Root Directory to `apps/web`, select the Next.js preset and Node.js 24, and use the default install and build commands. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel. Optionally set `NEXT_PUBLIC_APP_TITLE` and `NEXT_PUBLIC_APP_DESCRIPTION`.
2. **Render tracker.** Create a Blueprint from [render.yaml](render.yaml). Supply `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `YOUTUBE_API_KEY`, and `TARGET_CHANNEL_IDS`. The Blueprint sets `TRACKER_SCHEDULE=external` and generates `TRACKER_TRIGGER_TOKEN`. For an existing Render service, set both variables in its Environment settings and update any existing scheduler to send the token.
3. **Scheduler.** Schedule an HTTPS `POST` to `https://YOUR-TRACKER.onrender.com/cron/track` every two hours, with `Authorization: Bearer YOUR_TRACKER_TRIGGER_TOKEN`. Set an HTTP timeout that covers Render's cold start plus the tracking run. Render Free can [take about a minute to wake after idle](https://render.com/docs/free#spinning-down-on-idle).

Test the scheduler with one run. A `200` carries a `success` or `partial` result with the snapshot count. A `503` means the cycle wrote no snapshots; a `409` means a cycle is already running. The trigger returns `404` with no token configured and `401` for missing or incorrect credentials. Check `GET /cron/status` and the logs for the last result.

### Use Supabase Cron as the scheduler

In Supabase, open [Vault](https://supabase.com/docs/guides/database/vault) and create two secrets named `tracker_url` (the Render URL without a trailing slash) and `tracker_token` (the Render trigger token). Enable `pg_cron` and `pg_net` in SQL Editor, then schedule the request with the SQL below.

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'trigger-youtube-tracker',
  '0 */2 * * *',
  $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets
              WHERE name = 'tracker_url') || '/cron/track',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' ||
          (SELECT decrypted_secret FROM vault.decrypted_secrets
           WHERE name = 'tracker_token')
      ),
      timeout_milliseconds := 180000
    );
  $job$
);
```

The cron run queues the HTTP request. Check the HTTP result separately in `net._http_response` and confirm the tracker reports written snapshots. Adjust the timeout if your cold start and tracking run take longer. On an always-on host, you can instead set `TRACKER_SCHEDULE=internal` and let the tracker run on startup and on its own schedule.

## How tracking works

- Each successful fetch records a view-count snapshot.
- VPH is the change in view count divided by elapsed hours, using the most recent snapshot from at least two hours ago as the baseline.
- Acceleration is the difference between current VPH and the average hourly change measured against a snapshot from at least 24 hours ago.

[MIT License](LICENSE)
