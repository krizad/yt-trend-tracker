# Dashboard

The Next.js dashboard shows YouTube rankings and view history. In Compose, it reads the leaderboard and snapshots from the tracker through `TRACKER_API_URL=http://tracker:8080`. The browser loads snapshot history through the dashboard's own `/api/videos/:videoId/snapshots` route.

From the repository root, use `pnpm dev:web` for development and `pnpm build:web` for a production build. Also run `pnpm dev:api` when using the local Tracker API at `http://127.0.0.1:8080`.

The [standalone Vercel setup](../../README.md#deploy-on-vercel-and-render) can read Supabase from the web server using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Set `TRACKER_API_URL` to use the tracker instead. The health endpoint is `GET /api/health`.
