# Mon équilibre calorique

Compteur de calories précis et personnalisé, en français, pensé pour le téléphone. Appli web sans installation ni serveur : les données restent dans le navigateur de l'appareil.

## Fonctions

- **Premier lancement** : tout est à zéro (journal, pas, eau, progrès) tant que le profil n'est pas rempli et enregistré avec le bouton « Enregistrer mon profil ».

- **Profil et besoins** : métabolisme de base par Mifflin-St Jeor, ou Katch-McArdle si la masse grasse est connue, multiplié par le coefficient d'activité puis ajusté selon l'objectif (de −500 à +500 kcal). Plancher de 1 200 kcal (femme) / 1 500 kcal (homme). Macros : protéines 1,6 à 1,8 g/kg, lipides 30 % des calories, glucides pour le reste.
- **Journal** : 4 repas, total du jour comparé à l'objectif, navigation entre les jours, reprise d'un repas de la veille en un geste.
- **Ajout d'aliments**, quatre façons :
  - **Chercher** : 387 aliments de base (fruits, légumes, féculents, crêpes et galettes, viandes, poissons, laitages, boulangerie et pâtisserie, plats, desserts, boissons) avec portions, les récents, « Mes aliments », et les produits du commerce via Open Food Facts (version web et appli installée). La recherche trouve chaque mot tapé, dans le désordre (« galette bretonne », « crêpe sucre »).
  - **Code-barres** : photo du code-barres (appareil photo ou galerie) ou saisie des chiffres. Le produit est cherché dans tes aliments enregistrés, puis dans [Open Food Facts](https://world.openfoodfacts.org). S'il est introuvable, l'IA lit la photo de l'étiquette nutritionnelle. Chaque fiche est vérifiable avant d'être enregistrée.
  - **Photo IA** : photo de l'assiette, l'IA liste les aliments avec quantités et calories. Tout est modifiable (nom, grammes, kcal) avant l'ajout.
  - **Libre** : nom et calories, macros facultatives.
- **Pas et eau** : pas du jour (saisie ou +1 000), calories de la marche estimées, objectif de pas ; verres d'eau avec un objectif de 35 ml par kg.
- **Bilan du jour** : métabolisme de base, dépense estimée et déficit ou surplus en direct ; déficit ou surplus visé selon l'objectif, avec la perte ou la prise de poids attendue par semaine (7 700 kcal ≈ 1 kg).
- **Quantités** : en grammes ou en portions (1 pomme, 1 tranche, 2 croissants…).
- **Progrès** : pesées avec courbe et évolution sur 7 jours, calories des 7 derniers jours par rapport à l'objectif. La dernière pesée met à jour le poids du profil.

## Nouveautés de décembre 2026

- **Dicter** : décrire un repas avec des mots (tapés ou dictés), l'IA calcule les calories, à vérifier avant d'ajouter.
- **Favoris** : aliments favoris (étoile) et repas entiers à remettre dans le journal en un geste.
- **Activités** : séances de sport (Pilates Reformer, EMS, course…) avec la dépense estimée.
- **Recettes** (`js/recipes.js`) : 26 recettes, calories par portion calculées depuis la base d'aliments, filtre « ce qu'il me reste ».
- **Coach** : conseil du jour calculé sur l'appareil, série de jours notés, bilan de la semaine par l'IA.
- **Habitudes** : statistiques sur 7 ou 30 jours (macros, repas, aliments fréquents, régularité).
- `js/plus.js` porte ces écrans ; le relais accepte deux demandes de plus (`text`, `coach`).

## Où l'utiliser

| | Dans Claude (page publiée) | Ouvert ailleurs (fichier, hébergement web) |
|---|---|---|
| Journal, profil, progrès | oui | oui |
| Lecture du code-barres | oui | oui |
| Base Open Food Facts (code-barres et recherche par nom) | non, le réseau de la page est bloqué : l'étiquette prend le relais | oui |
| Analyse photo par IA | oui, sur le compte Claude de la personne, sans clé d'API | oui, une fois le relais IA en ligne (voir [RELAIS-IA.md](RELAIS-IA.md)) |

Dans Claude, l'analyse IA passe par la capacité `sample` (`js/ai.js`), la page étant publiée avec `capabilities: {sample: {images: true}}`. Ailleurs, elle passe par le relais `relay/` (Cloudflare Worker) dont l'adresse se règle dans `js/config.js`. La clé Anthropic reste un secret Cloudflare et n'est jamais dans le dépôt.

Pour publier en site web et l'installer sur le téléphone, voir [PUBLIER.md](PUBLIER.md).

## Appli iPhone et Android (App Store, Play Store)

Le même code est emballé avec [Capacitor](https://capacitorjs.com) : projet Xcode dans `ios/`, projet Android Studio dans `android/`. Dans l'appli installée :

- tout marche hors ligne, sauf Open Food Facts (polices, lecteur de code-barres et base d'aliments sont dans l'appli) ;
- les pas peuvent être lus dans **Apple Santé** (iPhone, Apple Watch) ou **Health Connect** (Android), via `@capgo/capacitor-health` (`js/native.js`), en lecture seule ;
- l'onglet Photo IA n'apparaît que si le relais IA est en ligne (`RELAY_URL` dans `js/config.js`) ; sinon il est masqué. Le relais accepte déjà les origines `capacitor://localhost` (iOS) et `https://localhost` (Android).

Sur le Mac, après chaque changement du code web :

```bash
npm install      # la première fois, et après une mise à jour du dépôt
npm run ios      # copie le code web dans le projet iOS (npm run android pour Android)
open ios/App/App.xcodeproj
```

Icône et écran de démarrage : sources dans `assets/`, régénérés avec `npx capacitor-assets generate`. Identifiant iOS : `fr.lereformerbylk.monequilibre.app` (équipe Apple BGPY794K7F ; l'ancien identifiant sans `.app` est resté lié à l'équipe gratuite). Android garde `fr.lereformerbylk.monequilibre`. Page de confidentialité : `confidentialite.html` (aussi en ligne sur GitHub Pages, adresse demandée par Apple et Google).

## Structure

- `index.html` : écrans et formulaires
- `css/app.css` : thème clair/sombre
- `js/foods.js` : base d'aliments intégrée (387 aliments)
- `js/score.js` : étiquette repère de chaque aliment (« Protéiné », « Équilibré », « Très gras », « Trop sucré »…), calculée depuis les calories, les macros, le nom et la famille. Repère maison indicatif : l'appli ne connaît pas le détail des sucres
- `img/` : logo Le Reformer by LK et icônes
- `manifest.webmanifest` : installation sur l'écran d'accueil
- `js/barcode.js` : décodage (BarcodeDetector, sinon ZXing) et recherche Open Food Facts
- `js/config.js` : adresse du relais IA
- `js/ai.js` : analyse photo du plat et lecture d'étiquette (Claude ou relais)
- `relay/` : relais IA (Cloudflare Worker) qui garde la clé Anthropic secrète
- `js/app.js` : état, calculs et rendu
- `js/native.js` : réglages de l'appli installée (pas depuis la santé du téléphone)
- `js/vendor/` : ZXing et Capacitor, copiés pour marcher hors ligne
- `fonts/`, `css/fonts.css` : polices Jost et Cormorant Garamond hébergées avec l'appli
- `confidentialite.html` : politique de confidentialité
- `ios/`, `android/`, `capacitor.config.json`, `scripts/build.mjs` : emballage natif

Les données sont en `localStorage` (clé `mon-equilibre.v1`).

## Limites connues

- Valeurs de la base intégrée indicatives (ordre de grandeur Ciqual), à remplacer par la base Ciqual officielle.
- Estimations photo approximatives : elles se corrigent avant l'ajout.
- Pas de synchronisation entre appareils.
