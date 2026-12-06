import type {
  YouTubeChannelInfo,
  YouTubeVideoInfo,
} from '../youtube/youtube.types';

export interface Snapshot {
  view_count: number;
  tracked_at: string;
}

export interface LeaderboardFilter {
  from: string;
  to: string;
  channel: string;
}

export interface DashboardChannel {
  id: string;
  name: string;
  custom_url: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface DashboardVideo {
  id: string;
  channel_id: string;
  title: string;
  thumbnail_url: string | null;
  published_at: string;
  created_at: string;
  view_count: number;
  updated_at?: string;
  vph: number;
  vph_yesterday: number;
  acceleration: number;
  tags: string[];
  channels: DashboardChannel | null;
}

export const LEADERBOARD_LIMIT = 50;
export const HISTORY_LIMIT = 100;

export abstract class TrackingStore {
  abstract saveChannel(channel: YouTubeChannelInfo): Promise<void>;
  abstract recordVideo(
    channelId: string,
    video: YouTubeVideoInfo,
  ): Promise<void>;
  abstract findSnapshot(
    videoId: string,
    before?: string,
  ): Promise<Snapshot | null>;
  abstract saveMetrics(
    videoId: string,
    vph: number,
    yesterday: number,
    acceleration: number,
  ): Promise<void>;
  abstract leaderboard(filter: LeaderboardFilter): Promise<{
    videos: DashboardVideo[];
    channels: { id: string; name: string }[];
  }>;
  abstract history(videoId: string): Promise<Snapshot[]>;
}
