'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { bangkokDay, leaderboardUrl, presetRange } from './filters';

interface DateRangeFilterProps {
  from: string;
  to: string;
  today: string;
  channels: { id: string; name: string }[];
  channel: string;
  customRange: boolean;
}

const PRESETS = [
  { label: 'วันนี้', days: 1 },
  { label: '7 วัน', days: 7 },
  { label: '30 วัน', days: 30 },
];

const shortDate = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeZone: 'Asia/Bangkok',
});

function calendarDate(date: string) {
  return new Date(`${bangkokDay(new Date(date))}T00:00:00`);
}

function calendarDay(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function DateRangeFilter({
  from,
  to,
  today,
  channels,
  channel,
  customRange,
}: DateRangeFilterProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const range = { from: calendarDate(from), to: calendarDate(to) };

  function navigate(nextChannel: string, nextFrom?: string, nextTo?: string) {
    startTransition(() => {
      router.push(leaderboardUrl(nextChannel, nextFrom, nextTo), {
        scroll: false,
      });
    });
  }

  function applyRange() {
    if (!draft?.from || !draft.to) return;
    const start = presetRange(calendarDay(draft.from), 1);
    const end = presetRange(calendarDay(draft.to), 1);
    setOpen(false);
    navigate(channel, start.from, end.to);
  }

  return (
    <div className="mb-5 mt-6 border-y py-4">
      <fieldset
        disabled={pending}
        className="flex flex-wrap items-end gap-x-5 gap-y-3"
      >
        <label className="grid w-full gap-1.5 text-sm sm:w-56">
          <span className="text-muted-foreground">ช่อง YouTube</span>
          <select
            value={channel}
            onChange={(event) =>
              navigate(
                event.target.value,
                customRange ? from : undefined,
                customRange ? to : undefined,
              )
            }
            className="h-10 w-full rounded-md border bg-card px-2.5 scheme-dark focus-visible:outline-2 focus-visible:outline-accent"
          >
            <option value="">ทุกช่อง</option>
            {channel && !channels.some((item) => item.id === channel) && (
              <option value={channel}>ไม่พบช่องนี้</option>
            )}
            {channels.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid w-full gap-1.5 sm:w-auto">
          <span className="text-sm text-muted-foreground" id="upload-range">
            วันที่อัปโหลด
          </span>
          <Popover
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              if (nextOpen) setDraft(range);
            }}
          >
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  aria-describedby="upload-range"
                  className="h-10 justify-start font-normal"
                />
              }
            >
              <CalendarDays aria-hidden="true" />
              {shortDate.formatRange(new Date(from), new Date(to))}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0">
              <Calendar
                mode="range"
                selected={draft}
                defaultMonth={range.from}
                onSelect={setDraft}
              />
              <div className="flex justify-end border-t p-2">
                <Button
                  type="button"
                  disabled={!draft?.from || !draft.to}
                  onClick={applyRange}
                >
                  ใช้ช่วงวันที่
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="ช่วงวันที่ลัด"
        >
          {PRESETS.map(({ label, days }) => {
            const preset = presetRange(today, days);
            const active = from === preset.from && to === preset.to;
            return (
              <Button
                key={days}
                type="button"
                variant={active ? 'secondary' : 'ghost'}
                className={active ? 'h-10 text-accent' : 'h-10'}
                aria-pressed={active}
                onClick={() => navigate(channel, preset.from, preset.to)}
              >
                {label}
              </Button>
            );
          })}
          {(channel || customRange) && (
            <Button
              type="button"
              variant="ghost"
              className="h-10"
              onClick={() => navigate('')}
            >
              ล้างตัวกรอง
            </Button>
          )}
        </div>
      </fieldset>
      <p role="status" className="sr-only">
        {pending ? 'กำลังโหลดอันดับ' : ''}
      </p>
    </div>
  );
}
