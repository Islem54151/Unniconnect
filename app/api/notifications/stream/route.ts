import mongoose from 'mongoose';
import { getSession } from '@/lib/auth';
import { Notification } from '@/models/Notification';
import { getNotificationsForUser } from '@/lib/notifications';
import { changeStreamsSupported } from '@/lib/change-streams';

export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 25_000;
const DEBOUNCE_MS = 300;

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
};

/**
 * Flux SSE des notifications de l'utilisateur connecté.
 *  - event `notifications` : liste à jour (envoyée à la connexion puis à chaque changement)
 *  - event `fallback`      : change streams indisponibles, le client repasse en interrogation
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response('Non authentifié', { status: 401 });

  const encoder = new TextEncoder();
  const frame = (event: string, data: unknown) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  if (!(await changeStreamsSupported())) {
    return new Response(frame('fallback', { reason: 'change-streams-unavailable' }), { headers: SSE_HEADERS });
  }

  const userId = new mongoose.Types.ObjectId(session.id);
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(frame(event, data));
      };
      const pushList = async () => {
        try {
          send('notifications', await getNotificationsForUser(session.id, { limit: 20 }));
        } catch {
          // transient DB error: the next change will retry
        }
      };

      const changeStream = Notification.watch(
        [
          {
            $match: {
              operationType: { $in: ['insert', 'update', 'replace'] },
              'fullDocument.destinataire': userId,
            },
          },
        ],
        { fullDocument: 'updateLookup' }
      );
      // updateMany (« tout marquer comme lu ») emits one event per document: debounce them.
      changeStream.on('change', () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(pushList, DEBOUNCE_MS);
      });
      changeStream.on('error', () => {
        send('fallback', { reason: 'change-stream-error' });
        cleanup();
      });

      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(': ping\n\n'));
      }, HEARTBEAT_MS);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        if (timer) clearTimeout(timer);
        changeStream.close().catch(() => {});
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener('abort', cleanup);

      await pushList();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
