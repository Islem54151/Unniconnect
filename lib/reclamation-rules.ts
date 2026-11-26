/**
 * Règles des réclamations sur les notes (fonctions pures).
 *  - ouverture : note publiée (ni brouillon ni verrouillée), une seule réclamation ouverte par note,
 *                motif d'au moins `motifMin` caractères
 *  - traitement : seulement une réclamation ouverte ; acceptation = nouvelle note différente entre 0 et 20 ;
 *                 refus = réponse obligatoire
 */
import { effectiveStatut, StatutNote } from './grade-status';

export type Check = { ok: true } | { ok: false; error: string };

export function checkOpenReclamation(input: {
  noteStatut: StatutNote | null | undefined;
  hasOpenReclamation: boolean;
  motif: string;
  motifMin: number;
}): Check {
  const statut = effectiveStatut(input.noteStatut);
  if (statut === 'brouillon') return { ok: false, error: 'Cette note n’est pas encore publiée.' };
  if (statut === 'verrouillee') {
    return { ok: false, error: 'Cette note est verrouillée après délibération : la réclamation n’est plus possible.' };
  }
  if (input.hasOpenReclamation) return { ok: false, error: 'Une réclamation est déjà en cours pour cette note.' };
  if (input.motif.trim().length < input.motifMin) {
    return { ok: false, error: `Expliquez votre réclamation en au moins ${input.motifMin} caractères.` };
  }
  return { ok: true };
}

export function checkResolveReclamation(input: {
  statut: 'ouverte' | 'acceptee' | 'rejetee';
  decision: 'acceptee' | 'rejetee';
  valeurActuelle: number;
  nouvelleValeur: number | null;
  reponse: string;
}): Check {
  if (input.statut !== 'ouverte') return { ok: false, error: 'Cette réclamation a déjà été traitée.' };
  if (input.decision === 'rejetee') {
    if (input.reponse.trim().length < 3) return { ok: false, error: 'Une réponse est obligatoire pour refuser une réclamation.' };
    return { ok: true };
  }
  const v = input.nouvelleValeur;
  if (v === null || !Number.isFinite(v) || v < 0 || v > 20) {
    return { ok: false, error: 'Indiquez la note corrigée, entre 0 et 20.' };
  }
  if (v === input.valeurActuelle) {
    return { ok: false, error: 'La note corrigée est identique à la note actuelle : refusez la réclamation avec une réponse.' };
  }
  return { ok: true };
}
