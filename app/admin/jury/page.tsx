import { requireAuth } from '@/lib/auth';
import { buildJuryBoard, jurySemesters } from '@/lib/jury';
import { getAgentConfig } from '@/lib/agent-config';
import JuryBoard from '@/components/modules/JuryBoard';
import { Gavel } from 'lucide-react';

export default async function AdminJuryPage({ searchParams }: { searchParams: Promise<{ semestre?: string }> }) {
  await requireAuth(['admin']);
  const { semestre: requested } = await searchParams;
  const semestres = await jurySemesters();
  const semestre = requested && semestres.includes(requested) ? requested : semestres[0];
  const config = await getAgentConfig();

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Gavel className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Délibération du jury</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Moyennes par UE et par semestre selon les règles LMD configurées (compensation, capitalisation). Les cas
            limites sont mis en évidence avec les points de jury nécessaires.
          </p>
        </div>
      </div>
      {semestre ? (
        <JuryBoard
          board={await buildJuryBoard(semestre)}
          semestres={semestres}
          pointsJuryMax={config.lmd.pointsJuryMax}
          fourchette={[config.lmd.fourchetteBasse, config.lmd.fourchetteHaute]}
        />
      ) : (
        <p className="text-sm text-slate-500">Aucune matière n’est encore définie.</p>
      )}
    </div>
  );
}
