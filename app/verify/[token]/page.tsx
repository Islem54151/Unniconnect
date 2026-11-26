import Image from 'next/image';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { verifyTranscriptToken } from '@/lib/releve-signature';

export const metadata = { title: 'Vérification d’un relevé — UniConnect' };

const fmt = (n: number | null) => (n === null ? '—' : `${n.toFixed(2).replace('.', ',')}/20`);

/** Page publique : vérifie l'authenticité d'un relevé officiel à partir du lien de son QR code. */
export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = verifyTranscriptToken(decodeURIComponent(token), process.env.RELEVE_SECRET ?? '');

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
          <Image src="/logo.png" alt="Logo UniConnect" width={32} height={32} />
          <span className="font-extrabold text-lg text-[#03c9d7]">UNICONNECT</span>
          <span className="text-xs text-slate-400">• Vérification de relevé</span>
        </div>

        {res.ok ? (
          <div className="bg-white border border-emerald-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="bg-emerald-50 border-b border-emerald-200 p-5 flex items-center gap-3">
              <ShieldCheck className="w-8 h-8 text-emerald-600" />
              <div>
                <h1 className="text-lg font-black text-emerald-900">Relevé authentique</h1>
                <p className="text-xs text-emerald-800">
                  Ce relevé a été émis par UniConnect et son contenu n’a pas été modifié.
                </p>
              </div>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <dt className="text-[11px] uppercase text-slate-500">Étudiant</dt>
                  <dd className="font-bold text-slate-800">{res.payload.e}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase text-slate-500">Groupe</dt>
                  <dd className="font-bold text-slate-800">{res.payload.g || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase text-slate-500">Semestre</dt>
                  <dd className="font-bold text-slate-800">{res.payload.s}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase text-slate-500">Émis le</dt>
                  <dd className="font-bold text-slate-800">{res.payload.d.split('-').reverse().join('/')}</dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500">Relevé n° {res.payload.n}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[420px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                      <th className="py-2 pr-3">Matière</th>
                      <th className="py-2 pr-3">Moyenne</th>
                      <th className="py-2 pr-3">ECTS</th>
                      <th className="py-2">Résultat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {res.payload.x.map(([code, nom, moy, ects, ok]) => (
                      <tr key={code}>
                        <td className="py-2 pr-3">
                          <span className="font-mono text-slate-400 mr-2">{code}</span>
                          {nom}
                        </td>
                        <td className="py-2 pr-3 font-bold">{fmt(moy)}</td>
                        <td className="py-2 pr-3">{ects}</td>
                        <td className={`py-2 font-semibold ${ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {moy === null ? 'Non évaluée' : ok === 2 ? 'Compensée' : ok ? 'Validée' : 'Non validée'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-6 bg-slate-50 rounded-xl p-3">
                <p>
                  <span className="text-[11px] uppercase text-slate-500 block">Moyenne générale</span>
                  <span className="font-black text-slate-800">{fmt(res.payload.m)}</span>
                  {res.payload.pj ? (
                    <span className="block text-[11px] text-slate-500">dont {res.payload.pj} point(s) de jury</span>
                  ) : null}
                </p>
                {res.payload.dj && (
                  <p>
                    <span className="text-[11px] uppercase text-slate-500 block">Décision du jury</span>
                    <span className="font-bold text-slate-800">{res.payload.dj}</span>
                  </p>
                )}
                <p>
                  <span className="text-[11px] uppercase text-slate-500 block">Mention</span>
                  <span className="font-bold text-slate-800">{res.payload.me}</span>
                </p>
                <p>
                  <span className="text-[11px] uppercase text-slate-500 block">Crédits ECTS</span>
                  <span className="font-bold text-slate-800">
                    {res.payload.c[0]} / {res.payload.c[1]}
                  </span>
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-rose-200 rounded-2xl shadow-sm p-5 flex items-start gap-3">
            <ShieldX className="w-8 h-8 text-rose-600 shrink-0" />
            <div>
              <h1 className="text-lg font-black text-rose-900">Relevé non authentique</h1>
              <p className="text-sm text-rose-800">{res.reason}</p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
