import { Module } from '@nestjs/common';
import { YouTubeModule } from '../youtube/youtube.module';
import { TrackerService } from './tracker.service';
import { TrackerCron } from './tracker.cron';
import { TrackerController } from './tracker.controller';
import { DashboardController } from './dashboard.controller';
import { trackingStoreProvider } from '../database/tracking-store.provider';

@Module({
  imports: [YouTubeModule],
  controllers: [TrackerController, DashboardController],
  providers: [trackingStoreProvider, TrackerService, TrackerCron],
})
export class TrackerModule {}
