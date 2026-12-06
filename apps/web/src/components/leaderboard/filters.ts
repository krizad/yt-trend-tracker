const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function bangkokDay(date: Date) {
  return new Date(date.getTime() + BANGKOK_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function presetRange(today: string, days: number) {
  const midnight = new Date(`${today}T00:00:00+07:00`).getTime();
  return {
    from: new Date(midnight - (days - 1) * DAY_MS).toISOString(),
    to: new Date(midnight + DAY_MS - 1).toISOString(),
  };
}

export function leaderboardUrl(channel: string, from?: string, to?: string) {
  const query = new URLSearchParams();
  if (channel) query.set('channel', channel);
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  return query.size ? `/?${query.toString()}` : '/';
}
