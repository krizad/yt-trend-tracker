import { createClient } from '@/lib/supabase/server';
import type { VideoSnapshot, VideoWithChannel } from '@/types/database';

type Snapshot = Pick<VideoSnapshot, 'view_count' | 'tracked_at'>;
type LegacyVideo = VideoWithChannel & { video_snapshots: Snapshot[] };
type Leaderboard = {
  videos: VideoWithChannel[];
  channels: { id: string; name: string }[];
};

function trackerUrl() {
  const configured = process.env.TRACKER_API_URL?.trim();
  if (configured) return configured;

  // Existing standalone Vercel deployments read Supabase directly.
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? null
    : 'http://127.0.0.1:8080';
}

async function readTracker<T>(base: string, path: string): Promise<T> {
  const response = await fetch(new URL(path, base), {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Tracker API returned ${response.status}`);
  return (await response.json()) as T;
}

export async function getLeaderboard(
  range: { from: string; to: string },
  channel: string,
): Promise<Leaderboard> {
  const base = trackerUrl();
  if (base) {
    const query = new URLSearchParams({ ...range, channel });
    return readTracker<Leaderboard>(base, `/dashboard?${query}`);
  }

  const supabase = await createClient();
  let query = supabase
    .from('videos')
    .select('*, channels(*), video_snapshots(view_count, tracked_at)')
    .eq('is_short', false)
    .eq('is_live', false)
    .gte('published_at', range.from)
    .lte('published_at', range.to)
    .order('vph', { ascending: false, nullsFirst: false })
    .order('view_count', { ascending: false, nullsFirst: false })
    .order('id')
    .order('tracked_at', {
      ascending: false,
      referencedTable: 'video_snapshots',
    })
    .limit(1, { referencedTable: 'video_snapshots' })
    .limit(50);
  if (channel) query = query.eq('channel_id', channel);

  const [videos, channels] = await Promise.all([
    query,
    supabase.from('channels').select('id, name').order('name'),
  ]);
  if (videos.error) throw videos.error;
  if (channels.error) throw channels.error;

  return {
    videos: (videos.data as LegacyVideo[]).map(
      ({ video_snapshots: [snapshot], ...video }) => ({
        ...video,
        view_count: snapshot?.view_count ?? video.view_count,
        updated_at: snapshot?.tracked_at,
      }),
    ),
    channels: channels.data,
  };
}

export async function getHistory(videoId: string): Promise<Snapshot[]> {
  const base = trackerUrl();
  if (base) {
    return readTracker<Snapshot[]>(
      base,
      `/dashboard/videos/${encodeURIComponent(videoId)}/snapshots`,
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('video_snapshots')
    .select('view_count, tracked_at')
    .eq('video_id', videoId)
    .order('tracked_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data.reverse();
}
