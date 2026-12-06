# Tracker API

The NestJS tracker reads YouTube Data API v3 and saves view-count snapshots to SQLite, PostgreSQL, or Supabase. Choose the database with `DATABASE_PROVIDER`. See the [database settings](../../README.md#choose-a-database) and [Compose setup](../../README.md#quick-start-with-docker-compose).

From the repository root, use `pnpm dev:api` for development and `pnpm build:api` for a production build. The API listens on port 8080 by default. Compose makes it available to the dashboard on its private network.

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Check whether the API responds. |
| `GET /dashboard?from=…&to=…&channel=…` | Read up to 50 ranked videos and the channel list. Use ISO 8601 timestamps for the required `from` and `to` filters. The channel filter is optional. |
| `GET /dashboard/videos/:videoId/snapshots` | Read up to 100 recent snapshots for a video in chronological order. |
| `GET /cron/status` | Read whether a run is active, the latest result, and the last successful run time for this process. |
| `POST /cron/track` | Start a tracking run. Set `TRACKER_TRIGGER_TOKEN` to enable the endpoint and send it in the `Authorization: Bearer …` header. |

The internal scheduler collects data at startup and according to `CRON_INTERVAL` in UTC. Set `TRACKER_SCHEDULE=external` with a trigger token for an external scheduler. See the [deployment guide](../../README.md#deploy-on-vercel-and-render) for the Render setup.
