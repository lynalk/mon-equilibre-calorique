# Activer la photo IA en dehors de Claude

Dans Claude, la photo IA marche toute seule. Sur le site (GitHub Pages) et dans l'appli iPhone, elle a besoin d'un petit **relais** : un mini-serveur gratuit chez Cloudflare qui garde ta clé Anthropic en secret et envoie les photos à Claude.

```
Téléphone ── photo ──▶ Relais Cloudflare (clé secrète) ──▶ Claude ──▶ calories ──▶ Téléphone
```

La clé n'est **jamais** dans le code de l'appli ni sur GitHub. Elle reste rangée dans Cloudflare.

Compte environ 10 minutes, une seule fois.

## Version rapide (3 clics)

1. **Crée ta clé** : ouvre [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys), clique sur **Create Key**, nomme-la `mon-equilibre`, copie-la. Si on te demande un moyen de paiement, ajoute-le avec 5 € de crédit, et fixe une limite mensuelle sur [console.anthropic.com/settings/limits](https://console.anthropic.com/settings/limits) (par exemple 10 €).
2. **Mets le relais en ligne** : clique sur ce bouton, connecte-toi à Cloudflare (compte gratuit) et à GitHub si on te le demande, colle ta clé dans la case `ANTHROPIC_API_KEY`, puis clique sur **Déployer**.

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/lynalk/mon-equilibre-calorique/tree/main/relay)

   Cloudflare crée au passage une copie du dossier du relais dans ton GitHub : c'est normal.
3. **Envoie l'adresse** affichée à la fin (`https://mon-equilibre-ia....workers.dev`) à Claude, ou colle-la toi-même dans `js/config.js` (étape 4 plus bas).

Le détail de chaque étape suit, si besoin.

---

## 1. Créer ta clé Anthropic (5 min)

1. Va sur **console.anthropic.com** et crée un compte (ou connecte-toi).
2. Ajoute un moyen de paiement et un peu de crédit (5 € suffisent pour commencer, voir les coûts plus bas).
3. **Fixe une limite de dépense mensuelle** (par exemple 10 €), dans les réglages de facturation et de limites. C'est ta vraie sécurité : même en cas d'abus, tu ne paieras jamais plus que cette somme.
4. Va dans **API Keys**, clique sur **Create Key**, nomme-la `mon-equilibre`, puis copie la clé (elle commence par `sk-ant-`).
   Garde-la pour l'étape 3 et ne la colle nulle part ailleurs (ni dans GitHub, ni dans un message).

## 2. Mettre le relais en ligne chez Cloudflare (10 min)

1. Crée un compte gratuit sur **dash.cloudflare.com**.
2. Dans le menu, ouvre **Workers & Pages**, puis **Créer** (Create).
3. Choisis **Importer un dépôt** (Import a repository) et connecte ton compte GitHub.
4. Sélectionne le dépôt `mon-equilibre-calorique`.
5. Dans les réglages de construction, mets **Répertoire racine** (Root directory) = `relay`. Laisse le reste par défaut.
6. Lance le déploiement. À la fin, Cloudflare affiche une adresse du type
   `https://mon-equilibre-ia.<ton-nom>.workers.dev`. Copie-la.

Si tu ouvres cette adresse dans ton navigateur, tu dois voir `{"ok":true,...}`.

## 3. Donner la clé au relais, en secret (2 min)

1. Dans Cloudflare, ouvre ton Worker `mon-equilibre-ia`, onglet **Paramètres** (Settings), puis **Variables et secrets**.
2. Clique sur **Ajouter** (Add), type **Secret**.
3. Nom : `ANTHROPIC_API_KEY`. Valeur : ta clé `sk-ant-...`.
4. Enregistre et redéploie si Cloudflare le propose.

## 4. Brancher l'appli sur le relais (2 min)

1. Sur GitHub, ouvre le fichier `js/config.js` et clique sur le crayon (modifier).
2. Colle l'adresse du relais entre les guillemets :
   ```js
   RELAY_URL: "https://mon-equilibre-ia.ton-nom.workers.dev"
   ```
3. Clique sur **Commit changes**. Une minute plus tard, le site est à jour.

Sur ton téléphone : **Ajouter au journal → Photo IA → Prendre une photo → Analyser**. C'est tout.

---

## Combien ça coûte ?

Cloudflare est gratuit (jusqu'à 100 000 demandes par jour). Seule l'IA est payante, à la photo. L'appli réduit chaque photo à 1024 pixels avant l'envoi, ce qui baisse le prix sans gêner la reconnaissance.

| Modèle (réglage `MODEL`) | Prix par photo, environ | Une personne qui prend 4 photos par jour, par mois | 100 personnes comme elle, par mois |
|---|---|---|---|
| `claude-haiku-5-5` (réglage par défaut, le moins cher) | 0,05 centime | 6 centimes | 6 € |
| `claude-sonnet-5-5` (plus fin sur les portions) | 1 centime | 1,30 € | 130 € |
| `claude-opus-5-5` (le plus précis) | 2 centimes | 2,60 € | 260 € |

Ce sont des estimations, calculées avec les tarifs Anthropic de décembre 2026 (Haiku : 0,10 $ le million de « tokens » lus et 0,50 $ le million écrits ; une photo représente environ 1 500 tokens lus et 800 écrits). Le prix exact dépend de la photo et de la longueur de la réponse. Tu vois la dépense réelle dans console.anthropic.com.

Pour changer de modèle ou de limite : modifie `wrangler.toml` (à la racine) et `relay/wrangler.toml` sur GitHub.

## Limites par jour

Le relais compte les analyses de chaque appareil et repart de zéro chaque nuit (heure de Paris) :

| Réglage | Valeur | Ce que ça limite |
|---|---|---|
| `DAILY_PHOTOS` | 4 | photos IA (plat ou étiquette) par appareil et par jour |
| `DAILY_TEXTS` | 20 | repas dictés et bilans du coach par appareil et par jour |
| `DAILY_TOTAL` | 500 | toutes les analyses de tous les utilisateurs, par jour |

`DAILY_TOTAL` est ton plafond : avec Haiku, 500 analyses par jour coûtent au pire environ 30 centimes par jour, soit 9 € par mois. Quand tu auras plus d'utilisateurs, monte ce chiffre.

Une personne qui a atteint sa limite voit un message qui l'invite à revenir demain ou à utiliser la recherche et le code-barres, qui sont gratuits.

## Protections contre les abus

- **Limite de dépense** sur console.anthropic.com (étape 1) : le plafond qui protège ton porte-monnaie.
- **Limites par jour** ci-dessus, par appareil, par adresse IP et au total.
- **Seuls ton site et l'appli iPhone** peuvent appeler le relais (`ALLOWED_ORIGINS` dans `relay/wrangler.toml`).
- **6 analyses par minute maximum** par personne (adresse IP).
- **Photos limitées** à environ 1,5 Mo (l'appli les réduit avant l'envoi, ce qui baisse aussi le coût).
- Le relais ne fait **que** quatre choses : analyser un plat, lire une étiquette, comprendre un repas décrit et écrire le bilan du coach. Personne ne peut s'en servir pour discuter librement avec Claude à tes frais.

Si un jour tu veux tout couper : supprime le secret `ANTHROPIC_API_KEY` dans Cloudflare, ou désactive la clé sur console.anthropic.com.

## Si tu as importé tout le dépôt dans Cloudflare

Si ton Worker a été créé avec **Importer un dépôt** et le répertoire racine `/` (au lieu de `relay`), c'est prévu : le fichier `wrangler.toml` à la racine du dépôt déploie le relais sous le nom `mon-equilibre-calorique`. Chaque modification fusionnée sur `main` le redéploie tout seul.

## Les comptes (e-mail et mot de passe)

Le même Worker garde aussi les comptes de l'appli : rien à installer en plus, et c'est gratuit chez Cloudflare.

- Chaque personne a son casier (Durable Object `Account`) : son e-mail, l'empreinte de son mot de passe et la sauvegarde de ses données.
- Le mot de passe n'arrive jamais sur le serveur. Après 5 erreurs, le compte est bloqué 15 minutes.
- « Supprimer mon compte », dans le profil de l'appli, vide le casier tout de suite.
- Pas encore de « mot de passe oublié » : il faudrait un service d'envoi d'e-mails.
- Le code est dans `relay/src/accounts.js` (serveur) et `js/account.js` (appli).
