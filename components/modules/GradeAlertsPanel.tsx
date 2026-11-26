'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Bot, Check } from 'lucide-react';
import { markNotificationReadAction } from '@/app/(modules)/notifications/actions';

type Gravite = 'info' | 'succes' | 'avertissement' | 'critique';

export interface GradeAlertItem {
  id: string;
  gravite: Gravite;
  titre: string;
  message: string;
  lien: string;
  lu: boolean;
  createdAt: string;
}

const style: Record<Gravite, { icon: typeof Info; box: string; iconCls: string }> = {
  critique: { icon: AlertOctagon, box: 'border-rose-200 bg-rose-50/60', iconCls: 'bg-rose-100 text-rose-700' },
  avertissement: { icon: AlertTriangle, box: 'border-amber-200 bg-amber-50/60', iconCls: 'bg-amber-100 text-amber-700' },
  succes: { icon: CheckCircle2, box: 'border-emerald-200 bg-emerald-50/60', iconCls: 'bg-emerald-100 text-emerald-700' },
  info: { icon: Info, box: 'border-cyan-200 bg-cyan-50/60', iconCls: 'bg-cyan-100 text-cyan-700' },
};

interface Props {
  title: string;
  subtitle?: string;
  items: GradeAlertItem[];
  emptyText: string;
  footerHref?: string;
  footerLabel?: string;
}

export default function GradeAlertsPanel({ title, subtitle, items, emptyText, footerHref, footerLabel }: Props) {
  const [list, setList] = useState(items);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const dismiss = (id: string) => {
    setList((prev) => prev.map((n) => (n.id === id ? { ...n, lu: true } : n)));
    startTransition(async () => {
      await markNotificationReadAction(id);
      router.refresh();
    });
  };

  const unread = list.filter((n) => !n.lu).length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
        <div>
          <h3 className="font-bold text-sm sm:text-base text-slate-800 flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#03c9d7]" />
            {title}
            {unread > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                {unread} nouvelle(s)
              </span>
            )}
          </h3>
          {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {footerHref && (
          <Link href={footerHref} className="text-xs text-[#03c9d7] font-semibold hover:underline shrink-0">
            {footerLabel} →
          </Link>
        )}
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-slate-400 py-4 text-center">{emptyText}</p>
      ) : (
        <div className="space-y-2">
          {list.map((n) => {
            const s = style[n.gravite] || style.info;
            const Icon = s.icon;
            return (
              <div
                key={n.id}
                className={`p-3 rounded-xl border text-xs flex gap-3 transition-opacity ${s.box} ${
                  n.lu ? 'opacity-60' : ''
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${s.iconCls}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-slate-800">{n.titre}</span>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">
                      {new Date(n.createdAt).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-snug">{n.message}</p>
                  {!n.lu && (
                    <button
                      type="button"
                      onClick={() => dismiss(n.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#03c9d7]"
                    >
                      <Check className="w-3 h-3" /> Marquer comme lu
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
