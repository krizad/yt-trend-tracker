'use client';

import type { MouseEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import type { VideoWithChannel } from '@/types/database';

interface LeaderboardCardProps {
  video: VideoWithChannel;
  rank: number;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const publishedDate = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeZone: 'Asia/Bangkok',
});

export function LeaderboardCard({
  video,
  rank,
  onClick,
}: LeaderboardCardProps) {
  const acceleration = video.acceleration ?? 0;

  return (
    <li className="grid grid-cols-[1.5rem_4rem_minmax(0,1fr)] items-start gap-x-2 gap-y-2 py-4 sm:grid-cols-[2rem_7rem_minmax(0,1fr)_7rem_4rem] sm:items-center sm:gap-x-4">
      <span className="pt-1 text-sm tabular-nums text-muted-foreground sm:pt-0">
        {rank}
      </span>
      <div className="aspect-video overflow-hidden rounded-sm bg-muted">
        {video.thumbnail_url && (
          // YouTube supplies thumbnail URLs from several hosts.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbnail_url}
            alt=""
            className="h-full w-full object-cover"
            loading={rank <= 3 ? 'eager' : 'lazy'}
          />
        )}
      </div>

      <div className="min-w-0">
        <button
          type="button"
          onClick={onClick}
          aria-haspopup="dialog"
          className="min-h-8 break-words text-left text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-base"
        >
          {video.title}
        </button>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
          <span>{video.channels?.name ?? 'ไม่ทราบชื่อช่อง'}</span>
          <time dateTime={video.published_at}>
            {publishedDate.format(new Date(video.published_at))}
          </time>
          {video.view_count != null && (
            <span title={`${number.format(video.view_count)} วิว`}>
              {compact.format(video.view_count)} วิว
            </span>
          )}
        </p>
        {!!video.tags?.length && (
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {video.tags
              .slice(0, 3)
              .map((tag) => `#${tag}`)
              .join(' · ')}
            {video.tags.length > 3 && ` +${video.tags.length - 3}`}
          </p>
        )}
      </div>

      <div className="col-start-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm tabular-nums sm:col-auto sm:block sm:text-right">
        <p className="font-semibold text-accent">
          {number.format(Math.max(0, video.vph ?? 0))}{' '}
          <abbr
            title="ยอดวิวที่เพิ่มขึ้นเฉลี่ยต่อชั่วโมง"
            className="text-xs font-normal no-underline"
          >
            VPH
          </abbr>
        </p>
        {acceleration !== 0 && (
          <p
            className={
              acceleration > 0
                ? 'text-xs text-emerald-300'
                : 'text-xs text-rose-300'
            }
            title="ผลต่างจากอัตราเพิ่มของยอดวิวเฉลี่ยช่วงประมาณ 24 ชั่วโมง"
          >
            {acceleration > 0 ? '+' : '−'}
            {number.format(Math.abs(acceleration))} / 24 ชม.
          </p>
        )}
      </div>

      <a
        href={`https://www.youtube.com/watch?v=${video.id}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`ดู ${video.title} บน YouTube (เปิดแท็บใหม่)`}
        className="col-start-3 inline-flex min-h-8 w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:col-auto sm:justify-self-end"
      >
        ดูคลิป <ExternalLink className="size-3" aria-hidden="true" />
      </a>
    </li>
  );
}
