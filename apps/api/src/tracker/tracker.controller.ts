import { timingSafeEqual } from 'node:crypto';
import {
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TrackerService } from './tracker.service';

@Controller('cron')
export class TrackerController {
  constructor(
    private readonly trackerService: TrackerService,
    private readonly config: ConfigService,
  ) {}

  @Get('status')
  getStatus() {
    return this.trackerService.getStatus();
  }

  @Post('track')
  @HttpCode(HttpStatus.OK)
  async triggerTracking(@Headers('authorization') authorization?: string) {
    const token = this.config.get<string>('TRACKER_TRIGGER_TOKEN')?.trim();
    if (!token) {
      throw new NotFoundException();
    }

    const expected = Buffer.from(`Bearer ${token}`);
    const received = Buffer.from(authorization ?? '');
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new UnauthorizedException();
    }

    const result = await this.trackerService.runTrackingCycle();
    if (!result) {
      throw new ConflictException('Tracking is already running');
    }
    if (result.status === 'failed') {
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}
