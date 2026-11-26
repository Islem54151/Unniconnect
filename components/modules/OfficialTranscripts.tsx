import { FileBadge, Download, Lock } from 'lucide-react';

interface Props {
  semestres: { semestre: string; verrouille: boolean }[];
}

/** Official PDF transcripts: one per semester, available once the semester is locked after deliberation. */
export default function OfficialTranscripts({ semestres }: Props) {
  if (semestres.length === 0) return null;
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-3 print:hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <FileBadge className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Relevé officiel (PDF)</h2>
          <p className="text-[11px] text-slate-500">
            Document signé avec un QR code de vérification. Disponible après la délibération et le verrouillage du semestre.
          </p>
        </div>
      </div>
      <ul className="flex flex-wrap gap-2">
        {semestres.map((s) =>
          s.verrouille ? (
            <li key={s.semestre}>
              <a
                href={`/api/releve?semestre=${encodeURIComponent(s.semestre)}`}
                download
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#03c9d7] hover:bg-[#00b5b8] text-white"
              >
                <Download className="w-4 h-4" /> Semestre {s.semestre}
              </a>
            </li>
          ) : (
            <li
              key={s.semestre}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-500"
              title="Le semestre n’est pas encore verrouillé après délibération."
            >
              <Lock className="w-4 h-4" /> Semestre {s.semestre} : en attente de délibération
            </li>
          )
        )}
      </ul>
    </section>
  );
}
