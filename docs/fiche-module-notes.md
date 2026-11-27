# Fiche — le module Notes de UniConnect au regard du cours

Pour chaque chapitre du cours ([resume-cours.md](resume-cours.md)) : ce que le module Notes met en œuvre, et où le trouver dans le code. Une série de questions de révision avec leurs réponses suit.

> Les diapositives ne contiennent pas de liste de questions explicite. Les questions de la partie 3 sont tirées des objectifs et du contenu de chaque chapitre, comme une soutenance ou un examen pourrait les poser.

---

## 1. Le module Notes en bref

- **Enseignant** :
  - saisie des notes par évaluation ;
  - import CSV ou Excel ;
  - brouillon, puis publication, puis verrouillage ;
  - historique de chaque modification ;
  - détection d'anomalies avant publication ;
  - traitement des réclamations ;
  - tableau analytique.
- **Étudiant** :
  - relevé avec moyennes pondérées et rattrapage ;
  - absences ABS (non justifiée) et ABJ (justifiée) ;
  - simulateur « note nécessaire à l'examen » ;
  - score de risque d'échec ;
  - plan de révision ;
  - progression et quartile ;
  - réclamations ;
  - relevé officiel en PDF avec QR code de vérification.
- **Administration** :
  - configuration de l'agent ;
  - UE et compensation LMD ;
  - vue jury, délibération et procès-verbal en PDF.
- **Agent de notes** : il détecte les notes sous le seuil et les étudiants à risque. Il notifie en temps réel (SSE) et envoie un récapitulatif par e-mail.

---

## 2. Correspondance cours ↔ module Notes

### Chapitre 1 — PWA : manifest, service worker, installation

| Notion du cours | Dans le projet |
|---|---|
| Web App Manifest | [app/manifest.ts](../app/manifest.ts) : `name`, `short_name`, `start_url: '/'`, `display: 'standalone'`, `theme_color`, `background_color`, `icons` (192, 512, maskable), `description`, `orientation`. Next.js le sert sous `/manifest.webmanifest`. |
| Service Worker | [public/sw.js](../public/sw.js), enregistré par [components/pwa/PwaRegister.tsx](../components/pwa/PwaRegister.tsx). |
| Installable et hors ligne | Une fois installée, l'application s'ouvre hors ligne sur le dernier tableau de bord visité. Les pages de notes déjà consultées restent lisibles hors ligne. |
| HTTPS obligatoire | Vérifié en pratique. Sur un téléphone en `http://192.168.x.x`, le SW et l'installation sont refusés (contexte non sécurisé). En local, `localhost` fonctionne. En production, il faut un hébergement HTTPS (chapitre 7). |
| Responsive | Toutes les vues de notes sont en Tailwind mobile-first (chapitre 3). |

### Chapitre 2 — Architecture, App Shell, App Router, SSR

| Notion du cours | Dans le projet |
|---|---|
| App Shell | Les layouts `app/student/layout.tsx`, `app/teacher/layout.tsx` et `app/admin/layout.tsx` fournissent la barre latérale, l'en-tête et la cloche de notifications. Seule la zone de contenu change. Le SW garde ce shell en cache. |
| SSR | Les pages de notes sont des composants serveur : moyennes, relevé et jury sont calculés côté serveur, et la page arrive complète (pas d'écran vide puis chargement). |
| Routage par fichiers | `/student/grades`, `/teacher/analytics`, `/admin/notes`, `/admin/jury`, `/admin/agent`, `/admin/matieres`. |
| Route dynamique | [app/verify/[token]/page.tsx](../app/verify/[token]/page.tsx) : page publique de vérification d'un relevé (`/verify/:token`). |
| `route.ts` (endpoint d'API) | `app/api/notifications/stream` (SSE), `app/api/releve` (PDF du relevé), `app/api/pv` (PDF du PV), `app/api/cron/digest` (e-mail). |
| Structure modulaire | Les calculs sont dans `lib/` (`grade-utils`, `lmd`, `jury`, `grade-risk`, `grade-anomalies`, `grade-analytics`…). L'interface est dans `components/modules/`, les schémas dans `models/`. Aucun calcul de note n'est fait dans les composants. |

### Chapitre 3 — Stratégies de cache et Tailwind

| Notion du cours | Dans le projet |
|---|---|
| `install` et précache | Précache de `/offline`, du manifest, du logo et des icônes. |
| `activate` et nettoyage | Les anciens caches sont supprimés. Le passage de `uniconnect-v1` à `uniconnect-v2` a purgé un cache défectueux, le défi de mise à jour cité au chapitre 7. |
| `fetch` en Network First | Pour les navigations (pages HTML) : on veut des notes à jour, avec la copie en cache en secours, puis la page `/offline`. |
| `fetch` en Stale-While-Revalidate | Pour CSS, JS, images et polices. |
| Network Only | `/api/` n'est jamais mis en cache : le flux SSE, les PDF et les données sensibles restent réseau seulement. |
| Bug réel corrigé | Une réponse mise en cache avec le drapeau `redirected` ne peut pas servir une navigation. Elle cassait le lancement hors ligne depuis `start_url: '/'`. La fonction `clean()` de `sw.js` retire ce drapeau. |
| Tailwind mobile-first | Tableaux de notes défilables sur mobile, puis grilles `md:` et `lg:` : cartes de risque, statistiques de classe, graphiques. |

### Chapitre 4 — Composants, props, state, hooks

| Notion du cours | Dans le projet |
|---|---|
| Composants serveur et client | Pages serveur (lecture MongoDB). Composants `"use client"` pour l'interactif : `GradeSheet` (saisie), `GradeSimulator`, `GradeImport`, `NotificationBell`, `TeacherAnalytics` (graphiques). |
| Props | Les données calculées côté serveur passent en props aux composants clients (par exemple le relevé passé à `GradeReportView`). |
| `useState` | Cellules de saisie, filtres, onglets, sélection d'évaluation. |
| `useEffect` avec nettoyage | `NotificationBell` ouvre un `EventSource` et le ferme dans le `return` (pas de fuite, comme `clearInterval` dans le cours), avec un repli en polling. |
| `useFormStatus` | [components/ui/SubmitButton.tsx](../components/ui/SubmitButton.tsx) désactive le bouton pendant l'envoi. |
| Au-delà du cours | `useActionState` (`AgentConfigForm`) pour l'état de retour d'une Server Action, et `useTransition` pour les actions sans formulaire. |
| Remonter l'état | Les messages de résultat (publication, import) sont gardés dans le parent pour survivre au rechargement du composant enfant. |

### Chapitre 5 — Server Actions et MongoDB

| Notion du cours | Dans le projet |
|---|---|
| `"use server"` au niveau du module | `app/(modules)/grades/actions.ts`, plus les fichiers d'actions `agent`, `reclamations`, `jury`, `deliberation`, `matieres`, `notifications`. |
| Sécurité des Server Actions | Chaque action revérifie côté serveur la session, le rôle et l'affectation de l'enseignant à la matière (`lib/grade-access.ts`). Le client n'est jamais cru sur parole. |
| Mutations | `saveGradesBulkAction`, `publishLotAction`, `importGradesAction`, `deleteGradeAction`, verrouillage, réclamations, décisions de jury. |
| Couche d'écriture unique | `lib/grade-store.ts` : toute écriture de note passe par là et laisse une trace dans `NoteHistory`. |
| MongoDB et Mongoose | Schémas `Note` (index unique étudiant + matière + évaluation, statut, absence), `Matiere` (évaluations pondérées, UE, verrou), `NoteHistory`, `Reclamation`, `RiskScore`, `UniteEnseignement`, `DecisionJury`, `AgentConfig`, `Notification`. |
| Persistance et partage multi-utilisateurs | Une note publiée par l'enseignant apparaît en direct chez l'étudiant, via les change streams MongoDB et le SSE. |
| Migrations compatibles | `lib/migrations.ts` (`syncIndexes`, valeurs par défaut) : les anciennes notes restent valides. |

### Chapitre 6 — IA et agents

| Notion du cours | Dans le projet |
|---|---|
| « Agent IA capable de déclencher des actions (notifications, automatisations) » | L'**agent de notes** (`lib/grade-agent.ts`, `lib/grade-rules.ts`). À chaque publication, il détecte les notes sous le seuil configuré, recalcule le score de risque et crée des notifications. Le récapitulatif part par e-mail. |
| Recommandation personnalisée | Le **plan de révision** (`lib/grade-analytics.ts`) classe les matières par priorité, d'après la note nécessaire à l'examen ou au rattrapage. Le score de risque donne des conseils ciblés. |
| Détection automatique | Les **anomalies** (`lib/grade-anomalies.ts`) : écart-type, note uniforme, erreur de virgule (par exemple 1,75 au lieu de 17,5), saut brutal. Elles sont signalées avant publication. |
| Assistant conversationnel | `app/student/assistant` (existant dans l'application) via `lib/ai-service.ts`. |

**À dire honnêtement en soutenance** :
- L'agent de notes est un **agent à règles**, déterministe, testable (151 tests Vitest) et explicable. Il n'utilise pas de LLM, ce qui est voulu pour des notes officielles.
- L'assistant appelle l'API Gemini directement par `fetch`, **pas via le Vercel AI SDK** du cours.

**Piste d'amélioration fidèle au chapitre 6** : passer l'assistant sous `ai` et `@ai-sdk/google`, avec `streamText` côté serveur et `useChat` côté interface. On pourrait aussi lui donner un *tool calling* « consulter mes notes », qui appelle `computeSubjectAverage` ou `revisionPlan` pour répondre à partir des vraies données.

### Chapitre 7 — Hébergement et déploiement

| Notion du cours | Dans le projet |
|---|---|
| HTTPS obligatoire | Nécessaire pour le SW et l'installation sur téléphone. En développement sur le réseau local, seul `localhost` est un contexte sécurisé. |
| Cache du SW après mise à jour | Le cache est versionné (`uniconnect-v2`) et nettoyé dans `activate`, avec `skipWaiting` et `clients.claim()`. |
| Variables d'environnement | `.env.example` documente `MONGODB_URI`, `SMTP_*`, `APP_URL`, `CRON_SECRET` et `RELEVE_SECRET`, à reporter dans la plateforme d'hébergement. |
| Tâches planifiées | `app/api/cron/digest`, protégé par `CRON_SECRET`, est compatible avec le Cron de Vercel. |
| Option recommandée | Vercel (HTTPS automatique, build à chaque commit, rollback) avec MongoDB Atlas. La base en mémoire ne sert qu'à la démo locale. |

---

## 3. Questions de révision et réponses appliquées au module Notes

**Q1. Différence entre application native, hybride et PWA ?**
- **Native** : une base de code par plateforme, performante mais chère.
- **Hybride** : une base web dans un conteneur (Cordova, Ionic), performance limitée.
- **PWA** : application web installable, hors ligne grâce au service worker, mise à jour automatique, sans store.

UniConnect est une PWA : les étudiants l'installent depuis le navigateur, sans store.

**Q2. Quels sont les trois piliers d'une PWA ?**
HTTPS, Web App Manifest et Service Worker. Dans le projet : `app/manifest.ts`, `public/sw.js`, et HTTPS obligatoire en production.

**Q3. Rôle du manifest et principaux champs ?**
Il décrit l'application pour l'installation : `name`, `short_name`, `start_url`, `display`, `icons`, `theme_color`, `background_color`, `description`. Ici, `start_url: '/'` et `display: 'standalone'` (plein écran, sans barre du navigateur).

**Q4. Cycle de vie et événements d'un service worker ?**
1. Enregistrement.
2. `install` (précache).
3. `activate` (nettoyage des anciens caches).
4. `fetch` (interception des requêtes).

Les événements `push` et `sync` existent aussi. Dans `sw.js` : précache de `/offline` et des icônes, suppression des caches d'une autre version, puis stratégies selon le type de requête.

**Q5. Citez les stratégies de cache. Laquelle pour quoi, dans le projet ?**
- **Network First** pour les pages : on veut des notes à jour, le cache sert seulement hors ligne.
- **Stale-While-Revalidate** pour CSS, JS et images : affichage immédiat, mise à jour en fond.
- **Network Only** pour `/api/` : temps réel et PDF signés, jamais de copie périmée.
- **Cache First** n'est pas utilisé pour les pages, car une note périmée serait trompeuse.

**Q6. Pourquoi le SW exige-t-il HTTPS ? Quelles autres limites de sécurité ?**
Il intercepte toutes les requêtes : un SW injecté sur une connexion non chiffrée contrôlerait tout le site. Autres limites : portée limitée à son répertoire, aucun accès au DOM.

Constat pratique : sur un téléphone en `http://192.168.1.32`, l'application s'ouvre, mais le SW et l'installation sont désactivés.

**Q7. Qu'est-ce que l'App Shell ? Où est-il dans le projet ?**
C'est la coquille stable (navigation, en-tête, styles) mise en cache, avec une zone de contenu dynamique. Ici, ce sont les `layout.tsx` de chaque espace (barre latérale, cloche de notifications) ; le contenu de notes change à l'intérieur.

**Q8. SPA, MPA, et que fait Next.js ?**
- **MPA** : rechargement complet à chaque page.
- **SPA** : une seule page, premier chargement lourd, SEO difficile.

Next.js combine les deux : SSR pour le premier affichage, puis navigation côté client. Le relevé de notes arrive déjà calculé (SSR) et la navigation entre pages est instantanée.

**Q9. SSR vs CSR ?**
- **SSR** : HTML généré sur le serveur avec les données.
- **CSR** : page vide, puis le JavaScript charge les données.

Les moyennes et décisions LMD sont calculées sur le serveur. Le client ne reçoit que le résultat, ce qui est aussi plus sûr.

**Q10. Comment fonctionne le routage App Router ? Exemple de route dynamique ?**
Chaque `page.tsx` dans `app/` devient une URL, et `[param]` crée un segment dynamique. Exemple : `app/verify/[token]/page.tsx` correspond à `/verify/<jeton signé>`, la page publique qui vérifie l'authenticité d'un relevé scanné par QR code.

**Q11. Composant serveur ou client : comment choisir ?**
Serveur par défaut (lecture de la base, calculs). Client (`"use client"`) seulement pour `useState`, `useEffect`, les événements ou les API du navigateur. Exemples : la page `/student/grades` est serveur ; `GradeSimulator` (curseur interactif) et `NotificationBell` (EventSource) sont clients.

**Q12. Props vs state ?**
- **Props** : données reçues du parent, en lecture seule (le relevé calculé passé à la vue).
- **State** : données propres au composant, modifiables (la valeur saisie dans une cellule de `GradeSheet` avant l'enregistrement).

**Q13. À quoi sert le `return` dans un `useEffect` ?**
C'est la fonction de nettoyage, appelée au démontage ou avant le prochain effet. `NotificationBell` y ferme la connexion SSE, ce qui évite une fuite de connexions.

**Q14. Qu'est-ce qu'une Server Action ? Avantages ?**
Une fonction asynchrone `"use server"` exécutée sur le serveur et appelée depuis un formulaire ou un composant.

- **Sécurité** : les secrets et la base restent côté serveur.
- **Simplicité** : pas de route d'API à écrire.
- **Performance** : moins d'allers-retours.

Toutes les écritures de notes passent par des Server Actions qui revérifient le rôle et l'affectation.

**Q15. Comment afficher un état de chargement pendant une Server Action ?**
Avec `useFormStatus().pending` dans le bouton : c'est `SubmitButton.tsx`. Le projet utilise aussi `useActionState`, qui fournit l'état retourné et un drapeau `pending`.

**Q16. Pourquoi MongoDB ? Exemple de schéma ?**
C'est une base orientée documents, proche du JSON, avec un schéma souple et évolutive. Exemple : le schéma `Matiere` contient un tableau `evaluations` (code, type, libellé, poids) propre à chaque matière, ce qui serait plus lourd en relationnel. Le schéma `Note` a un index unique (étudiant, matière, évaluation) qui interdit les doublons.

**Q17. Quels cas d'usage de l'IA dans une application mobile ? Lequel avez-vous réalisé ?**
Chatbot, recommandation, résumé, agent qui déclenche des actions.

Réalisés :
- l'agent de notes (détection, notification, score de risque) ;
- les recommandations (plan de révision) ;
- l'assistant conversationnel existant.

**Q18. Qu'apporte le Vercel AI SDK ?**
Une API unifiée pour tous les fournisseurs de LLM : pas d'enfermement chez un fournisseur, et des fonctions toutes prêtes (`generateText`, `generateObject` avec Zod, `streamText`, tool calling, `useChat`). Le projet ne l'utilise pas encore (appel Gemini direct) ; la migration est décrite plus haut.

**Q19. Quels défis pour héberger une PWA ? Lesquels avez-vous rencontrés ?**
HTTPS, cache du SW après une mise à jour, validation du manifest, compatibilité entre navigateurs, suivi.

Rencontrés :
- un cache v1 défectueux, corrigé par une nouvelle version de cache et un nettoyage dans `activate` ;
- HTTPS requis pour tester l'installation sur téléphone.

**Q20. Quel hébergement choisir pour ce projet et pourquoi ?**
Vercel et MongoDB Atlas :
- HTTPS automatique (requis par le SW) ;
- support natif de Next.js (Server Actions, routes, cron) ;
- déploiement à chaque commit et rollback ;
- secrets configurés dans l'interface.

Un VPS donnerait plus de contrôle (flux SSE longs, change streams) au prix de la maintenance.

---

## 4. Qualité et rigueur (objectif « optimiser : performance, accessibilité, sécurité »)

- **Sécurité** :
  - contrôle du rôle et de l'affectation dans chaque Server Action ;
  - relevés signés en HMAC-SHA256 et vérifiables par QR code ;
  - route cron protégée par secret ;
  - aucune écriture hors de `grade-store`.
- **Traçabilité** : `NoteHistory` pour chaque modification ; le verrouillage est refusé tant qu'il reste des brouillons ou des réclamations ouvertes.
- **Tests** : 151 tests Vitest sur toute la logique de `lib/` (moyennes, LMD, risque, anomalies, import, signature, analytique).
- **Accessibilité** : chaque graphique Recharts a une vue tableau, avec une palette vérifiée pour les daltoniens. L'interface est en français et sur mobile d'abord.
- **Configuration plutôt que valeurs codées en dur** : seuils, poids et règles LMD sont réglables dans `/admin/agent` et `/admin/matieres`.
