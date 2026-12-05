import { NextRequest } from 'next/server';
import { getNationalSynopSnapshot } from '@/lib/weather/providers/index.ts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;

      const sendSnapshot = async () => {
        if (closed) return;
        try {
          const snapshot = await getNationalSynopSnapshot();
          const payload = JSON.stringify({
            type: 'synop_sync',
            generatedAt: snapshot.generatedAt,
            observationCount: snapshot.observations.length,
            providers: snapshot.providers,
            latestReportTime: snapshot.observations[0]?.reportTime ?? null,
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: 'sync_error', timestamp: new Date().toISOString() })}\n\n`
            )
          );
        }
      };

      await sendSnapshot();

      const interval = setInterval(() => {
        sendSnapshot().catch(() => {});
      }, 60000);

      req.signal.addEventListener('abort', () => {
        closed = true;
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
