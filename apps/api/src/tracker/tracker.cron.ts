import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CronExpression, SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { TrackerService } from './tracker.service';

@Injectable()
export class TrackerCron implements OnApplicationBootstrap {
  private readonly logger = new Logger(TrackerCron.name);

  constructor(
    private readonly trackerService: TrackerService,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onApplicationBootstrap() {
    const mode =
      this.config.get<string>('TRACKER_SCHEDULE')?.trim() || 'internal';
    if (mode === 'external') {
      if (!this.config.get<string>('TRACKER_TRIGGER_TOKEN')?.trim()) {
        throw new Error('External tracking requires TRACKER_TRIGGER_TOKEN');
      }
      this.logger.log('Using external tracking scheduler');
      return;
    }
    if (mode !== 'internal') {
      throw new Error('TRACKER_SCHEDULE must be internal or external');
    }

    const expression =
      this.config.get<string>('CRON_INTERVAL')?.trim() ||
      CronExpression.EVERY_2_HOURS;
    let job: CronJob;
    try {
      job = CronJob.from({
        cronTime: expression,
        timeZone: 'UTC',
        onTick: () => this.handleCron(),
      });
    } catch {
      throw new Error(
        'Invalid CRON_INTERVAL. Use a valid cron expression (UTC).',
      );
    }
    this.scheduler.addCronJob('youtube-tracker', job);
    job.start();
    this.logger.log(`Tracking scheduled in UTC: ${expression}`);
    void this.handleCron();
  }

  private async handleCron() {
    try {
      if (!(await this.trackerService.runTrackingCycle())) {
        this.logger.warn(
          'Skipped scheduled tracking because a cycle is active',
        );
      }
    } catch (error) {
      this.logger.error('Tracking cycle failed', error);
    }
  }
}
