'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, AlertTriangle, AlertOctagon, CheckCircle2, Info, CheckCheck } from 'lucide-react';
import {
  getMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/app/(modules)/notifications/actions';

type Gravite = 'info' | 'succes' | 'avertissement' | 'critique';

interface NotificationItem {
  id: string;
  gravite: Gravite;
  titre: string;
  message: string;
  lien: string;
  lu: boolean;
  createdAt: string;
}

const POLL_MS = 30_000;

const graviteStyle: Record<Gravite, { icon: typeof Info; cls: string }> = {
  critique: { icon: AlertOctagon, cls: 'bg-rose-100 text-rose-700' },
  avertissement: { icon: AlertTriangle, cls: 'bg-amber-100 text-amber-700' },
  succes: { icon: CheckCircle2, cls: 'bg-emerald-100 text-emerald-700' },
  info: { icon: Info, cls: 'bg-cyan-100 text-cyan-700' },
};

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'à l’instant';
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  return new Date(iso).toLocaleDateString('fr-FR');
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await getMyNotificationsAction();
      setItems(res.items);
      setUnread(res.unreadCount);
    } catch {
      // offline or session expired: keep the last known state
    }
  }, []);

  // Real time via SSE (MongoDB change streams); falls back to polling when the server
  // says change streams are unavailable or the stream cannot be kept open.
  useEffect(() => {
    let poll: ReturnType<typeof setInterval> | null = null;
    let first: ReturnType<typeof setTimeout> | null = null;
    const startPolling = () => {
      if (poll) return;
      first = setTimeout(refresh, 0);
      poll = setInterval(refresh, POLL_MS);
    };

    if (typeof EventSource === 'undefined') {
      startPolling();
    } else {
      const es = new EventSource('/api/notifications/stream');
      es.addEventListener('notifications', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as { items: NotificationItem[]; unreadCount: number };
          setItems(data.items);
          setUnread(data.unreadCount);
        } catch {
          // ignore malformed frame
        }
      });
      es.addEventListener('fallback', () => {
        es.close();
        startPolling();
      });
      es.onerror = () => {
        // The browser retries on its own; once it gives up, switch to polling.
        if (es.readyState === EventSource.CLOSED) startPolling();
      };
      return () => {
        es.close();
        if (first) clearTimeout(first);
        if (poll) clearInterval(poll);
      };
    }
    return () => {
      if (first) clearTimeout(first);
      if (poll) clearInterval(poll);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const markRead = (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, lu: true } : n)));
    setUnread((u) => Math.max(0, u - (items.find((n) => n.id === id && !n.lu) ? 1 : 0)));
    startTransition(async () => {
      await markNotificationReadAction(id);
      router.refresh();
    });
  };

  const markAll = () => {
    setItems((prev) => prev.map((n) => ({ ...n, lu: true })));
    setUnread(0);
    startTransition(async () => {
      await markAllNotificationsReadAction();
      router.refresh();
    });
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) refresh();
        }}
        title="Notifications"
        aria-label={`Notifications (${unread} non lue(s))`}
        className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-[#03c9d7] hover:bg-teal-50 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-14 sm:top-auto sm:mt-2 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-sm font-bold text-slate-800">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-[11px] font-semibold text-[#03c9d7] hover:underline flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Tout marquer comme lu
              </button>
            )}
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-8">Aucune notification pour le moment.</p>
            )}
            {items.map((n) => {
              const { icon: Icon, cls } = graviteStyle[n.gravite] || graviteStyle.info;
              const body = (
                <div className={`flex gap-3 px-4 py-3 text-xs ${n.lu ? 'bg-white' : 'bg-teal-50/40'}`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${cls}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`font-bold ${n.lu ? 'text-slate-600' : 'text-slate-900'}`}>{n.titre}</span>
                      {!n.lu && <span className="w-2 h-2 rounded-full bg-[#03c9d7] shrink-0 mt-1" />}
                    </div>
                    <p className="text-slate-600 leading-snug line-clamp-3">{n.message}</p>
                    <span className="text-[10px] text-slate-400">{timeAgo(n.createdAt)}</span>
                  </div>
                </div>
              );
              return n.lien ? (
                <Link
                  key={n.id}
                  href={n.lien}
                  onClick={() => {
                    if (!n.lu) markRead(n.id);
                    setOpen(false);
                  }}
                  className="block hover:bg-slate-50"
                >
                  {body}
                </Link>
              ) : (
                <button key={n.id} type="button" onClick={() => markRead(n.id)} className="block w-full text-left">
                  {body}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
