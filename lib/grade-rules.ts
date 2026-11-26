/**
 * Règles de l'agent de suivi des notes (fonction pure, sans accès base de données).
 *
 *  - note_faible           : note < seuilInsuffisant (critique si < seuilCritique)
 *  - regression            : baisse >= seuilBaisse par rapport à la valeur précédente
 *  - moyenne_insuffisante  : note >= seuilInsuffisant mais moyenne de la matière < seuilInsuffisant
 *  - rattrapage            : la note d'examen requise dépasse 20
 *  - excellence            : note >= seuilExcellence
 *  - matiere_validee       : la moyenne repasse au-dessus de seuilInsuffisant
 *  - alerte_enseignant     : copie des alertes note_faible / rattrapage aux enseignants
 */
import type { AgentConfigValues } from '@/models/AgentConfig';
import type { NotificationGravite, NotificationType } from '@/models/Notification';
import {
  Absence,
  DEFAULT_EVALUATIONS,
  EvalType,
  EvaluationDef,
  RattrapageRegle,
  SimpleNote,
  codeOf,
  computeSubjectAverage,
  evaluationLabel,
  requiredExamGrade,
} from './grade-utils';

export interface RuleInput {
  etudiantId: string;
  etudiantNom: string;
  matiereId: string;
  matiereNom: string;
  matiereCode: string;
  type: EvalType;
  /** Evaluation code within the subject (defaults to the type). */
  evaluation?: string;
  valeur: number;
  /** ABS counts as 0; ABJ disables the rules based on the grade value. */
  absence?: Absence | null;
  /** The subject's evaluation scheme (default DS/TP/Examen). */
  evaluations?: EvaluationDef[];
  regleRattrapage?: RattrapageRegle;
  /** Value before this update, if the grade already existed. */
  previousValeur?: number | null;
  /** All current grades of the student in this subject (including the new one). */
  notes: SimpleNote[];
  /** Teachers in charge of this subject for the student's group. */
  enseignantIds: string[];
  /** 'scan' skips event-based rules (regression, validation) that need a before/after. */
  mode: 'event' | 'scan';
}

export interface PendingNotification {
  destinataire: string;
  type: NotificationType;
  gravite: NotificationGravite;
  titre: string;
  message: string;
  lien: string;
  dedupeKey: string;
}

export const fmtGrade = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.?0+$/, ''));

export function evaluateGradeRules(input: RuleInput, config: AgentConfigValues): PendingNotification[] {
  const { etudiantId: sid, matiereId: mid, type, previousValeur, notes, mode } = input;
  const code = input.evaluation || type;
  const evals = input.evaluations ?? DEFAULT_EVALUATIONS;
  const calc = { rattrapage: input.regleRattrapage };
  // ABJ is excluded from the calculation: NaN makes every value-based comparison below false.
  const valeur = input.absence === 'ABJ' ? Number.NaN : input.absence === 'ABS' ? 0 : input.valeur;
  const valeurTxt = input.absence === 'ABS' ? 'ABS (0/20)' : `${fmtGrade(valeur)}/20`;
  const { seuilInsuffisant, seuilCritique, seuilBaisse, seuilExcellence, regles } = config;

  const moyenne = computeSubjectAverage(notes, evals, calc);
  const notesBefore: SimpleNote[] = notes
    .filter((n) => codeOf(n) !== code)
    .concat(previousValeur != null ? [{ type, evaluation: code, valeur: previousValeur }] : []);
  const moyenneBefore = computeSubjectAverage(notesBefore, evals, calc);
  const examNeeded = requiredExamGrade(notes, seuilInsuffisant, evals);

  const label = evaluationLabel(code, evals);
  const matNom = `${input.matiereNom} (${input.matiereCode})`;
  const moyStr = moyenne !== null ? fmtGrade(Number(moyenne.toFixed(2))) : null;
  const pending: PendingNotification[] = [];
  const teacherAlerts: { titre: string; message: string; gravite: NotificationGravite; key: string }[] = [];

  const examHint =
    examNeeded === null
      ? ''
      : examNeeded > 20
      ? ' Même avec 20/20 à l’examen, la validation n’est plus possible : rattrapage à prévoir.'
      : ` Il vous faut au moins ${fmtGrade(examNeeded)}/20 à l’examen pour valider la matière.`;

  if (regles.noteFaible && valeur < seuilInsuffisant) {
    const critique = valeur < seuilCritique;
    const key = `note_faible:${sid}:${mid}:${code}:${valeur}`;
    pending.push({
      destinataire: sid,
      type: 'note_faible',
      gravite: critique ? 'critique' : 'avertissement',
      titre: `Note insuffisante en ${input.matiereNom}`,
      message: `Vous avez obtenu ${valeurTxt} au ${label} de ${matNom}.${
        moyStr !== null ? ` Moyenne actuelle : ${moyStr}/20.` : ''
      }${examHint} Pensez à contacter votre enseignant ou à utiliser l’Assistant IA pour un plan de révision.`,
      lien: '/student/grades',
      dedupeKey: key,
    });
    teacherAlerts.push({
      titre: `${input.etudiantNom} : ${valeurTxt} en ${input.matiereNom}`,
      message: `Note de ${label} inférieure à ${fmtGrade(seuilInsuffisant)} pour ${input.etudiantNom} en ${matNom}.${
        moyStr !== null ? ` Moyenne matière : ${moyStr}/20.` : ''
      } Un suivi individualisé est recommandé.`,
      gravite: critique ? 'critique' : 'avertissement',
      key,
    });
  }

  if (
    regles.regression &&
    mode === 'event' &&
    previousValeur != null &&
    previousValeur - valeur >= seuilBaisse
  ) {
    pending.push({
      destinataire: sid,
      type: 'regression',
      gravite: 'avertissement',
      titre: `Baisse de ${fmtGrade(previousValeur - valeur)} points en ${input.matiereNom}`,
      message: `Votre note de ${label} en ${matNom} est passée de ${fmtGrade(previousValeur)}/20 à ${fmtGrade(valeur)}/20.`,
      lien: '/student/grades',
      dedupeKey: `regression:${sid}:${mid}:${code}:${previousValeur}->${valeur}`,
    });
  }

  if (
    regles.moyenneInsuffisante &&
    valeur >= seuilInsuffisant &&
    moyenne !== null &&
    moyenne < seuilInsuffisant &&
    notes.length >= 2
  ) {
    pending.push({
      destinataire: sid,
      type: 'moyenne_insuffisante',
      gravite: 'avertissement',
      titre: `Moyenne en danger en ${input.matiereNom}`,
      message: `Malgré ${fmtGrade(valeur)}/20 au ${label}, votre moyenne en ${matNom} reste à ${moyStr}/20.${examHint}`,
      lien: '/student/grades',
      dedupeKey: `moyenne:${sid}:${mid}:${moyenne.toFixed(2)}`,
    });
  }

  if (regles.rattrapage && examNeeded !== null && examNeeded > 20) {
    const key = `rattrapage:${sid}:${mid}:${examNeeded}`;
    pending.push({
      destinataire: sid,
      type: 'rattrapage',
      gravite: 'critique',
      titre: `Rattrapage probable en ${input.matiereNom}`,
      message: `Avec vos notes actuelles, il faudrait ${fmtGrade(examNeeded)}/20 à l’examen de ${matNom} pour valider. Contactez votre enseignant pour organiser un accompagnement.`,
      lien: '/student/grades',
      dedupeKey: key,
    });
    teacherAlerts.push({
      titre: `Rattrapage probable : ${input.etudiantNom} (${input.matiereCode})`,
      message: `${input.etudiantNom} ne peut plus valider ${matNom} à l’examen (il faudrait ${fmtGrade(examNeeded)}/20).`,
      gravite: 'critique',
      key,
    });
  }

  if (regles.excellence && valeur >= seuilExcellence) {
    pending.push({
      destinataire: sid,
      type: 'excellence',
      gravite: 'succes',
      titre: `Excellent résultat en ${input.matiereNom} 🎉`,
      message: `Félicitations ! ${fmtGrade(valeur)}/20 au ${label} de ${matNom}. Continuez ainsi.`,
      lien: '/student/grades',
      dedupeKey: `excellence:${sid}:${mid}:${code}:${valeur}`,
    });
  }

  if (
    regles.matiereValidee &&
    mode === 'event' &&
    moyenneBefore !== null &&
    moyenneBefore < seuilInsuffisant &&
    moyenne !== null &&
    moyenne >= seuilInsuffisant
  ) {
    pending.push({
      destinataire: sid,
      type: 'matiere_validee',
      gravite: 'succes',
      titre: `Moyenne remontée en ${input.matiereNom}`,
      message: `Votre moyenne en ${matNom} passe de ${fmtGrade(Number(moyenneBefore.toFixed(2)))} à ${moyStr}/20 : la matière est de nouveau en voie de validation.`,
      lien: '/student/grades',
      dedupeKey: `validee:${sid}:${mid}:${moyenne.toFixed(2)}`,
    });
  }

  if (regles.copieEnseignants) {
    for (const tid of input.enseignantIds) {
      for (const t of teacherAlerts) {
        pending.push({
          destinataire: tid,
          type: 'alerte_enseignant',
          gravite: t.gravite,
          titre: t.titre,
          message: t.message,
          lien: '/teacher/grades',
          dedupeKey: `ens:${tid}:${t.key}`,
        });
      }
    }
  }

  return pending;
}
