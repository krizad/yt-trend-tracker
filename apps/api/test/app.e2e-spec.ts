import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { YouTubeService } from '../src/youtube/youtube.service';

describe('Tracker installation (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const testToken = 'test-trigger-token';

  const channel = {
    id: 'test-channel',
    name: 'Test channel',
    uploadsPlaylistId: 'test-uploads',
    customUrl: null,
    avatarUrl: null,
  };
  const youtube = {
    resolveChannelId: jest.fn<Promise<string | null>, [string]>(),
    getChannelInfo: jest.fn().mockResolvedValue(channel),
    getLatestVideos: jest.fn().mockResolvedValue([
      {
        id: 'test-video',
        title: 'Test video',
        publishedAt: '2026-01-01T00:00:00Z',
        viewCount: 50,
        thumbnailUrl: null,
        isShort: false,
        isLive: false,
        tags: ['fixture'],
      },
    ]),
  };

  async function start(
    mode: 'internal' | 'external',
    token?: string,
    sqlitePath = ':memory:',
  ) {
    const values: Record<string, string | undefined> = {
      DATABASE_PROVIDER: 'sqlite',
      SQLITE_PATH: sqlitePath,
      TRACKER_SCHEDULE: mode,
      TRACKER_TRIGGER_TOKEN: token,
      CRON_INTERVAL: '0 */3 * * *',
      TARGET_CHANNEL_IDS: '@test',
    };
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string, fallback?: string) => values[key] ?? fallback,
      })
      .overrideProvider(YouTubeService)
      .useValue(youtube)
      .compile();

    const server = fixture.createNestApplication<INestApplication<App>>({
      logger: false,
    });
    app = server;
    await server.init();
    return server;
  }

  beforeEach(() => {
    youtube.resolveChannelId.mockReset().mockResolvedValue(channel.id);
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('uses the configured cron and keeps the HTTP trigger disabled by default', async () => {
    const server = await start('internal');
    expect(
      server.get(SchedulerRegistry).getCronJob('youtube-tracker').cronTime
        .source,
    ).toBe('0 */3 * * *');
    expect(youtube.resolveChannelId).toHaveBeenCalledTimes(1);
    await request(server.getHttpServer()).get('/health').expect(200);
    await request(server.getHttpServer()).post('/cron/track').expect(404);
  });

  it('requires authentication and reports successful and failed cycles', async () => {
    const server = await start('external', testToken);
    const http = server.getHttpServer();
    expect(youtube.resolveChannelId).not.toHaveBeenCalled();
    expect(server.get(SchedulerRegistry).getCronJobs().size).toBe(0);
    await request(http).post('/cron/track').expect(401);
    await request(http)
      .post('/cron/track')
      .set('Authorization', `Bearer ${testToken}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ status: 'success', snapshotsWritten: 1 });
      });

    youtube.resolveChannelId.mockResolvedValue(null);
    await request(http)
      .post('/cron/track')
      .set('Authorization', `Bearer ${testToken}`)
      .expect(503)
      .expect(({ body }) => {
        expect(body).toMatchObject({ status: 'failed', snapshotsWritten: 0 });
      });
    await request(http)
      .get('/cron/status')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          running: false,
          lastRun: { status: 'failed', channelsFailed: 1 },
          lastSuccessfulAt: expect.any(String) as string,
        });
      });
  });

  it('rejects a second trigger while a cycle is in progress', async () => {
    const server = await start('external', testToken);
    const http = server.getHttpServer();
    let finishCycle!: (id: string) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    youtube.resolveChannelId.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishCycle = resolve;
          markStarted();
        }),
    );
    const trigger = () =>
      request(http)
        .post('/cron/track')
        .set('Authorization', `Bearer ${testToken}`);
    const firstRun = trigger().then((response) => response.status);

    try {
      await started;
      await trigger().expect(409);
    } finally {
      finishCycle(channel.id);
      expect(await firstRun).toBe(200);
    }
  });

  it('keeps snapshots after restart and uses historical views to rank videos', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'yt-tracker-e2e-'));
    const path = join(directory, 'tracker.sqlite');
    try {
      const server = await start('external', testToken, path);
      const trigger = () =>
        request(server.getHttpServer())
          .post('/cron/track')
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);
      await trigger();

      const database = new DatabaseSync(path);
      try {
        database
          .prepare(
            'INSERT INTO tracker_snapshots (id, video_id, view_count, tracked_at) VALUES (?, ?, ?, ?)',
          )
          .run(
            'older',
            'test-video',
            20,
            new Date(Date.now() - 3 * 3_600_000).toISOString(),
          );
      } finally {
        database.close();
      }
      await trigger();
      await server.close();
      app = undefined;

      const restarted = await start('external', testToken, path);
      const http = restarted.getHttpServer();
      await request(http)
        .get('/dashboard')
        .query({
          from: '2026-01-01T00:00:00Z',
          to: '2026-01-02T00:00:00Z',
          channel: channel.id,
        })
        .expect(200)
        .expect(({ body }) => {
          expect(body).toMatchObject({
            videos: [
              { id: 'test-video', vph: 10, view_count: 50, tags: ['fixture'] },
            ],
            channels: [{ id: channel.id, name: channel.name }],
          });
        });
      await request(http)
        .get('/dashboard/videos/test-video/snapshots')
        .expect(200)
        .expect(({ body }) => {
          expect(body).toMatchObject([
            { view_count: 20 },
            { view_count: 50 },
            { view_count: 50 },
          ]);
        });
      await request(http)
        .get('/dashboard')
        .query({ from: 'invalid' })
        .expect(400);
    } finally {
      await app?.close();
      app = undefined;
      await rm(directory, { recursive: true, force: true });
    }
  });
});
