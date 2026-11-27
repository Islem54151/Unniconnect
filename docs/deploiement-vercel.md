# Déployer UniConnect sur Vercel + MongoDB Atlas

Ce guide met UniConnect en ligne en HTTPS. Le HTTPS est nécessaire pour installer la PWA et l'utiliser hors ligne sur téléphone (chapitre 7 du cours).

## 1. Base de données : MongoDB Atlas (gratuit)

1. Créez un compte sur https://www.mongodb.com/cloud/atlas et un cluster **M0 (Free)**.
2. **Database Access** : créez un utilisateur avec un mot de passe.
3. **Network Access** : ajoutez `0.0.0.0/0`, car Vercel n'a pas d'adresse IP fixe.
4. Récupérez l'URL de connexion dans **Connect > Drivers**, en ajoutant le nom de base `uniconnect` :
   `mongodb+srv://<utilisateur>:<mot-de-passe>@<cluster>.mongodb.net/uniconnect?retryWrites=true&w=majority`

Atlas est un *replica set* : les notifications en temps réel (change streams) y fonctionnent.

## 2. Application : Vercel

1. Poussez la branche sur GitHub, puis sur https://vercel.com choisissez **Add New > Project** et importez le dépôt.
   - Pour déployer cette branche en production, fusionnez-la dans `master`, ou choisissez-la comme *Production Branch* dans **Settings > Git**.
   - Toute autre branche poussée obtient automatiquement une URL de prévisualisation.
2. Le framework est détecté (Next.js). Ne changez rien à la commande de build.
3. **Settings > Environment Variables** :

| Variable | Valeur | Obligatoire |
|---|---|---|
| `MONGODB_URI` | URL Atlas ci-dessus | oui |
| `JWT_SECRET` | chaîne aléatoire longue (voir ci-dessous) | oui |
| `RELEVE_SECRET` | chaîne aléatoire longue | pour le relevé PDF et le QR code |
| `APP_URL` | `https://<votre-projet>.vercel.app` | pour les liens des e-mails et du QR code |
| `CRON_SECRET` | chaîne aléatoire | pour le récapitulatif quotidien |
| `GEMINI_API_KEY` | clé Google AI Studio | pour l'assistant IA |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | serveur d'envoi | pour les e-mails (facultatif) |

Pour générer une valeur aléatoire :
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

4. **Deploy**.

## 3. Premier lancement

- La base est vide au départ. La **première tentative de connexion** charge automatiquement les données de démo (comptes de la documentation, par exemple `admin@uniconnect.tn` / `admin123`). Cette première connexion peut prendre une dizaine de secondes.
- Pour repartir de zéro : espace admin, bouton **Réinitialiser les données de démo**.
- Sur téléphone, ouvrez l'URL `https://…vercel.app`, connectez-vous, puis **Ajouter à l'écran d'accueil**.

## 4. Ce qui change par rapport au local

- **Récapitulatif e-mail** : `vercel.json` déclare un cron quotidien (7 h UTC) sur `/api/cron/digest`. Vercel envoie lui-même l'en-tête `Authorization: Bearer <CRON_SECRET>`. Sur l'offre gratuite, le cron tourne au plus une fois par jour.
- **Notifications en direct (SSE)** : les fonctions Vercel ont une durée limitée et coupent les connexions longues. La cloche se reconnecte, ou bascule sur une interrogation périodique : les notifications arrivent quand même.
- **Base de données** : en production, si `MONGODB_URI` est défini mais injoignable, l'application renvoie une erreur au lieu de basculer sur une base temporaire en mémoire. Vérifiez alors l'URL et l'accès réseau dans Atlas.
- **Mise à jour du service worker** : à chaque modification de `public/sw.js`, changez `CACHE_NAME`. L'ancien cache est supprimé à l'activation.
