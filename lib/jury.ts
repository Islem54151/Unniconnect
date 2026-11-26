/**
 * Données de la vue jury d'un semestre : pour chaque filière, ses UE et le résultat LMD de chaque
 * étudiant (lib/lmd.ts), calculé sur les notes publiées avec les règles configurées.
 */
import connectToDatabase from './mongodb';
import { Matiere } from '@/models/Matiere';
import { Filiere } from '@/models/Filiere';
import { Group } from '@/models/Group';
import { User } from '@/models/User';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { UniteEnseignement } from '@/models/UniteEnseignement';
import { DecisionJury } from '@/models/DecisionJury';
import { getAgentConfig } from './agent-config';
import { RATTRAPAGE_CODE, codeOf, computeSubjectAverage, evaluationsOf } from './grade-utils';
import { Decision, SemesterResult, UEInput, computeSemester } from './lmd';

export interface JuryRow {
  etudiantId: string;
  nom: string;
  groupe: string;
  result: SemesterResult;
  decision: {
    decision: Decision;
    pointsJury: number;
    historique: { decision: Decision; pointsJury: number; motif: string; date: string }[];
  } | null;
}

export interface JuryFiliere {
  id: string;
  nom: string;
  ues: { id: string; code: string; nom: string; credits: number; matieres: string[] }[];
  rows: JuryRow[];
}

export interface JuryBoard {
  semestre: string;
  verrouille: boolean;
  filieres: JuryFiliere[];
  /** Students without a recorded decision. */
  sansDecision: number;
}

/** Semesters that have subjects. */
export async function jurySemesters(): Promise<string[]> {
  await connectToDatabase();
  const s: string[] = await Matiere.distinct('semestre');
  return s.sort();
}

/**
 * @param override points to use for one student instead of the saved ones (to check a decision before saving it)
 */
export async function buildJuryBoard(
  semestre: string,
  override?: { etudiantId: string; pointsJury: number }
): Promise<JuryBoard> {
  await connectToDatabase();
  const config = await getAgentConfig();
  const calc = { rattrapage: config.rattrapage.regle };

  const matieres = await Matiere.find({ semestre }).sort({ code: 1 }).lean();
  const filiereIds = [...new Set(matieres.map((m) => String(m.filiere)))];
  const [filieres, ues, groups, decisions] = await Promise.all([
    Filiere.find({ _id: { $in: filiereIds } }).select('nom').lean(),
    UniteEnseignement.find({ semestre }).sort({ code: 1 }).lean(),
    Group.find({ filiere: { $in: filiereIds } }).select('nom filiere').lean(),
    DecisionJury.find({ semestre }).lean(),
  ]);
  const students = await User.find({ role: 'student', groupe: { $in: groups.map((g) => g._id) } })
    .select('nom groupe')
    .sort({ nom: 1 })
    .lean();
  const notes = await Note.find({
    etudiant: { $in: students.map((s) => s._id) },
    matiere: { $in: matieres.map((m) => m._id) },
    ...VISIBLE_NOTE_FILTER,
  })
    .select('etudiant matiere type evaluation valeur absence')
    .lean();

  let sansDecision = 0;
  const result: JuryFiliere[] = filieres.map((f) => {
    const fMatieres = matieres.filter((m) => String(m.filiere) === String(f._id));
    // UEs of the programme; a subject without UE counts as its own UE.
    const fUes = ues.filter((u) => String(u.filiere) === String(f._id));
    const groupsOf = groups.filter((g) => String(g.filiere) === String(f._id));
    const layout = [
      ...fUes.map((u) => ({
        id: String(u._id),
        code: u.code,
        nom: u.nom,
        credits: u.credits,
        matieres: fMatieres.filter((m) => m.ue && String(m.ue) === String(u._id)),
      })),
      ...fMatieres
        .filter((m) => !m.ue || !fUes.some((u) => String(u._id) === String(m.ue)))
        .map((m) => ({ id: `m:${m._id}`, code: m.code, nom: m.nom, credits: m.credits, matieres: [m] })),
    ].filter((u) => u.matieres.length > 0);

    const rows: JuryRow[] = students
      .filter((s) => groupsOf.some((g) => String(g._id) === String(s.groupe)))
      .map((s) => {
        const own = notes.filter((n) => String(n.etudiant) === String(s._id));
        const ueInputs: UEInput[] = layout.map((u) => ({
          id: u.id,
          code: u.code,
          nom: u.nom,
          credits: u.credits,
          matieres: u.matieres.map((m) => {
            const evals = evaluationsOf(m);
            const mine = own.filter((n) => String(n.matiere) === String(m._id));
            const avg = computeSubjectAverage(mine, evals, calc);
            return {
              matiereId: String(m._id),
              code: m.code,
              nom: m.nom,
              coefficient: m.coefficient,
              credits: m.credits,
              moyenne: avg === null ? null : Math.round(avg * 100) / 100,
              rattrapagePossible: evals.some((e) => e.type === 'examen') && !mine.some((n) => codeOf(n) === RATTRAPAGE_CODE),
            };
          }),
        }));
        const d = decisions.find((x) => String(x.etudiant) === String(s._id));
        if (!d) sansDecision++;
        return {
          etudiantId: String(s._id),
          nom: s.nom,
          groupe: groupsOf.find((g) => String(g._id) === String(s.groupe))?.nom ?? '',
          result: computeSemester(
            ueInputs,
            config.lmd,
            override?.etudiantId === String(s._id) ? override.pointsJury : d?.pointsJury ?? 0
          ),
          decision: d
            ? {
                decision: d.decision,
                pointsJury: d.pointsJury,
                historique: d.historique.map((h) => ({
                  decision: h.decision,
                  pointsJury: h.pointsJury,
                  motif: h.motif,
                  date: new Date(h.date).toISOString(),
                })),
              }
            : null,
        };
      });

    return {
      id: String(f._id),
      nom: f.nom,
      ues: layout.map((u) => ({ id: u.id, code: u.code, nom: u.nom, credits: u.credits, matieres: u.matieres.map((m) => m.code) })),
      rows,
    };
  });

  return {
    semestre,
    verrouille: matieres.length > 0 && matieres.every((m) => m.verrouillee),
    filieres: result,
    sansDecision,
  };
}

/** LMD result of one student for each semester of the programme (same calculation as the jury view). */
export async function studentLmd(etudiantId: string): Promise<{ semestre: string; row: JuryRow }[]> {
  const out: { semestre: string; row: JuryRow }[] = [];
  for (const semestre of await jurySemesters()) {
    const board = await buildJuryBoard(semestre);
    const row = board.filieres.flatMap((f) => f.rows).find((r) => r.etudiantId === etudiantId);
    if (row) out.push({ semestre, row });
  }
  return out;
}
