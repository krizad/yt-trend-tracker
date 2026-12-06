import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  YouTubeChannelInfo,
  YouTubeVideoInfo,
} from '../youtube/youtube.types';
import {
  HISTORY_LIMIT,
  LEADERBOARD_LIMIT,
  TrackingStore,
  type DashboardVideo,
  type LeaderboardFilter,
  type Snapshot,
} from './tracking-store';

export class SupabaseTrackingStore extends TrackingStore {
  private readonly client: SupabaseClient;

  constructor(url: string, key: string) {
    super();
    this.client = createClient<any, 'public'>(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  async saveChannel(channel: YouTubeChannelInfo) {
    const { error } = await this.client.from('channels').upsert(
      {
        id: channel.id,
        name: channel.name,
        custom_url: channel.customUrl,
        avatar_url: channel.avatarUrl,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;
  }

  async recordVideo(channelId: string, video: YouTubeVideoInfo) {
    const { error } = await this.client.from('videos').upsert(
      {
        id: video.id,
        channel_id: channelId,
        title: video.title,
        thumbnail_url: video.thumbnailUrl,
        published_at: video.publishedAt,
        view_count: video.viewCount,
        is_short: video.isShort,
        is_live: video.isLive,
        tags: video.tags,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;

    const { error: snapshotError } = await this.client
      .from('video_snapshots')
      .insert({
        video_id: video.id,
        view_count: video.viewCount,
      });
    if (snapshotError) throw snapshotError;
  }

  async findSnapshot(videoId: string, before?: string) {
    let query = this.client
      .from('video_snapshots')
      .select('view_count, tracked_at')
      .eq('video_id', videoId);
    if (before) query = query.lte('tracked_at', before);
    const { data, error } = await query
      .order('tracked_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .overrideTypes<Snapshot | null, { merge: false }>();
    if (error) throw error;
    return data;
  }

  async saveMetrics(
    videoId: string,
    vph: number,
    yesterday: number,
    acceleration: number,
  ) {
    const { error } = await this.client
      .from('videos')
      .update({
        vph,
        vph_yesterday: yesterday,
        acceleration,
      })
      .eq('id', videoId);
    if (error) throw error;
  }

  async leaderboard({ from, to, channel }: LeaderboardFilter) {
    let query = this.client
      .from('videos')
      .select(
        `id, channel_id, title, thumbnail_url, published_at, created_at,
        view_count, vph, vph_yesterday, acceleration, tags,
        channels(id, name, custom_url, avatar_url, created_at),
        video_snapshots(view_count, tracked_at)`,
      )
      .eq('is_short', false)
      .eq('is_live', false)
      .gte('published_at', from)
      .lte('published_at', to)
      .order('vph', { ascending: false, nullsFirst: false })
      .order('view_count', { ascending: false, nullsFirst: false })
      .order('id')
      .order('tracked_at', {
        ascending: false,
        referencedTable: 'video_snapshots',
      })
      .limit(1, { referencedTable: 'video_snapshots' })
      .limit(LEADERBOARD_LIMIT);
    if (channel) query = query.eq('channel_id', channel);

    const [videoResult, channelResult] = await Promise.all([
      query.overrideTypes<
        (DashboardVideo & { video_snapshots: Snapshot[] })[],
        { merge: false }
      >(),
      this.client.from('channels').select('id, name').order('name'),
    ]);
    if (videoResult.error) throw videoResult.error;
    if (channelResult.error) throw channelResult.error;

    return {
      videos: videoResult.data.map(
        ({ video_snapshots: [snapshot], ...video }) => ({
          ...video,
          view_count: snapshot?.view_count ?? video.view_count,
          updated_at: snapshot?.tracked_at,
        }),
      ),
      channels: channelResult.data,
    };
  }

  async history(videoId: string) {
    const { data, error } = await this.client
      .from('video_snapshots')
      .select('view_count, tracked_at')
      .eq('video_id', videoId)
      .order('tracked_at', { ascending: false })
      .limit(HISTORY_LIMIT)
      .overrideTypes<Snapshot[], { merge: false }>();
    if (error) throw error;
    return data.reverse();
  }
}
