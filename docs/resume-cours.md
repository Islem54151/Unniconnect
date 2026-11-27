# Résumé du cours — Modern Mobile Applications

Module de 30 h, cours intégré, évalué à 100 % sur le projet. Sept chapitres (fichiers `Chapitre 1.pptx` à `Chapitre-7.pptx` de ce dossier).

**Objectifs du module** : distinguer applications natives, hybrides et PWA ; créer une application mobile moderne avec Next.js ; intégrer un manifest et un service worker (hors ligne + installation) ; optimiser (performance, accessibilité, sécurité) ; manipuler et structurer des données dynamiques ; déployer et présenter un projet complet.

---

## Chapitre 1 — Introduction aux PWA

**Évolution des applications mobiles**

| Période | Type | Points clés |
|---|---|---|
| 2007–2014 | Natives | iOS et Android séparés. Performantes mais coûteuses (2 bases de code). |
| 2010–2016 | Hybrides (Cordova, Ionic) | Une base web pour plusieurs plateformes. Économiques, performance limitée. |
| 2015–… | Cross-platform (React Native, Flutter) | Code partagé, meilleure performance. |
| 2016–… | PWA | Pas de store, installables, hors ligne, rapides. |

**PWA vs natives vs web**

| Critère | PWA | Native | Web |
|---|---|---|---|
| Installation | Oui (un clic) | Via le store | Non |
| Hors ligne | Oui (cache + SW) | Oui | Non |
| Performances | Très bonnes | Excellentes | Moyennes |
| Mises à jour | Automatiques | Manuelles | Instantanées |
| Coût de développement | Faible | Élevé | Faible |
| Portabilité | Élevée | Faible | Élevée |

**Définition** : une PWA est une application développée avec les technologies du web, installable comme une application native (smartphone, tablette, PC), accessible depuis le navigateur et depuis une icône sur l'écran d'accueil.

**Repères historiques** :
- 2016 : Google définit le concept.
- 2017 : Twitter Lite.
- 2018 : PWA dans les stores Edge et Android.
- 2021 : Google Play accepte les PWA via Trusted Web Activity.
- 2025 : adoption massive (banques, e-commerce, médias).

**Les cinq principes de base** :
1. HTTPS obligatoire.
2. Web App Manifest.
3. Service Worker.
4. Responsive design.
5. Performances web (Core Web Vitals).

**Service Worker** : script JavaScript qui tourne en arrière-plan, séparé de la page. Il sert d'intermédiaire entre l'application, le navigateur et le réseau. Il intercepte les requêtes, met en cache les fichiers essentiels et répond depuis le cache quand le réseau est absent.

**Web App Manifest** : fichier JSON de métadonnées. Ses champs : `name`, `short_name`, `theme_color`, `background_color`, `icons` (src, sizes, type), `display` (standalone, fullscreen, minimal-ui…), `start_url`, `description`.

**Travaux pratiques** : `create-next-app`, puis un `manifest.json` dans `public/`, puis le test de l'application.

---

## Chapitre 2 — Architecture et App Shell

**MPA vs SPA**

| Critère | MPA | SPA |
|---|---|---|
| Chargement initial | Rapide | Parfois lourd |
| Navigation | Lente (rechargement complet) | Instantanée |
| SEO | Excellent | Complexe |
| Expérience mobile | Faible | Bonne |
| Hors ligne | Non | Non (par défaut) |

Il faut donc un modèle hybride.

**App Shell** : on charge en priorité la structure de base (HTML minimal, CSS de base, JS de démarrage, navigation, header, footer). Cette coquille est mise en cache par le service worker. Seule la zone de contenu dynamique change.

- **Bénéfices** : vitesse, éléments statiques disponibles hors ligne, sensation d'application native, réutilisation.
- **Cycle de vie** :
  1. Au premier lancement, le shell est téléchargé et mis en cache.
  2. Ensuite, il est servi depuis le cache.
  3. Le contenu vient de l'API, ou du cache si on est hors ligne.

**React** (Facebook, 2013) : UI déclarative, composants réutilisables, DOM virtuel.

Ses limites, que Next.js comble :
- routing absent nativement ;
- pas de SSR ;
- optimisations à faire soi-même ;
- pas de backend intégré.

**Next.js vs Angular** : Next.js est plus simple si l'on connaît React. Il offre SSR et SSG, une grande flexibilité, un écosystème Vercel et React, et un support PWA facile. Angular est plus structuré et plus lourd, adapté aux grosses applications d'entreprise.

**SSR** : la page est pré-rendue sur le serveur avec ses données. L'utilisateur voit tout de suite une page complète. En CSR, il voit d'abord une page vide, puis les données arrivent.

**Structure Next.js (App Router)**

- **Dossiers** :
  - `app/` : routes ;
  - `public/` : fichiers statiques, icônes, manifest ;
  - `pages/` : ancien système ;
  - `src/` : optionnel.
- **Fichiers spéciaux** :
  - `page.tsx` : page ;
  - `layout.tsx` : structure commune ;
  - `loading.tsx` : squelette de chargement ;
  - `error.tsx` : erreurs ;
  - `route.ts` : endpoint d'API.
- **Routage par le système de fichiers** : `app/about/page.tsx` donne `/about`.
- **Routes dynamiques** : `[id]` donne `/users/:id`.

---

## Chapitre 3 — Service Workers, cache et Tailwind CSS

**Pourquoi le hors ligne et le mobile-first** : la majorité des accès se font sur smartphone, avec une connexion lente, instable ou chère.

**Les trois piliers** : HTTPS (sécurité), Manifest (installabilité), Service Worker (moteur hors ligne).

**Cycle de vie du SW** :
1. Enregistrement.
2. `install` : précache des ressources essentielles.
3. `activate` : nettoyage des anciens caches, prise de contrôle.
4. `fetch` : interception des requêtes.
5. Mise à jour quand le fichier change.

Événements avancés : `push` (notifications) et `sync` (synchronisation différée).

**Sécurité du SW** :
- HTTPS obligatoire, sauf `localhost` en développement ;
- portée limitée au répertoire d'enregistrement ;
- aucun accès au DOM.

**Stratégies de cache**

| Stratégie | Principe | Usage typique |
|---|---|---|
| Cache First | Le cache d'abord, le réseau en dernier recours | Ressources statiques |
| Network First | Le réseau d'abord, le cache en secours | Pages et données fraîches |
| Stale-While-Revalidate | Sert le cache, puis met à jour en arrière-plan | CSS, JS, images |
| Network Only / Cache Only | Strict | API sensibles / précache |

**Manifest et SW ensemble** : le manifest rend l'application installable, le service worker la rend robuste hors ligne.

**Tailwind CSS** : framework *utility-first*. Ce sont des classes utilitaires (`bg-blue-500 text-white p-2 rounded`), pas des composants tout faits comme dans Bootstrap.

- **Mobile-first** : une classe sans préfixe vaut pour le mobile ; `sm:`, `md:`, `lg:` la surchargent sur les écrans plus grands (exemple : `text-sm md:text-lg`).
- **Mise en page** : typographie (`text-xl`, `font-bold`), couleurs (`text-gray-600`), Flexbox et Grid (`flex`, `grid-cols-2`).
- **Avantage** : les styles sont dans les composants, sans dispersion de feuilles CSS.

---

## Chapitre 4 — Fondamentaux de React et Hooks dans Next.js

**Composant** : fonction TypeScript qui retourne du TSX.

- **Composant serveur** : le défaut. Il s'exécute sur le serveur.
- **Composant client** : directive `"use client"`. Il est nécessaire pour `useState`, `useEffect`, les événements (clic, saisie) et l'accès au DOM ou aux API du navigateur.

**Props** : données transmises du parent à l'enfant. On les écrit souvent en version déstructurée.

**State** : valeur dynamique propre au composant, modifiable de l'intérieur.

- **Client state** : formulaire, menu ouvert ou fermé.
- **Server state** : données stockées côté serveur et récupérées par API.

**Hooks**

- `useState` et `useEffect` :
  - un tableau de dépendances vide `[]` fait exécuter l'effet une seule fois ;
  - le `return () => clearInterval(...)` nettoie l'effet et évite les fuites mémoire.
- `useRouter` : `push`, `replace`, `back`, `prefetch`, paramètres d'URL.
- `useSession` (next-auth) : `data`, `status` (loading, authenticated, unauthenticated), `signIn`, `signOut`.
- **Contexte** : un `UserProvider` et un hook `useUser()` partagent l'état utilisateur sans passer de props à chaque niveau.
- **Hook personnalisé** : `useLocalStorage(key, initialValue)`.

---

## Chapitre 5 — Persistance : Server Actions et MongoDB

**Pourquoi persister** : sauvegarde durable, partage entre utilisateurs, continuité de l'expérience.

**Approches full stack**

| Approche | Principe | Exemples |
|---|---|---|
| REST | Client, puis API, puis base de données | NestJS, Django |
| GraphQL | Requête unique et flexible | Apollo, Hasura |
| Server Actions | Logique intégrée côté serveur | Next.js 15 et plus |

**Server Action** : fonction asynchrone exécutée côté serveur, pour les formulaires et les mutations.

- **Avantages** : sécurité (aucune clé exposée), simplicité (pas de route d'API séparée), performance (moins d'allers-retours).
- **Déclaration** : `"use server"` inline dans une fonction, ou en tête de module.
- **Formulaires** : `<form action={action}>` envoie directement les `FormData`, sans `useState` pour les champs.
- **État de chargement** : `useFormStatus` donne `pending`, pour désactiver le bouton pendant l'envoi.

**MongoDB** : base NoSQL orientée documents (JSON), évolutive (Atlas), naturelle en JavaScript. On l'utilise avec Mongoose : connexion, schéma (`new Schema({...})`), modèle, CRUD.

---

## Chapitre 6 — Intégration de l'IA dans les PWA

**Enjeu** : l'IA transforme l'expérience utilisateur, automatise et personnalise. Le marché mondial de l'IA pesait 122 milliards de dollars en 2024 et en vise 467 milliards en 2030. Les applications mobiles « IA » ont été téléchargées environ 17 milliards de fois en 2024.

**Cas d'usage** :
- chatbot ou assistant conversationnel ;
- recommandation personnalisée ;
- extraction ou résumé de contenu ;
- **agent IA qui déclenche des actions (notifications, automatisations)**.

**Avant l'AI SDK** : des packages hétérogènes par fournisseur, une évolutivité limitée, une maintenance coûteuse.

**Vercel AI SDK** : une API unifiée pour OpenAI, Anthropic, Google, Groq, Azure, Bedrock… On code une fois, on change de modèle sans tout réécrire, ce qui évite l'enfermement chez un fournisseur.

- **AI SDK Core** :
  - `generateText` ;
  - `generateObject` (JSON validé par un schéma Zod) ;
  - `streamText` et `streamObject` ;
  - *tool calling* (appel d'outils ou de fonctions métier) ;
  - agents.
- **AI SDK UI** : `useChat`, `useCompletion`, `useObject`, streaming dans l'interface.
- **Intégration** : une clé API du fournisseur dans `.env`.

---

## Chapitre 7 — Hébergement et déploiement

**Pourquoi héberger** : c'est l'étape finale. Elle permet :
- la distribution publique ou privée ;
- l'accès multi-plateforme ;
- les mises à jour continues sans repasser par un store.

**Enjeux** : HTTPS obligatoire pour le service worker, performance (CDN), mises à jour continues, accès par simple lien, analyse et montée en charge.

**Défis** :
- HTTPS strict ;
- **gestion du cache du service worker après une mise à jour** ;
- validation du manifest ;
- compatibilité entre navigateurs (Safari, Chrome, Edge) ;
- suivi après déploiement.

**Options d'hébergement**

| Type | Exemples | Avantages | Inconvénients |
|---|---|---|---|
| Cloud serverless | Vercel, Netlify, Render | Simple, rapide, SSL intégré | Configuration limitée |
| Serveur dédié ou VPS | OVH, DigitalOcean | Contrôle total | Maintenance complexe |
| Stores | Google Play, Microsoft Store | Visibilité, intégration native | Validation longue, dépendance au store |

**Vercel** : HTTPS automatique, build à chaque commit, rollback instantané, CDN mondial, support natif de Next.js, Edge Functions et AI SDK.

**Stores** : une PWA peut aussi y être distribuée, pour la visibilité, une installation simplifiée et les notifications natives.
