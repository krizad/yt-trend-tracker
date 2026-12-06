import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TrackingStore, type Snapshot } from '../database/tracking-store';
import { YouTubeService } from '../youtube/youtube.service';

function viewsPerHour(current: Snapshot, previous: Snapshot) {
  const hours =
    (Date.parse(current.tracked_at) - Date.parse(previous.tracked_at)) /
    3_600_000;
  if (hours <= 0) return 0;
  return (
    Math.round(((current.view_count - previous.view_count) / hours) * 100) / 100
  );
}

export interface TrackingResult {
  status: 'success' | 'partial' | 'failed';
  finishedAt: string;
  durationMs: number;
  snapshotsWritten: number;
  channelsFailed: number;
}

@Injectable()
export class TrackerService {
  private readonly logger = new Logger(TrackerService.name);
  private readonly channelInputs: string[];
  private running = false;
  private lastRun: TrackingResult | null = null;
  private lastSuccessfulAt: string | null = null;

  constructor(
    private readonly store: TrackingStore,
    private readonly youtubeService: YouTubeService,
    private readonly configService: ConfigService,
  ) {
    const raw = this.configService.get<string>('TARGET_CHANNEL_IDS', '');
    this.channelInputs = [
      ...new Set(
        raw
          .split(',')
          .map((input) => input.trim())
          .filter(Boolean),
      ),
    ];

    if (this.channelInputs.length === 0) {
      this.logger.warn(
        'No TARGET_CHANNEL_IDS configured. Tracker will not fetch any data.',
      );
    } else {
      this.logger.log(
        `📋 Configured ${this.channelInputs.length} channel input(s): ${this.channelInputs.join(', ')}`,
      );
    }
  }

  getStatus() {
    return {
      running: this.running,
      channelsConfigured: this.channelInputs.length,
      lastRun: this.lastRun,
      lastSuccessfulAt: this.lastSuccessfulAt,
    };
  }

  async runTrackingCycle(): Promise<TrackingResult | null> {
    if (this.running) {
      return null;
    }

    this.running = true;
    const start = Date.now();

    try {
      let snapshotsWritten = 0;
      let channelsFailed = 0;
      for (const input of this.channelInputs) {
        try {
          const channelId = await this.youtubeService.resolveChannelId(input);
          if (!channelId) {
            throw new Error('Could not resolve channel');
          }

          const result = await this.trackChannel(channelId);
          snapshotsWritten += result.snapshotsWritten;
          if (!result.complete) {
            channelsFailed++;
          }
        } catch (error) {
          channelsFailed++;
          this.logger.error(`Failed to track channel: ${input}`, error);
        }
      }

      let status: TrackingResult['status'] = 'success';
      if (snapshotsWritten === 0) {
        status = 'failed';
      } else if (channelsFailed > 0) {
        status = 'partial';
      }

      this.lastRun = {
        status,
        finishedAt: new Date().toISOString(),
        durationMs: Date.now() - start,
        snapshotsWritten,
        channelsFailed,
      };
      if (status === 'success') {
        this.lastSuccessfulAt = this.lastRun.finishedAt;
        this.logger.log(JSON.stringify(this.lastRun));
      } else {
        this.logger.warn(JSON.stringify(this.lastRun));
      }
      return this.lastRun;
    } finally {
      this.running = false;
    }
  }

  /**
   * Track a single channel:
   * 1. Fetch channel info → upsert to channels table
   * 2. Fetch latest videos → upsert to videos table
   * 3. Take view count snapshots → insert to video_snapshots table
   * 4. Calculate VPH → update videos table
   */
  private async trackChannel(channelId: string) {
    this.logger.log(`📡 Tracking channel: ${channelId}`);

    // Step 1: Get channel info from YouTube
    const channelInfo = await this.youtubeService.getChannelInfo(channelId);
    if (!channelInfo) {
      throw new Error(`Channel ${channelId} not found on YouTube`);
    }

    await this.store.saveChannel(channelInfo);
    const videos = await this.youtubeService.getLatestVideos(
      channelInfo.uploadsPlaylistId,
      50,
    );

    this.logger.log(
      `📹 Found ${videos.length} videos for channel: ${channelInfo.name}`,
    );

    const recordedVideoIds: string[] = [];
    for (const video of videos) {
      try {
        await this.store.recordVideo(channelId, video);
        recordedVideoIds.push(video.id);
      } catch (error) {
        this.logger.error(`Failed to record video: ${video.id}`, error);
      }
    }

    const metricsComplete = await this.calculateVPH(recordedVideoIds);
    return {
      snapshotsWritten: recordedVideoIds.length,
      complete: recordedVideoIds.length === videos.length && metricsComplete,
    };
  }

  /**
   * Calculate Views Per Hour (VPH) for given videos.
   * Formula: VPH = (latestViewCount - previousViewCount) / hoursDifference
   *
   * "Previous" is the snapshot closest to 2 hours ago.
   */
  private async calculateVPH(videoIds: string[]): Promise<boolean> {
    let complete = true;
    const now = Date.now();
    const twoHoursAgo = new Date(now - 2 * 3_600_000).toISOString();
    const yesterday = new Date(now - 24 * 3_600_000).toISOString();

    for (const videoId of videoIds) {
      try {
        const latest = await this.store.findSnapshot(videoId);
        const previous = await this.store.findSnapshot(videoId, twoHoursAgo);
        if (!latest || !previous) continue;

        const vph = viewsPerHour(latest, previous);
        const older = await this.store.findSnapshot(videoId, yesterday);
        const vphYesterday = older ? viewsPerHour(latest, older) : 0;
        const acceleration = Math.round((vph - vphYesterday) * 100) / 100;
        await this.store.saveMetrics(
          videoId,
          Math.max(0, vph),
          Math.max(0, vphYesterday),
          acceleration,
        );
      } catch (error) {
        complete = false;
        this.logger.error(`Error calculating VPH for video: ${videoId}`, error);
      }
    }
    return complete;
  }
}
