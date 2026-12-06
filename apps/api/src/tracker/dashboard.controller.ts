import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import { TrackingStore } from '../database/tracking-store';

function parseDate(value: unknown) {
  if (typeof value !== 'string') {
    throw new BadRequestException('Expected a date range');
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new BadRequestException('Expected a valid date');
  }
  return new Date(time).toISOString();
}

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly store: TrackingStore) {}

  @Get()
  getLeaderboard(
    @Query('from') from: unknown,
    @Query('to') to: unknown,
    @Query('channel') channel?: unknown,
  ) {
    const start = parseDate(from);
    const end = parseDate(to);
    if (start > end || (channel !== undefined && typeof channel !== 'string')) {
      throw new BadRequestException('Invalid leaderboard filter');
    }
    return this.store.leaderboard({
      from: start,
      to: end,
      channel: channel ?? '',
    });
  }

  @Get('videos/:videoId/snapshots')
  getHistory(@Param('videoId') videoId: string) {
    if (!/^[\w-]{1,64}$/.test(videoId)) {
      throw new BadRequestException('Invalid video ID');
    }
    return this.store.history(videoId);
  }
}
