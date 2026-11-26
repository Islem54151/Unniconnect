/**
 * Recalcul et stockage des scores de risque (lib/grade-risk.ts) à partir des notes publiées et
 * des absences. Appelé à chaque publication (groupes concernés) et lors d'une analyse complète.
 * Le passage d'un score de matière au niveau « élevé » alerte les enseignants de la matière.
 */
import mongoose from 'mongoose';
import connectToDatabase from './mongodb';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { User } from '@/models/User';
import { Matiere } from '@/models/Matiere';
import { Seance } from '@/models/Seance';
import { Absence } from '@/models/Absence';
import { Affectation } from '@/models/Affectation';
import { Notification } from '@/models/Notification';
import { RiskScore } from '@/models/RiskScore';
import { getAgentConfig } from './agent-config';
import { EvaluationDef, SimpleNote, computeSubjectAverage, effectiveValue, evaluationsOf } from './grade-utils';
import { RiskResult, absenceRate, computeRisk } from './grade-risk';

type Id = mongoose.Types.ObjectId;

interface StudentData {
  id: string;
  nom: string;
  groupe: string | null;
  /** Published grades by subject, in chronological order. */
  parMatiere: Map<string, GradeRow[]>;
}

type GradeRow = SimpleNote & { date: Date };

/** Values entering the trend: ABS counts 0, ABJ is left out. */
const chrono = (list: GradeRow[]) => list.map((n) => effectiveValue(n)).filter((v): v is number => v !== null);

/**
 * Recomputes the scores of every student in the given groups (all groups when omitted).
 * Returns the number of "Risque d'échec" notifications created.
 */
export async function recomputeRisks(groupIds?: string[]): Promise<number> {
  const config = await getAgentConfig();
  if (!config.risque.actif) return 0;
  await connectToDatabase();
  const cfg = config.risque;
  const seuil = config.seuilInsuffisant;

  const students = await User.find({
    role: 'student',
    ...(groupIds ? { groupe: { $in: groupIds } } : {}),
  })
    .select('_id nom groupe')
    .lean();
  if (students.length === 0) return 0;
  const studentIds = students.map((s) => s._id as Id);

  const [notes, matieres, seances, absences] = await Promise.all([
    Note.find({ etudiant: { $in: studentIds }, ...VISIBLE_NOTE_FILTER }).select('etudiant matiere type evaluation valeur absence date').lean(),
    Matiere.find().select('_id nom code coefficient evaluations').lean(),
    Seance.find().select('_id matiere groupe').lean(),
    Absence.find({ etudiant: { $in: studentIds }, statut: { $in: ['absent', 'retard'] } }).select('etudiant seance statut').lean(),
  ]);
  const coefOf = new Map(matieres.map((m) => [String(m._id), m.coefficient || 1]));
  const evalsOf = new Map<string, EvaluationDef[]>(matieres.map((m) => [String(m._id), evaluationsOf(m)]));
  const calc = { rattrapage: config.rattrapage.regle };
  const avgOf = (mid: string, list: GradeRow[]) => computeSubjectAverage(list, evalsOf.get(mid), calc);
  const matiereNom = new Map(matieres.map((m) => [String(m._id), m.nom]));
  const seanceInfo = new Map(seances.map((s) => [String(s._id), { matiere: String(s.matiere), groupe: String(s.groupe) }]));

  const data: StudentData[] = students.map((s) => {
    const parMatiere = new Map<string, GradeRow[]>();
    notes
      .filter((n) => String(n.etudiant) === String(s._id))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .forEach((n) => {
        const k = String(n.matiere);
        if (!parMatiere.has(k)) parMatiere.set(k, []);
        parMatiere.get(k)!.push({
          valeur: n.valeur,
          type: n.type,
          evaluation: n.evaluation,
          absence: n.absence,
          date: new Date(n.date),
        });
      });
    return { id: String(s._id), nom: s.nom, groupe: s.groupe ? String(s.groupe) : null, parMatiere };
  });

  // Averages per subject and overall, used for the class comparison and the subjects-in-danger count.
  const subjectAvg = new Map<string, Map<string, number>>(); // studentId → matiereId → avg
  const generalAvg = new Map<string, number>();
  for (const d of data) {
    const m = new Map<string, number>();
    let sum = 0;
    let coef = 0;
    d.parMatiere.forEach((list, mid) => {
      const a = avgOf(mid, list);
      if (a === null) return;
      m.set(mid, a);
      sum += a * (coefOf.get(mid) ?? 1);
      coef += coefOf.get(mid) ?? 1;
    });
    subjectAvg.set(d.id, m);
    if (coef > 0) generalAvg.set(d.id, sum / coef);
  }

  const classmates = (d: StudentData) => data.filter((o) => o.id !== d.id && o.groupe === d.groupe);
  const meanOrNull = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  const results: { etudiant: string; matiere: string | null; result: RiskResult }[] = [];
  for (const d of data) {
    const avgs = subjectAvg.get(d.id)!;
    const enDanger = [...avgs.values()].filter((a) => a < seuil).length;
    const own = absences.filter((a) => String(a.etudiant) === d.id);
    const groupSeances = seances.filter((s) => String(s.groupe) === d.groupe);

    // Per subject
    d.parMatiere.forEach((list, mid) => {
      const subjectAbs = own.filter((a) => seanceInfo.get(String(a.seance))?.matiere === mid);
      const hebdo = groupSeances.filter((s) => String(s.matiere) === mid).length;
      const r = computeRisk(
        {
          moyenne: avgs.get(mid) ?? null,
          notesChrono: chrono(list),
          moyenneClasse: meanOrNull(classmates(d).map((o) => subjectAvg.get(o.id)?.get(mid)).filter((x): x is number => x !== undefined)),
          matieresEnDanger: enDanger,
          tauxAbsence: hebdo > 0
            ? absenceRate(
                subjectAbs.filter((a) => a.statut === 'absent').length,
                subjectAbs.filter((a) => a.statut === 'retard').length,
                hebdo,
                cfg
              )
            : null,
        },
        cfg,
        seuil
      );
      if (r) results.push({ etudiant: d.id, matiere: mid, result: r });
    });

    // Overall
    const allChrono = [...d.parMatiere.values()].flat().sort((a, b) => a.date.getTime() - b.date.getTime());
    const r = computeRisk(
      {
        moyenne: generalAvg.get(d.id) ?? null,
        notesChrono: chrono(allChrono),
        moyenneClasse: meanOrNull(classmates(d).map((o) => generalAvg.get(o.id)).filter((x): x is number => x !== undefined)),
        matieresEnDanger: enDanger,
        tauxAbsence: groupSeances.length > 0
          ? absenceRate(
              own.filter((a) => a.statut === 'absent').length,
              own.filter((a) => a.statut === 'retard').length,
              groupSeances.length,
              cfg
            )
          : null,
      },
      cfg,
      seuil
    );
    if (r) results.push({ etudiant: d.id, matiere: null, result: r });
  }

  // Store, detecting transitions to the "élevé" level.
  let notifications = 0;
  for (const { etudiant, matiere, result } of results) {
    const previous = await RiskScore.findOne({ etudiant, matiere }).select('niveau entreesEleve').lean();
    const entering = result.niveau === 'eleve' && previous?.niveau !== 'eleve';
    const entreesEleve = (previous?.entreesEleve ?? 0) + (entering ? 1 : 0);
    await RiskScore.updateOne(
      { etudiant, matiere },
      { $set: { score: result.score, niveau: result.niveau, facteurs: result.facteurs, entreesEleve } },
      { upsert: true }
    );

    if (entering && matiere && config.regles.risqueEchec) {
      const d = data.find((x) => x.id === etudiant)!;
      const affs = await Affectation.find({ matiere, ...(d.groupe ? { groupe: d.groupe } : {}) }).select('enseignant').lean();
      const top = [...result.facteurs].sort((a, b) => b.contribution - a.contribution).slice(0, 2);
      for (const tid of new Set(affs.map((a) => String(a.enseignant)))) {
        const res = await Notification.updateOne(
          { dedupeKey: `risque:${tid}:${etudiant}:${matiere}:${entreesEleve}` },
          {
            $setOnInsert: {
              destinataire: tid,
              type: 'risque_echec',
              gravite: 'avertissement',
              titre: `Risque d’échec élevé : ${d.nom} (${matiereNom.get(matiere) ?? 'matière'})`,
              message: `Le score de risque de ${d.nom} en ${matiereNom.get(matiere) ?? 'cette matière'} passe à ${result.score}/100. Principaux facteurs : ${top
                .map((f) => `${f.libelle.toLowerCase()} (${f.detail})`)
                .join(' ; ')}.`,
              lien: '/teacher/grades',
              etudiant,
              matiere,
              lu: false,
              dedupeKey: `risque:${tid}:${etudiant}:${matiere}:${entreesEleve}`,
            },
          },
          { upsert: true }
        );
        notifications += res.upsertedCount;
      }
    }
  }
  return notifications;
}

/** Groups of the given students, to recompute the whole class after a publication. */
export async function groupsOfStudents(studentIds: string[]): Promise<string[]> {
  await connectToDatabase();
  const users = await User.find({ _id: { $in: studentIds } }).select('groupe').lean();
  return [...new Set(users.map((u) => (u.groupe ? String(u.groupe) : '')).filter(Boolean))];
}
