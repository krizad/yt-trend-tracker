import { randomUUID } from 'node:crypto';
import type { OnApplicationShutdown } from '@nestjs/common';
import type {
  YouTubeChannelInfo,
  YouTubeVideoInfo,
} from '../youtube/youtube.types';
import {
  HISTORY_LIMIT,
  LEADERBOARD_LIMIT,
  TrackingStore,
  type LeaderboardFilter,
  type Snapshot,
} from './tracking-store';

type Parameter = string | number | boolean | null;

export interface Statement {
  sql: string;
  parameters?: Parameter[];
}

export interface SqlDatabase {
  query<Row>(sql: string, parameters?: Parameter[]): Promise<Row[]>;
  transaction(statements: Statement[]): Promise<void>;
  close(): Promise<void> | void;
}

const schema: Statement[] = [
  {
    sql: `CREATE TABLE IF NOT EXISTS tracker_channels (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      custom_url TEXT,
      avatar_url TEXT,
      created_at TEXT NOT NULL
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS tracker_videos (
      id TEXT PRIMARY KEY NOT NULL,
      channel_id TEXT NOT NULL REFERENCES tracker_channels(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      thumbnail_url TEXT,
      published_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      view_count BIGINT NOT NULL,
      is_short BOOLEAN NOT NULL,
      is_live BOOLEAN NOT NULL,
      tags TEXT NOT NULL,
      vph DOUBLE PRECISION NOT NULL DEFAULT 0,
      vph_yesterday DOUBLE PRECISION NOT NULL DEFAULT 0,
      acceleration DOUBLE PRECISION NOT NULL DEFAULT 0
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS tracker_snapshots (
      id TEXT PRIMARY KEY NOT NULL,
      video_id TEXT NOT NULL REFERENCES tracker_videos(id) ON DELETE CASCADE,
      view_count BIGINT NOT NULL,
      tracked_at TEXT NOT NULL
    )`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS tracker_snapshots_history
      ON tracker_snapshots (video_id, tracked_at DESC, id DESC)`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS tracker_videos_published
      ON tracker_videos (published_at) WHERE is_short = FALSE AND is_live = FALSE`,
  },
];

type SnapshotRow = Omit<Snapshot, 'view_count'> & {
  view_count: string | number;
};

interface LeaderboardRow {
  id: string;
  channel_id: string;
  title: string;
  thumbnail_url: string | null;
  published_at: string;
  created_at: string;
  view_count: string | number;
  updated_at: string | null;
  vph: number;
  vph_yesterday: number;
  acceleration: number;
  tags: string;
  channel_name: string;
  channel_custom_url: string | null;
  channel_avatar_url: string | null;
  channel_created_at: string;
}

export class SqlTrackingStore
  extends TrackingStore
  implements OnApplicationShutdown
{
  constructor(private readonly database: SqlDatabase) {
    super();
  }

  async initialize() {
    try {
      await this.database.transaction(schema);
    } catch (error) {
      await this.database.close();
      throw error;
    }
  }

  async onApplicationShutdown() {
    await this.database.close();
  }

  async saveChannel(channel: YouTubeChannelInfo) {
    await this.database.query(
      `INSERT INTO tracker_channels (id, name, custom_url, avatar_url, created_at)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name, custom_url = excluded.custom_url, avatar_url = excluded.avatar_url`,
      [
        channel.id,
        channel.name,
        channel.customUrl,
        channel.avatarUrl,
        new Date().toISOString(),
      ],
    );
  }

  async recordVideo(channelId: string, video: YouTubeVideoInfo) {
    const now = new Date().toISOString();
    await this.database.transaction([
      {
        sql: `INSERT INTO tracker_videos
          (id, channel_id, title, thumbnail_url, published_at, view_count, is_short, is_live, tags, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (id) DO UPDATE SET
            channel_id = excluded.channel_id, title = excluded.title,
            thumbnail_url = excluded.thumbnail_url, published_at = excluded.published_at,
            view_count = excluded.view_count, is_short = excluded.is_short,
            is_live = excluded.is_live, tags = excluded.tags`,
        parameters: [
          video.id,
          channelId,
          video.title,
          video.thumbnailUrl,
          new Date(video.publishedAt).toISOString(),
          video.viewCount,
          video.isShort,
          video.isLive,
          JSON.stringify(video.tags),
          now,
        ],
      },
      {
        sql: `INSERT INTO tracker_snapshots (id, video_id, view_count, tracked_at)
          VALUES ($1, $2, $3, $4)`,
        parameters: [randomUUID(), video.id, video.viewCount, now],
      },
    ]);
  }

  async findSnapshot(videoId: string, before?: string) {
    const [snapshot] = await this.database.query<SnapshotRow>(
      `SELECT view_count, tracked_at FROM tracker_snapshots
        WHERE video_id = $1 ${before ? 'AND tracked_at <= $2' : ''}
        ORDER BY tracked_at DESC, id DESC LIMIT 1`,
      before ? [videoId, before] : [videoId],
    );
    return snapshot
      ? { ...snapshot, view_count: Number(snapshot.view_count) }
      : null;
  }

  async saveMetrics(
    videoId: string,
    vph: number,
    yesterday: number,
    acceleration: number,
  ) {
    await this.database.query(
      'UPDATE tracker_videos SET vph = $2, vph_yesterday = $3, acceleration = $4 WHERE id = $1',
      [videoId, vph, yesterday, acceleration],
    );
  }

  async leaderboard({ from, to, channel }: LeaderboardFilter) {
    const [rows, channels] = await Promise.all([
      this.database.query<LeaderboardRow>(
        `SELECT v.id, v.channel_id, v.title, v.thumbnail_url, v.published_at, v.created_at,
          v.vph, v.vph_yesterday, v.acceleration, v.tags,
          COALESCE(s.view_count, v.view_count) AS view_count, s.tracked_at AS updated_at,
          c.name AS channel_name, c.custom_url AS channel_custom_url,
          c.avatar_url AS channel_avatar_url, c.created_at AS channel_created_at
        FROM tracker_videos v JOIN tracker_channels c ON c.id = v.channel_id
        LEFT JOIN tracker_snapshots s ON s.id = (
          SELECT recent.id FROM tracker_snapshots recent WHERE recent.video_id = v.id
          ORDER BY recent.tracked_at DESC, recent.id DESC LIMIT 1
        )
        WHERE v.is_short = FALSE AND v.is_live = FALSE AND v.published_at BETWEEN $1 AND $2
          ${channel ? 'AND v.channel_id = $3' : ''}
        ORDER BY v.vph DESC, v.view_count DESC, v.id LIMIT ${LEADERBOARD_LIMIT}`,
        channel ? [from, to, channel] : [from, to],
      ),
      this.database.query<{ id: string; name: string }>(
        'SELECT id, name FROM tracker_channels ORDER BY name, id',
      ),
    ]);

    const videos = rows.map(
      ({
        tags,
        channel_name,
        channel_custom_url,
        channel_avatar_url,
        channel_created_at,
        ...video
      }) => ({
        ...video,
        view_count: Number(video.view_count),
        updated_at: video.updated_at ?? undefined,
        tags: JSON.parse(tags) as string[],
        channels: {
          id: video.channel_id,
          name: channel_name,
          custom_url: channel_custom_url,
          avatar_url: channel_avatar_url,
          created_at: channel_created_at,
        },
      }),
    );
    return { videos, channels };
  }

  async history(videoId: string) {
    const rows = await this.database.query<SnapshotRow>(
      `SELECT view_count, tracked_at FROM tracker_snapshots WHERE video_id = $1
        ORDER BY tracked_at DESC, id DESC LIMIT ${HISTORY_LIMIT}`,
      [videoId],
    );
    return rows
      .reverse()
      .map((row) => ({ ...row, view_count: Number(row.view_count) }));
  }
}
