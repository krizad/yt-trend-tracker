'use client';

import { useRef, useState } from 'react';
import { LeaderboardCard } from './leaderboard-card';
import { VideoDetailModal } from '../video-detail-modal';
import type { VideoWithChannel } from '@/types/database';

export function LeaderboardList({ videos }: { videos: VideoWithChannel[] }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [selectedVideo, setSelectedVideo] = useState<VideoWithChannel | null>(
    null,
  );

  return (
    <>
      <ol aria-label="อันดับตาม VPH" className="divide-y border-y">
        {videos.map((video, index) => (
          <LeaderboardCard
            key={video.id}
            video={video}
            rank={index + 1}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setSelectedVideo(video);
            }}
          />
        ))}
      </ol>

      <VideoDetailModal
        finalFocus={trigger}
        video={selectedVideo}
        open={selectedVideo !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedVideo(null);
        }}
      />
    </>
  );
}
