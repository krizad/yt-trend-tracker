-- Supabase projects may require an explicit grant for tables to use the Data API.
GRANT SELECT ON public.channels, public.videos, public.video_snapshots
  TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.channels, public.videos, public.video_snapshots
  TO service_role;
