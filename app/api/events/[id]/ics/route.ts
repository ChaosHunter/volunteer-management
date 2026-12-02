import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { bad } from '@/lib/api-helpers';
import { buildEventIcs } from '@/lib/ics';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const event = db
    .prepare('SELECT id, title, summary, location, city, start_at, end_at, status FROM events WHERE id = ?')
    .get(id) as
    | {
        id: string;
        title: string;
        summary: string | null;
        location: string | null;
        city: string | null;
        start_at: string;
        end_at: string;
        status: string;
      }
    | undefined;

  if (!event || event.status === 'draft' || event.status === 'pending_review' || event.status === 'rejected') {
    return bad('未找到该活动', 404);
  }

  const origin = new URL(req.url).origin;
  const ics = buildEventIcs({
    id: event.id,
    title: event.title,
    summary: event.summary,
    location: event.location,
    city: event.city,
    startAt: event.start_at,
    endAt: event.end_at,
    url: `${origin}/portal/events/${event.id}`,
  });

  return new NextResponse(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="event-${event.id}.ics"`,
    },
  });
}
