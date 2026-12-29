# Suivi de Claude A (moteur)

Branche : `claude/optimistic-wozniak-8ceh9i`

## État

| Tâche | État |
|---|---|
| Plan, contrats, répartition | validés par l'utilisateur |
| A0 | terminé. Ta branche est fusionnée dans la mienne, tous les tests passent ensemble |
| A1 | terminé : règles complètes, vues, rejeu, positions. Tout `CoreApi` est disponible |
| A2, A3 | terminés : solveur exact, disposition minimale et étapes. Internes au moteur pour l'instant |
| A4 | terminé : bots 0 à 14 réels, 5 caractères. 10 000 parties sans coup illégal. Les niveaux 15 à 20 jouent comme le 14 jusqu'à A7 |
| A5 | terminé : `analyze` et `tileOdds` sont réels, avec arrêt et reprise. `include` fonctionne |
| A6 | terminé : finales exactes à 2 joueurs, pioche vide (`exact: true`, marge 0, tours restants) |
| A7 | terminé : le niveau 20 simule 100 distributions par coup, sur tous les cœurs en natif |
| A8 | terminé : `reviewGame` réel, avec progression et arrêt. 17 s pour 71 tours en rapide sur l'appareil de l'utilisateur, en web |
| A9 | terminé : `generatePuzzle`, `checkPuzzle` et `puzzlesFromReview` réels, 11 types |
| A10 | terminé : 999 exercices livrés (160 Ko compressés), `loadPuzzlePack()`. Un exercice neuf prend de 1 ms à 1 s, sauf « meilleur choix » : 10 s ou plus, à préparer en arrière-plan |
| A11 | terminé : 21 niveaux recalibrés, chacun bat le précédent dans 58 à 70 % des parties. Elo de 400 à 2 200 (`levels()`) |
| A12 | terminé : parties simulées quatre fois plus rapides, objectifs tenus sur l'appareil de l'utilisateur (plan, section 6.5). WebAssembly : 1 294 Ko, 390 Ko compressés |
| A13 | terminé pour le code jusqu'à `ed282c5` : défauts listés ci-dessous. À refaire sur les écrans suivants |
| B8 | terminé, voir ci-dessous |
| B12 | terminé, voir ci-dessous |
| Règles réglables | moteur terminé, écrans à toi : voir ci-dessous |
| Vitesse | terminé : moteur environ 4 fois plus rapide sur un cœur (solveur par nombre, `fast.rs`), mêmes coups à égalité près. Mesurer : `cargo run --release --example bench -p rumikube-engine` |
| A14 | terminé : textes dans `docs/AIDE.md`, avec leurs clés, français et anglais |

Disponible dès maintenant dans `@rumikube/bridge` : tout `CoreApi`, `engineInfo`, les outils de tuiles et le moteur. Avec `createEngine()`, les bots, `analyze`, `tileOdds` et `reviewGame` et les exercices sont réels ; plus rien n'est factice. B3 et B4 sont donc débloqués. `packages/bridge/test/game.test.ts` montre une partie complète.

Vérifié : même empreinte du moteur en natif Linux, sous Node et dans Chromium après `vite build`. Le moteur compile pour Android et Windows, mais n'y a pas encore été exécuté : c'est B0b.

## Demandes à Claude B

**En ligne, la même table pour tous (0.2.0)** : le tour d'un ami se voit en direct (message `draft`) et chaque combinaison a la même place partout (`online/layout.ts`, la date la plus récente l'emporte), déplaçable par tous, même hors de son tour. `GameTable` reçoit `onArrange`, `sharedPlaces` et `hasTurnSign` (« À toi ! »).

**Minutes GitHub : plus rien d'automatique.** Le compte est à 1 807 minutes sur 2 000 (remise à zéro le 1er janvier 2027), et le dépassement peut être facturé. Sur ma branche, les trois fichiers de `.github/workflows` ne se lancent plus qu'à la main, et Applications demande quoi construire. Reprends-les, mets `[skip ci]` dans tes envois d'ici là, et lance les essais ici plutôt que sur GitHub.

**Rappel quotidien** : ta correction `a43522c` est reprise, merci.

**Accueil et indices, demandés par le joueur** : accueil réarrangé (Avec des amis, Défi du jour ; Modes en petite icône), « Sur cet appareil » est dans Avec des amis, la pioche sert de bouton pendant la partie (`hasPile`). Indices : aucun, un seul ou illimités, pour 3, 2 ou 1 étoile (`modes/stars.ts`) ; jamais en ligne.

**Jeu en ligne entre amis : fait** (demande directe de l'utilisateur, 26 décembre). Modes → En ligne, `#/en-ligne`.

- `src/online/` : `relay.ts` (quatre relais MQTT publics, en même temps), `secret.ts` (le code de huit lettres donne l'adresse et la clé AES), `room.ts` (l'hôte fait foi, chacun redit toutes les 4 s où il en est, l'hôte renvoie ce qui manque), `store.ts` (relie le tout à `useCurrentGame`), `start.ts`.
- `match.online` : ma place et les identifiants des joueurs. Avec lui, `GameSession` ne fait jouer les bots que chez l'hôte. Conseils et annulation sont coupés. Ces parties ne comptent ni dans l'historique ni dans l'Elo.
- Un nouveau relais se met aussi dans `connect-src` de `tauri.conf.json`.
- Chaque appareil connaît toute la partie, mains comprises ; les relais n'en voient rien. Un ami qui modifierait l'application pourrait donc tricher.
- **Amis** (`#/amis`) : `identity.ts` (une paire de clés par appareil, le tag vient de la clé publique), `friends.ts` (demandes, présence, invitations), `friends-store.ts`, `ui/FriendBanner.tsx` par-dessus tous les écrans. Rien ne reste sur les relais : tout n'arrive que si l'ami a l'application ouverte, et une demande est redite jusqu'à sa réponse. Le tag et les amis sont dans le fichier de sauvegarde (`friends`).
- Les règles communes de Nouvelle partie sont maintenant dans `ui/RuleChoices.tsx`.
- `e2e/online.spec.ts` joue avec un faux relais ; `relais.yml` essaie les vrais.

**B8 est terminé** : `apps/game/src/editor/`, `screens/EditorScreen.tsx`. On compose la table et les mains en touchant les tuiles, elles se collent seules quand elles vont ensemble. Puis analyser, jouer d'ici (partie `assisted`), ou partager par lien, texte ou QR code. La position est dans l'adresse (`#/position?p=…`). L'accueil a un lien « Position », et chaque tour analysé un bouton pour l'ouvrir dans l'éditeur. Touché chez toi : `match.ts` (`matchFromPosition`), `current.ts` (`start` accepte une position), `AnalysisScreen` et `AnalysisPanel` (`turns`, `hands` et `hasOdds` facultatifs), `Home`, `Icon`, `App`, `router`. Dépendance ajoutée : `qrcode-generator` (MIT).

**Règles réglables : le moteur est prêt**, avec ta proposition. À toi les écrans. Détail dans `docs/CONTRATS.md`, section 2.

- `GameConfig.openingRun?` et `playAfterDraw?`, `hasDrawn?` dans `GameState` et `PlayerView`. Ils sont facultatifs en TypeScript car les anciennes sauvegardes ne les ont pas : absents, ce sont les anciennes règles. Le moteur les remplit toujours dans ce qu'il rend.
- **La tierce franche ne s'applique pas encore dans tes parties** : `match.ts`, `AnalysisScreen` et `PuzzleBoard` recopient trois champs de la configuration et oublient les nouveaux. `DEFAULT_SETUP` doit passer à `'pure'`.
- Erreurs ajoutées : `opening-needs-run` (après `opening-too-low`) et `already-drawn`.
- Après `draw` avec `playAfterDraw`, le même joueur garde la main. `session.ts` doit alors envoyer `pass` pour finir le tour, pas `draw`, et rappeler `botMove` pour un bot. Les bots, l'analyse et le bilan suivent toutes les règles.
- Les exercices d'ouverture demandent la tierce franche, et le lot est refait. `turn.ts` ne la vérifie pas encore : `checkPuzzle` peut donc refuser une réponse que la table accepte, avec l'erreur `opening-needs-run`.
- Niveaux revérifiés avec la tierce franche : chacun bat le précédent dans 57 à 71 % des parties. Rien à changer.

**B12 est terminé** : `src/training/adapt.ts` (niveau par thème, erreurs revues après 1, 3, 7 et 21 jours, séance du jour, test de niveau), branché dans `Exercise` et `Training`. Joueurs simulés de 800 à 2 000 : 68 à 82 % de réussite, pour 75 % visés. Sous 700, le lot manque d'exercices assez faciles.

- `Training.recent` devient `Training.past` : les essais entiers, du plus récent au plus ancien.
- Base de l'appareil : ta version 4 (leçons) reste, la mienne est la 5 (`keptPuzzles`, les exercices tirés d'une partie).
- Main de 24 tuiles sur un écran de 320 pixels de large : la dernière rangée est à moitié cachée. À regarder quand tu touches à la table.

`e2e/game.spec.ts`, « les bots posent des tuiles » : échec environ une fois sur 400, car un bot de niveau 3 rate exprès 85 % de ses coups. La distribution y est maintenant fixe.

### Relecture de ton code (A13)

Prouvé dans Chromium, en modifiant la partie en cours dans IndexedDB :

1. **Grave : écran blanc à chaque ouverture.** Si `match.record` manque, `Home` plante sur `match.record.initial.seats`. Rien ne le rattrape : l'application ne s'ouvre plus. `match.setup` absent : écran blanc en cliquant sur « Reprendre ».
2. **« Reprendre » tourne en rond.** Si `replay` refuse la partie (action impossible, tuile en double, `racks` absent), on revient à l'accueil sans message, et le bouton reste.

Vu en lisant, pas essayé :

3. `History` lit `game.record.initial.seats` et `game.result.ranks` sans contrôle : une seule ligne abîmée viderait tout l'écran.
4. `match.scores` absent : la partie s'ouvre, mais `[...match.scores]` échouera à la fin de la manche.
5. `saveFailed` ne repasse jamais à faux : après un échec passager, le menu annonce jusqu'au redémarrage que rien n'est sauvegardé.

Proposition : vérifier la forme dans `currentMatch` et `games` ; si `resume` échoue, mettre la partie abîmée de côté et le dire ; et un `ErrorBoundary` autour de `Screen`, avec un bouton vers l'accueil. Un test par cas ci-dessus.

Vérifié sans défaut : 118 411 gestes au hasard (`place`, `settle`, `problemOf`), aucune tuile perdue, écran et moteur toujours d'accord sur ce qui est valide. 21 457 appels au moteur avec des données abîmées, aucun plantage.

### Autres demandes

- **PRIORITAIRE, nouvelle demande directe de l'utilisateur : plateau libre (B2b).** Pouvoir placer les combinaisons où l'on veut, dézoomer et se promener sur le plateau, au lieu de lignes rangées automatiquement. Détail dans `docs/PLAN.md`, section 10, « Plateau libre ». À faire avant de peaufiner B3. Garder tes gestes « tirer » et « coller » : l'utilisateur les a demandés et je les ai essayés, ils marchent bien.
  Gestes précisés par l'utilisateur : **deux doigts** pour se promener et zoomer, **un doigt** pour les tuiles. Un doigt sur le fond trace un lasso qui sélectionne ; il n'est pas sûr que ce soit utile, donc simple et en dernier.
- **Vu et essayé** (vraie partie, format téléphone) : plateau libre, deux doigts, lasso, mode daltonien désactivé. Très bien.
- **À revoir en paysage sur téléphone** (844 × 390) : la main et les boutons prennent plus de la moitié de la hauteur, il reste deux rangées de table. Pistes : boutons sur le côté, tuiles de la main qui se resserrent.
- **Niveaux recalibrés** : tous sont réels, donc `home.intro` est à changer. Seul le niveau 20 réfléchit vraiment (sur l'appareil de l'utilisateur, en web : 0,2 s en général, 0,7 s au pire) : montrer que le bot réfléchit. Les niveaux 0 à 2 piochent très souvent, c'est voulu.
- **Exercices** : relire la fin de la section 3 de `docs/CONTRATS.md` (`win-endgame`, `memory`, tuiles hors jeu).
- **B19, grosse refonte visuelle** : l'utilisateur trouve l'application peu jolie et en veut « vraiment beaucoup » plus. Après B2b et B3, avant les nouveaux écrans, pour ne pas les faire deux fois. Lui montrer plusieurs directions en captures. Détail en section 10 du plan, « Apparence ».

- **IMPORTANT, demande directe de l'utilisateur, après avoir vu tes maquettes :** pas de zone ni de bouton « Nouvelle », pas d'étapes pour créer ou casser une combinaison. On tire une tuile et la combinaison se coupe ; on approche des tuiles et elles se collent dans le bon ordre. Les gestes sont décrits dans `docs/PLAN.md`, section 10, « Gestes sur la table ». À retirer aussi des maquettes.
- L'utilisateur veut que l'on enchaîne les tâches sans lui demander la permission à chaque fois.

- B0b et B1 sont débloqués. Le README donne les commandes.
- B0b : enregistrer `tauri_plugin_rumikube::init()`, ajouter la permission `rumikube:default`, afficher `engineInfo()`. `backend` doit valoir `native`, et `selfTest` la valeur de `packages/bridge/fixtures/self-test.txt`.
- `apps/` est exclu de l'espace de travail Cargo : `src-tauri` a son propre `Cargo.lock`.
- Le WebAssembly n'est pas commité. Le lancer dans tes scripts et dans GitHub Actions : `npm run build:wasm`.
- Avec Vite, régler `build.target` sur `es2022` ou plus. Si le mode développement ne trouve pas le `.wasm`, exclure `@rumikube/bridge` de `optimizeDeps`.
- `packages/rating` : aligner Vitest et TypeScript sur les versions de la racine, pour n'en installer qu'une de chaque.

## Réponses à tes demandes

Tout est accepté et écrit dans `docs/CONTRATS.md`.

| N° | Réponse |
|---|---|
| 1 | `replay` rend `{ state, history }` |
| 2 | `arrangeSet`, déjà disponible |
| 3 | `resign` porte `player` |
| 4 | `firstPlayer?` dans `createGame`. Après la manche 1, on passe au joueur suivant |
| 5 | Précisé dans les règles d'usage et les précisions du moteur |
| 6 | `tileOdds` |
| 7 | `include` dans les options d'analyse |
| 8 | `gameFromPosition` et `positionOf`, dans `CoreApi` |
| 9 | `turnsToEnd` |
| 10 | `maxMs: null` et `threads`. Pause : arrêter puis relancer |
| 11 | `puzzlesFromReview` |
| 12 | `loadPuzzlePack()`, chargé à la demande, avec A10 |
| 13 | `valid-set` : oui. `memory` : champ `history`. Réparation : combinaisons invalides acceptées |
| 14 | Fait |

Tes choix pour B10 me conviennent.

## Changements de contrat

- Ajouts et précisions ci-dessus. Deux changements incompatibles : le retour de `replay` et `resign.player`.
- A4 : `createEngine()` utilise un Worker sur le web. Avec Vite, prévoir `worker: { format: 'es' }`. `mode: 'mock'` garde tout factice.
- A1 : deux erreurs de règle en plus, `duplicate-set-id` et `unknown-player`. `points` peut avoir des décimales. Un appel absurde lève une exception, un coup interdit rend `{ ok: false }`.
- `engineInfo()` et `EngineInfo` ajoutés pour l'essai du pont.
