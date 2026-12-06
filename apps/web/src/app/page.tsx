import Image from 'next/image';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { LeaderboardList } from '@/components/leaderboard/leaderboard-list';
import { DateRangeFilter } from '@/components/leaderboard/date-range-filter';
import {
  bangkokDay,
  leaderboardUrl,
  presetRange,
} from '@/components/leaderboard/filters';
import type { VideoSnapshot, VideoWithChannel } from '@/types/database';

const PAGE_SIZE = 50;

const dateTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
});

function parseDateParam(value: string | string[] | undefined) {
  if (typeof value !== 'string' || !value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

type LeaderboardVideo = VideoWithChannel & {
  video_snapshots: Pick<VideoSnapshot, 'view_count' | 'tracked_at'>[];
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const today = bangkokDay(new Date());
  const defaultRange = presetRange(today, 7);
  const fromParam = parseDateParam(params.from);
  const toParam = parseDateParam(params.to);
  const to = toParam ?? defaultRange.to;
  const candidateFrom =
    fromParam ?? presetRange(bangkokDay(new Date(to)), 7).from;
  const hasValidRange = candidateFrom <= to;
  const dateRange = hasValidRange ? { from: candidateFrom, to } : defaultRange;
  const customRange = hasValidRange && !!(fromParam || toParam);
  const channel = typeof params.channel === 'string' ? params.channel : '';
  const supabase = await createClient();

  let videoQuery = supabase
    .from('videos')
    .select('*, channels(*), video_snapshots(view_count, tracked_at)')
    .eq('is_short', false)
    .eq('is_live', false)
    .gte('published_at', dateRange.from)
    .lte('published_at', dateRange.to)
    .order('vph', { ascending: false, nullsFirst: false })
    .order('view_count', { ascending: false, nullsFirst: false })
    .order('id')
    .order('tracked_at', {
      ascending: false,
      referencedTable: 'video_snapshots',
    })
    .limit(1, { referencedTable: 'video_snapshots' })
    .limit(PAGE_SIZE);

  if (channel) videoQuery = videoQuery.eq('channel_id', channel);

  const [videoResult, channelResult] = await Promise.all([
    videoQuery,
    supabase.from('channels').select('id, name').order('name'),
  ]);

  const videos = ((videoResult.data ?? []) as LeaderboardVideo[]).map(
    ({ video_snapshots: [snapshot], ...video }) => ({
      ...video,
      view_count: snapshot?.view_count ?? video.view_count,
      updated_at: snapshot?.tracked_at,
    }),
  );
  const channels = channelResult.data ?? [];
  const latestUpdate = new Date(
    Math.max(
      ...videos.map((video) => Date.parse(video.updated_at ?? '') || 0),
      0,
    ),
  );
  const failed = !!(videoResult.error || channelResult.error);
  const title = process.env.NEXT_PUBLIC_APP_TITLE || 'YT Trend Tracker';

  return (
    <main className="flex-1">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-3 font-semibold"
          >
            <Image
              src="/icon.png"
              alt=""
              width={32}
              height={32}
              className="rounded-md"
            />
            <span className="truncate">{title}</span>
          </Link>
          <a
            href="https://github.com/krizad/yt-trend-tracker"
            className="shrink-0 py-2 text-sm text-muted-foreground hover:text-foreground"
          >
            GitHub
          </a>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
          อันดับวิดีโอ YouTube
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          เรียงตามยอดวิวที่เพิ่มขึ้นเฉลี่ยต่อชั่วโมง (VPH)
        </p>

        <DateRangeFilter
          {...dateRange}
          today={today}
          channels={channels}
          channel={channel}
          customRange={customRange}
        />

        {failed ? (
          <div role="alert" className="border-y py-8">
            <p>โหลดข้อมูลไม่สำเร็จ</p>
            <a
              className="mt-2 inline-block text-sm text-accent underline"
              href={leaderboardUrl(
                channel,
                customRange ? dateRange.from : undefined,
                customRange ? dateRange.to : undefined,
              )}
            >
              ลองโหลดอีกครั้ง
            </a>
          </div>
        ) : videos.length === 0 ? (
          <div className="border-y py-8">
            {channels.length === 0 ? (
              <p>ยังไม่มีข้อมูลช่องที่ติดตาม</p>
            ) : (
              <>
                <p>ไม่พบวิดีโอในช่องและช่วงวันที่ที่เลือก</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  ลองเลือกทุกช่องหรือขยายช่วงวันที่อัปโหลด
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <p>{videos.length} คลิป</p>
              {latestUpdate.getTime() > 0 && (
                <p>
                  เก็บยอดวิวล่าสุด{' '}
                  <time dateTime={latestUpdate.toISOString()}>
                    {dateTime.format(latestUpdate)}
                  </time>
                </p>
              )}
            </div>
            <LeaderboardList videos={videos} />
          </>
        )}
      </section>
    </main>
  );
}
