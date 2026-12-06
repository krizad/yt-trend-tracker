'use client';

import { useEffect, useState, type RefObject } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { createClient } from '@/lib/supabase/client';
import type { VideoSnapshot, VideoWithChannel } from '@/types/database';

interface VideoDetailModalProps {
  video: VideoWithChannel | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: RefObject<HTMLButtonElement | null>;
}

const number = new Intl.NumberFormat('en');
const compact = new Intl.NumberFormat('en', { notation: 'compact' });
const chartTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
});

function ViewHistory({ videoId }: { videoId: string }) {
  const [snapshots, setSnapshots] =
    useState<Pick<VideoSnapshot, 'view_count' | 'tracked_at'>[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await createClient()
          .from('video_snapshots')
          .select('view_count, tracked_at')
          .eq('video_id', videoId)
          .order('tracked_at', { ascending: false })
          .limit(100);

        if (!cancelled) {
          if (error) setFailed(true);
          else setSnapshots((data ?? []).reverse());
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [videoId]);

  return (
    <section className="border-t pt-4">
      <h3 className="font-medium">ยอดวิวสะสมย้อนหลัง</h3>
      {failed ? (
        <p role="alert" className="mt-3 text-muted-foreground">
          โหลดประวัติยอดวิวไม่สำเร็จ
        </p>
      ) : !snapshots ? (
        <p role="status" className="mt-3 text-muted-foreground">
          กำลังโหลดประวัติยอดวิว
        </p>
      ) : snapshots.length < 2 ? (
        <p className="mt-3 text-muted-foreground">
          กราฟจะแสดงเมื่อเก็บข้อมูลได้อย่างน้อย 2 ครั้ง
        </p>
      ) : (
        <div className="mt-4 h-64 min-w-0 sm:h-72">
          <AreaChart
            responsive
            width="100%"
            height="100%"
            data={snapshots}
            margin={{ right: 12 }}
            title="กราฟยอดวิวสะสมตามเวลาที่เก็บข้อมูล"
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="tracked_at"
              tickFormatter={(time) => chartTime.format(new Date(time))}
              minTickGap={32}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            />
            <YAxis
              width={48}
              tickFormatter={(value) => compact.format(value)}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            />
            <Tooltip
              labelFormatter={(time) =>
                typeof time === 'string' ? chartTime.format(new Date(time)) : ''
              }
              formatter={(value) => [number.format(Number(value)), 'ยอดวิว']}
              contentStyle={{
                color: 'var(--foreground)',
                background: 'var(--popover)',
                borderColor: 'var(--border)',
              }}
            />
            <Area
              type="linear"
              dataKey="view_count"
              stroke="var(--accent)"
              fill="var(--accent)"
              fillOpacity={0.12}
              strokeWidth={2}
              isAnimationActive={false}
            />
          </AreaChart>
        </div>
      )}
    </section>
  );
}

export function VideoDetailModal({
  video,
  open,
  onOpenChange,
  finalFocus,
}: VideoDetailModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={finalFocus}
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
      >
        {video && (
          <>
            <DialogHeader>
              <DialogTitle className="break-words pr-9 text-lg leading-snug">
                {video.title}
              </DialogTitle>
              <p className="text-muted-foreground">
                {video.channels?.name ?? 'ไม่ทราบชื่อช่อง'} ·{' '}
                {new Date(video.published_at).toLocaleDateString('th-TH', {
                  dateStyle: 'medium',
                  timeZone: 'Asia/Bangkok',
                })}
              </p>
            </DialogHeader>

            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums">
              <div>
                <dt className="text-muted-foreground">VPH</dt>
                <dd className="font-semibold text-accent">
                  {number.format(video.vph ?? 0)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">ยอดวิวรวม</dt>
                <dd className="font-semibold">
                  {video.view_count == null
                    ? '—'
                    : number.format(video.view_count)}
                </dd>
              </div>
            </dl>

            <ViewHistory key={video.id} videoId={video.id} />
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 w-fit items-center gap-2 text-accent underline underline-offset-4"
            >
              ดูบน YouTube{' '}
              <ExternalLink className="size-4" aria-hidden="true" />
              <span className="sr-only">(เปิดแท็บใหม่)</span>
            </a>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
