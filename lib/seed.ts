import connectToDatabase from './mongodb';
import { User } from '@/models/User';
import { Department } from '@/models/Department';
import { Filiere } from '@/models/Filiere';
import { Group } from '@/models/Group';
import { Matiere } from '@/models/Matiere';
import { Affectation } from '@/models/Affectation';
import { Salle } from '@/models/Salle';
import { Seance } from '@/models/Seance';
import { Note } from '@/models/Note';
import { Absence } from '@/models/Absence';
import { Justificatif } from '@/models/Justificatif';
import { Annonce } from '@/models/Annonce';
import { hashPassword } from './auth';
import { Notification } from '@/models/Notification';
import { AgentConfig } from '@/models/AgentConfig';
import { NoteHistory } from '@/models/NoteHistory';
import { RiskScore } from '@/models/RiskScore';
import { Reclamation } from '@/models/Reclamation';
import { UniteEnseignement } from '@/models/UniteEnseignement';
import { DecisionJury } from '@/models/DecisionJury';
import { invalidateAgentConfigCache } from './agent-config';
import { runGradeAgentScan } from './grade-agent';

export async function seedDatabase(force: boolean = false) {
  await connectToDatabase();

  const userCount = await User.countDocuments();
  if (userCount > 0 && !force) {
    return { success: true, message: 'La base de données contient déjà des données.' };
  }

  // Clear existing collections if forcing
  if (force) {
    await Promise.all([
      User.deleteMany({}),
      Department.deleteMany({}),
      Filiere.deleteMany({}),
      Group.deleteMany({}),
      Matiere.deleteMany({}),
      Affectation.deleteMany({}),
      Salle.deleteMany({}),
      Seance.deleteMany({}),
      Note.deleteMany({}),
      Absence.deleteMany({}),
      Justificatif.deleteMany({}),
      Annonce.deleteMany({}),
      Notification.deleteMany({}),
      RiskScore.deleteMany({}),
      Reclamation.deleteMany({}),
      UniteEnseignement.deleteMany({}),
      DecisionJury.deleteMany({}),
      AgentConfig.deleteMany({}),
      NoteHistory.deleteMany({}),
    ]);
  }

  // 1. Départements
  const depInfo = await Department.create({
    nom: 'Informatique et Technologies Numériques',
    code: 'INFO',
    description: 'Département des sciences informatiques, génie logiciel et intelligence artificielle',
  });

  const depGE = await Department.create({
    nom: 'Génie Électrique et Systèmes Électroniques',
    code: 'GE',
    description: 'Département de télécommunications, IoT et systèmes embarqués',
  });

  // 2. Filières
  const filiereGL = await Filiere.create({
    nom: 'Génie Logiciel et Systèmes d’Information',
    niveau: 'Cycle Ingénieur 4ème Année',
    departement: depInfo._id,
  });

  const filiereSE = await Filiere.create({
    nom: 'Systèmes Embarqués et Objets Connectés',
    niveau: 'Cycle Ingénieur 4ème Année',
    departement: depGE._id,
  });

  // 3. Groupes
  const groupGL1 = await Group.create({
    nom: '4ALINFO-GL1',
    effectif: 28,
    filiere: filiereGL._id,
  });

  const groupGL2 = await Group.create({
    nom: '4ALINFO-GL2',
    effectif: 25,
    filiere: filiereGL._id,
  });

  const groupSE1 = await Group.create({
    nom: '4ALINFO-SE1',
    effectif: 22,
    filiere: filiereSE._id,
  });

  // 4. Utilisateurs
  const defaultPassword = await hashPassword('admin123');
  const profPassword = await hashPassword('prof123');
  const studentPassword = await hashPassword('etudiant123');

  // Admin
  const admin = await User.create({
    nom: 'Karim Mansouri',
    email: 'admin@uniconnect.tn',
    password: defaultPassword,
    role: 'admin',
    telephone: '+216 71 100 200',
  });

  // Enseignants
  const profDupont = await User.create({
    nom: 'Dr. Mehdi Ben Salem',
    email: 'prof.dupont@uniconnect.tn',
    password: profPassword,
    role: 'teacher',
    telephone: '+216 98 123 456',
  });

  const profBenali = await User.create({
    nom: 'Pr. Sonia Khemir',
    email: 'prof.benali@uniconnect.tn',
    password: profPassword,
    role: 'teacher',
    telephone: '+216 98 654 321',
  });

  // Étudiants (affiliés au groupe 4ALINFO-GL1)
  const studentAli = await User.create({
    nom: 'Ali Trabelsi',
    email: 'etudiant.ali@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
    telephone: '+216 55 111 222',
  });

  const studentSarah = await User.create({
    nom: 'Sarah Bouazizi',
    email: 'etudiant.sarah@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
    telephone: '+216 55 333 444',
  });

  const studentYoussef = await User.create({
    nom: 'Youssef Gharbi',
    email: 'etudiant.youssef@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
    telephone: '+216 55 555 666',
  });

  const studentNour = await User.create({
    nom: 'Nour Hammami',
    email: 'etudiant.nour@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
    telephone: '+216 55 777 888',
  });

  // Deux étudiants de plus dans GL1 : avec 6 étudiants notés, le positionnement par quartile
  // (masqué sous 5 étudiants pour l'anonymat) devient visible dans la démo.
  const studentAmine = await User.create({
    nom: 'Amine Ben Ahmed',
    email: 'etudiant.amine@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
  });
  const studentLina = await User.create({
    nom: 'Lina Mansouri',
    email: 'etudiant.lina@uniconnect.tn',
    password: studentPassword,
    role: 'student',
    groupe: groupGL1._id,
  });

  // 5. Matières
  const matWeb = await Matiere.create({
    nom: 'Développement Web Avancé & Mobile (PWA/Next.js)',
    code: 'GL-401',
    coefficient: 4,
    credits: 6,
    semestre: 'S1',
    filiere: filiereGL._id,
  });

  const matAlgo = await Matiere.create({
    nom: 'Algorithmique Avancée & Graphes',
    code: 'GL-402',
    coefficient: 3,
    credits: 5,
    semestre: 'S1',
    filiere: filiereGL._id,
    // Deux DS et pas de TP (démo des pondérations par matière).
    evaluations: [
      { code: 'DS', type: 'DS', libelle: 'DS 1', poids: 0.2 },
      { code: 'DS2', type: 'DS', libelle: 'DS 2', poids: 0.2 },
      { code: 'examen', type: 'examen', libelle: 'Examen', poids: 0.6 },
    ],
  });

  const matNoSQL = await Matiere.create({
    nom: 'Bases de Données NoSQL & MongoDB',
    code: 'GL-403',
    coefficient: 3,
    credits: 5,
    semestre: 'S1',
    filiere: filiereGL._id,
  });

  const matIA = await Matiere.create({
    nom: 'Intelligence Artificielle & Machine Learning',
    code: 'GL-404',
    coefficient: 3,
    credits: 4,
    semestre: 'S1',
    filiere: filiereGL._id,
  });

  // 6. Affectations
  await Affectation.create({
    anneeUniversitaire: '2025-2026',
    matiere: matWeb._id,
    enseignant: profDupont._id,
    groupe: groupGL1._id,
  });

  await Affectation.create({
    anneeUniversitaire: '2025-2026',
    matiere: matNoSQL._id,
    enseignant: profDupont._id,
    groupe: groupGL1._id,
  });

  await Affectation.create({
    anneeUniversitaire: '2025-2026',
    matiere: matAlgo._id,
    enseignant: profBenali._id,
    groupe: groupGL1._id,
  });

  await Affectation.create({
    anneeUniversitaire: '2025-2026',
    matiere: matIA._id,
    enseignant: profBenali._id,
    groupe: groupGL1._id,
  });

  // 7. Salles
  const salleLabo1 = await Salle.create({
    nom: 'Labo Info 301',
    capacite: 32,
    type: 'Laboratoire Informatique',
  });

  const salleAmphi = await Salle.create({
    nom: 'Amphi Alan Turing',
    capacite: 160,
    type: 'Amphithéâtre',
  });

  const salle204 = await Salle.create({
    nom: 'Salle 204 (TD)',
    capacite: 40,
    type: 'Salle de cours/TD',
  });

  // 8. Séances (Emploi du temps de 4ALINFO-GL1)
  const seanceWebLundi = await Seance.create({
    jour: 'Lundi',
    heureDebut: '08:30',
    heureFin: '11:45',
    matiere: matWeb._id,
    enseignant: profDupont._id,
    groupe: groupGL1._id,
    salle: salleLabo1._id,
    typeSeance: 'TP',
  });

  const seanceAlgoMardi = await Seance.create({
    jour: 'Mardi',
    heureDebut: '08:30',
    heureFin: '11:45',
    matiere: matAlgo._id,
    enseignant: profBenali._id,
    groupe: groupGL1._id,
    salle: salleAmphi._id,
    typeSeance: 'Cours',
  });

  const seanceNoSQLMercredi = await Seance.create({
    jour: 'Mercredi',
    heureDebut: '13:30',
    heureFin: '16:45',
    matiere: matNoSQL._id,
    enseignant: profDupont._id,
    groupe: groupGL1._id,
    salle: salleLabo1._id,
    typeSeance: 'TP',
  });

  const seanceIAJeudi = await Seance.create({
    jour: 'Jeudi',
    heureDebut: '10:00',
    heureFin: '12:00',
    matiere: matIA._id,
    enseignant: profBenali._id,
    groupe: groupGL1._id,
    salle: salle204._id,
    typeSeance: 'TD',
  });

  // UE du semestre S1 (délibération LMD) : moyenne d'UE pondérée par les coefficients,
  // moyenne du semestre pondérée par les crédits des UE.
  const ueDev = await UniteEnseignement.create({
    code: 'GL-UE1',
    nom: 'Développement logiciel',
    semestre: 'S1',
    filiere: filiereGL._id,
    credits: 11,
  });
  const ueAlgoIA = await UniteEnseignement.create({
    code: 'GL-UE2',
    nom: 'Algorithmique et intelligence artificielle',
    semestre: 'S1',
    filiere: filiereGL._id,
    credits: 9,
  });
  await Matiere.updateMany({ _id: { $in: [matWeb._id, matNoSQL._id] } }, { $set: { ue: ueDev._id } });
  await Matiere.updateMany({ _id: { $in: [matAlgo._id, matIA._id] } }, { $set: { ue: ueAlgoIA._id } });

  // 9. Notes
  // Ali (très bon étudiant)
  await Note.create({ valeur: 16.5, type: 'DS', etudiant: studentAli._id, matiere: matWeb._id });
  await Note.create({ valeur: 18.0, type: 'TP', etudiant: studentAli._id, matiere: matWeb._id });
  await Note.create({ valeur: 15.0, type: 'DS', etudiant: studentAli._id, matiere: matAlgo._id });
  await Note.create({ valeur: 16.0, type: 'DS', evaluation: 'DS2', etudiant: studentAli._id, matiere: matAlgo._id });
  await Note.create({ valeur: 17.5, type: 'TP', etudiant: studentAli._id, matiere: matNoSQL._id });

  // Sarah (excellente)
  await Note.create({ valeur: 18.5, type: 'DS', etudiant: studentSarah._id, matiere: matWeb._id });
  await Note.create({ valeur: 19.0, type: 'TP', etudiant: studentSarah._id, matiere: matWeb._id });
  await Note.create({ valeur: 17.0, type: 'DS', etudiant: studentSarah._id, matiere: matAlgo._id });
  // Absence justifiée au DS 2 : l'épreuve est exclue de sa moyenne.
  await Note.create({ valeur: 0, absence: 'ABJ', type: 'DS', evaluation: 'DS2', etudiant: studentSarah._id, matiere: matAlgo._id });

  // Youssef (étudiant en difficulté / risque pour tester la détection IA)
  await Note.create({ valeur: 6.5, type: 'DS', etudiant: studentYoussef._id, matiere: matWeb._id });
  await Note.create({ valeur: 8.0, type: 'TP', etudiant: studentYoussef._id, matiere: matWeb._id });
  await Note.create({ valeur: 7.0, type: 'DS', etudiant: studentYoussef._id, matiere: matAlgo._id });
  // Absence non justifiée au DS 2 : comptée 0.
  await Note.create({ valeur: 0, absence: 'ABS', type: 'DS', evaluation: 'DS2', etudiant: studentYoussef._id, matiere: matAlgo._id });

  // Nour (moyenne)
  await Note.create({ valeur: 11.5, type: 'DS', etudiant: studentNour._id, matiere: matWeb._id });
  await Note.create({ valeur: 12.0, type: 'TP', etudiant: studentNour._id, matiere: matWeb._id });
  // Amine (bon) : semestre 12,55 ; Lina (juste) : Web 10,3, Algo 9 → semestre 9,72 (hors fourchette des cas limites).
  await Note.create({ valeur: 13.0, type: 'DS', etudiant: studentAmine._id, matiere: matWeb._id });
  await Note.create({ valeur: 14.0, type: 'TP', etudiant: studentAmine._id, matiere: matWeb._id });
  await Note.create({ valeur: 12.0, type: 'DS', etudiant: studentAmine._id, matiere: matAlgo._id });
  await Note.create({ valeur: 11.0, type: 'DS', evaluation: 'DS2', etudiant: studentAmine._id, matiere: matAlgo._id });
  await Note.create({ valeur: 9.5, type: 'DS', etudiant: studentLina._id, matiere: matWeb._id });
  await Note.create({ valeur: 11.5, type: 'TP', etudiant: studentLina._id, matiere: matWeb._id });
  await Note.create({ valeur: 10.0, type: 'DS', etudiant: studentLina._id, matiere: matAlgo._id });
  await Note.create({ valeur: 8.0, type: 'DS', evaluation: 'DS2', etudiant: studentLina._id, matiere: matAlgo._id });

  // Cas limite pour le jury : Algorithmique 7,5 → semestre (11,7 × 11 + 7,5 × 9) / 20 = 9,81.
  await Note.create({ valeur: 7.5, type: 'DS', etudiant: studentNour._id, matiere: matAlgo._id });
  await Note.create({ valeur: 7.5, type: 'DS', evaluation: 'DS2', etudiant: studentNour._id, matiere: matAlgo._id });
  await Note.create({ valeur: 7.5, type: 'examen', etudiant: studentNour._id, matiere: matAlgo._id });

  // Lot en brouillon (démo publication) : DS de NoSQL saisi par Pr. Dupont, pas encore publié.
  // Invisible pour les étudiants ; sa publication déclenche l'agent (Lina < 10, Sarah ≥ 16).
  // Ali : 1,75 au lieu de 17,5. Avec 5 notes dans le lot, l'analyse d'anomalies le signale pour trois raisons :
  // écart à la moyenne du groupe (> 2 écarts-types), erreur de virgule probable et saut avec son TP (17,5).
  // Nour : 11,7, comme en Web, pour que la publication de ce lot ne change pas son cas limite (9,81).
  await Note.create({ valeur: 1.75, type: 'DS', statut: 'brouillon', etudiant: studentAli._id, matiere: matNoSQL._id });
  await Note.create({ valeur: 11.7, type: 'DS', statut: 'brouillon', etudiant: studentNour._id, matiere: matNoSQL._id });
  await Note.create({ valeur: 16.5, type: 'DS', statut: 'brouillon', etudiant: studentSarah._id, matiere: matNoSQL._id });
  await Note.create({ valeur: 8.5, type: 'DS', statut: 'brouillon', etudiant: studentLina._id, matiere: matNoSQL._id });
  await Note.create({ valeur: 14.0, type: 'DS', statut: 'brouillon', etudiant: studentAmine._id, matiere: matNoSQL._id });

  // Historique initial de chaque note (auteur : enseignant de la matière).
  const auteurParMatiere = new Map([
    [matWeb._id.toString(), profDupont._id],
    [matNoSQL._id.toString(), profDupont._id],
    [matAlgo._id.toString(), profBenali._id],
  ]);
  const seededNotes = await Note.find();
  await NoteHistory.insertMany(
    seededNotes.map((n) => ({
      noteId: n._id,
      etudiant: n.etudiant,
      matiere: n.matiere,
      type: n.type,
      evaluation: n.evaluation,
      nouvelleAbsence: n.absence ?? null,
      action: 'creation',
      ancienneValeur: null,
      nouvelleValeur: n.valeur,
      ancienStatut: null,
      nouveauStatut: n.statut,
      auteur: auteurParMatiere.get(n.matiere.toString()) ?? admin._id,
      date: n.createdAt,
      motif: 'Données de démonstration',
    }))
  );

  // Réclamation ouverte de Nour sur son TP de Développement Web (démo lot 5).
  const noteTpNour = await Note.findOne({ etudiant: studentNour._id, matiere: matWeb._id, type: 'TP' });
  if (noteTpNour) {
    const rec = await Reclamation.create({
      note: noteTpNour._id,
      etudiant: studentNour._id,
      matiere: matWeb._id,
      type: 'TP',
      valeurContestee: noteTpNour.valeur,
      motif: 'La partie « mode hors ligne » (question 4) n’a pas été comptée alors qu’elle fonctionne dans mon dépôt.',
    });
    await Notification.create({
      destinataire: profDupont._id,
      type: 'reclamation',
      gravite: 'avertissement',
      titre: 'Nouvelle réclamation : Nour Hammami (Développement Web Avancé & Mobile (PWA/Next.js))',
      message: `Nour Hammami conteste sa note de TP (${noteTpNour.valeur}/20) : « ${rec.motif} »`,
      lien: '/teacher/grades#reclamations',
      etudiant: studentNour._id,
      matiere: matWeb._id,
      dedupeKey: `reclamation:ouverte:${rec._id}:${profDupont._id}`,
    });
  }

  // 10. Absences
  // Ali: 1 absence justifiée
  const absAli = await Absence.create({
    date: new Date('2026-10-15'),
    statut: 'absent',
    justifiee: true,
    etudiant: studentAli._id,
    seance: seanceWebLundi._id,
    remarque: 'Certificat médical fourni',
  });

  await Justificatif.create({
    motif: 'Consultation médicale d’urgence pour état grippal aigu',
    pieceJointe: 'certificat_medical_dr_karoui_15_10_2026.pdf',
    decision: 'valide',
    absence: absAli._id,
    commentaireEnseignant: 'Justificatif conforme et validé',
  });

  // Youssef: plusieurs absences non justifiées (> 25% taux d'absence) pour tester alertes et IA
  await Absence.create({
    date: new Date('2026-10-06'),
    statut: 'absent',
    justifiee: false,
    etudiant: studentYoussef._id,
    seance: seanceWebLundi._id,
  });

  await Absence.create({
    date: new Date('2026-10-13'),
    statut: 'absent',
    justifiee: false,
    etudiant: studentYoussef._id,
    seance: seanceWebLundi._id,
  });

  const absYoussefPending = await Absence.create({
    date: new Date('2026-10-20'),
    statut: 'absent',
    justifiee: false,
    etudiant: studentYoussef._id,
    seance: seanceWebLundi._id,
  });

  await Justificatif.create({
    motif: 'Panne de transport ferroviaire sur la ligne banlieue sud',
    pieceJointe: 'attestation_retard_sncft.pdf',
    decision: 'en_attente',
    absence: absYoussefPending._id,
  });

  await Absence.create({
    date: new Date('2026-10-27'),
    statut: 'retard',
    justifiee: false,
    etudiant: studentYoussef._id,
    seance: seanceAlgoMardi._id,
    remarque: 'Arrivée avec 35 minutes de retard',
  });

  // 11. Annonces
  await Annonce.create({
    titre: 'Bienvenue sur UniConnect - Année Universitaire 2025/2026',
    contenu:
      'Chers étudiants et enseignants, l’application UniConnect centralise l’ensemble de vos activités pédagogiques (emploi du temps, notes, émargement hors ligne et justificatifs). Installez l’application sur votre smartphone pour recevoir les alertes.',
    portee: 'generale',
    auteur: admin._id,
    priorite: 'importante',
    date: new Date('2026-09-15'),
  });

  await Annonce.create({
    titre: 'Projet PWA Next.js : Consignes de rendu du Jalon 1',
    contenu:
      'Pour le groupe 4ALINFO-GL1, le rendu du premier jalon concernant l’architecture Server Actions et le mode hors ligne (IndexedDB) est fixé pour vendredi prochain à 23h59.',
    portee: 'groupe',
    auteur: profDupont._id,
    groupe: groupGL1._id,
    priorite: 'urgente',
    date: new Date('2026-10-28'),
  });

  await Annonce.create({
    titre: 'Séance de rattrapage en Algorithmique Avancée',
    contenu:
      'Une séance supplémentaire de résolution des problèmes de chemin le plus court aura lieu ce jeudi de 14h à 16h en Amphi Turing.',
    portee: 'groupe',
    auteur: profBenali._id,
    groupe: groupGL1._id,
    priorite: 'normale',
    date: new Date('2026-11-02'),
  });

  invalidateAgentConfigCache();
  // Let the grade agent analyse the seeded grades so notifications exist from the start.
  const agent = await runGradeAgentScan();
  console.log(`[Seed] Grade agent created ${agent.created} notification(s).`);

  console.log('[Seed] Database successfully seeded with full academic dataset!');
  return { success: true, message: 'Base de données initialisée avec succès avec données réalistes !' };
}
