import { getHistory } from '@/lib/tracker-data';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ videoId: string }> },
) {
  const { videoId } = await params;
  if (!/^[\w-]{1,64}$/.test(videoId)) {
    return Response.json({ message: 'Invalid video ID' }, { status: 400 });
  }

  try {
    return Response.json(await getHistory(videoId), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Could not load video snapshots', error);
    return Response.json(
      { message: 'Could not load video snapshots' },
      { status: 502 },
    );
  }
}
