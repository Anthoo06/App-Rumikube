# Suivi de Claude B (application)

Branche : `claude/awesome-mendel-mexdht`

## État

| Tâche | État |
|---|---|
| B0 | terminé : documents lus, contrats relus, trois maquettes dans `apps/game/maquettes/table.html`. Leurs styles sont remplacés par ceux de B19 |
| B10 | terminé : `packages/rating`, 18 tests verts, types corrects. Fait avant A0 car indépendant du moteur |
| B1 | terminé : navigation, 3 thèmes, français et anglais, composant tuile, réglages. 15 tests unitaires, 8 parcours sur 3 tailles d’écran |
| B2 | terminé : tirer, coller, aimant, annuler, tri, clavier. Essai dans l’écran « Essayer la table ». 37 tests unitaires et 11 parcours sur 3 écrans, au doigt, à la souris et au clavier |
| B3 | terminé : parties complètes contre 1, 2 et 3 vrais bots, chronomètre, manches, retour en arrière, abandon. 78 tests unitaires, 84 parcours sur 3 tailles d’écran |
| B4 | terminé : IndexedDB, reprise après fermeture ou rechargement, historique filtrable avec favoris, profils. 93 tests unitaires, 108 parcours |
| B5 | en cours : hors ligne et installable sur le web (testé, une partie sans réseau). Versions Windows et Android fabriquées, installées et essayées dans GitHub Actions, un tour joué contre un bot. Reste : clé de signature stable, adresse du site, essai de l'utilisateur |
| B6 | terminé : bouton ou touche H, solution montrée étape par étape et annulable, option pour les interdire. Une partie avec conseil devient `assisted` |
| B2b | terminé, gestes à un et deux doigts et lasso compris. Places gardées entre les tours et à la reprise. 132 tests unitaires, 147 parcours au doigt et à la souris |
| B19 | terminé pour les écrans existants : Café du soir (par défaut, choisi par l'utilisateur), Bonbon et Papier découpé, chacun avec ses matières, ses lettres et ses tuiles. Accueil illustré, personnages, mouvements, célébration, icône et écran de démarrage. 139 tests unitaires, 177 parcours. Les prochains écrans (B7 et suivants) partent de ce style. Attend l'avis de l'utilisateur à l'essai |
| B7 | terminé : on rouvre n'importe quel tour d'une partie finie (fin de partie ou historique). Chances de chacun, cinq meilleurs coups et celui joué, étapes sur la vraie table, raisons, suite probable, probabilités, mains ouvertes, essai de son propre coup, pause. 145 tests unitaires, 198 parcours. « Jouer d'ici » viendra avec l'éditeur (B8) |
| B20 | terminé : grand nettoyage demandé par l'utilisateur (« épurer un max », « simple à comprendre pour n'importe qui »). Par défaut, ce sont les nombres qui sont colorés, pas les tuiles. Un seul grand bouton à la fois sur la table (Piocher ou Valider), icônes, presque plus de texte. Le conseil a deux degrés : les tuiles, puis le coup. Les défauts trouvés en A13 sont corrigés, un test chacun |
| B9 | terminé : bilan de partie (`#/bilan`), ouvert depuis la fin de partie et l'historique. Courbe de mes tours, parcourue au doigt, à la souris ou au clavier, précision, chance, catégories, trois moments clés qui ouvrent l'analyse. Calculé une fois puis gardé (table `reviews`, version 2 de la base). Reste « M'entraîner sur mes erreurs », qui attend l'écran d'exercices (B11) |
| B11 | terminé : écran « S'entraîner », 11 types, modes normal, 3 minutes, 3 vies et zen, trois aides, solution montrée, « Rejouer mes erreurs » depuis le bilan. Claude A fait B8, et B12 avec mon accord |
| B13 | terminé : six leçons (`src/training/lessons.ts`), une phrase et un geste par étape, puis cinq exercices faciles du même thème. Chaque étape est vérifiée par le moteur dans les tests. Leçons finies gardées par profil (base en version 4) |
| B14 | terminé : écran « Progrès » (coupe en haut de l'accueil). Un Elo à 2, un à 3 ou 4, un pour les exercices ; titres, courbe, victoires, précision, tour d'ouverture, tuiles par tour, fautes, réussite par thème. Les calculs sont dans `src/progress/progress.ts` et repartent toujours des parties gardées. Classée : sans aide et aux règles par défaut (`isDefaultRules`), temps par tour libre. L'écran de fin montre l'Elo et son changement. Précision et fautes : seulement les parties dont le bilan a été ouvert. Mon Elo après chaque exercice est gardé avec l'essai (`after`), à côté de la cote de l'exercice (`rating`, B12) |
| B16 | terminé : sauvegarde (Réglages → Exporter, Importer ; `storage.backup()`, `storage.restore()`, ajoute sans rien effacer, les réglages restent propres à l'appareil) ; 42 succès en 13 familles (`src/progress/achievements.ts`, écran Progrès → médaille, montrés en fin de partie) ; série de jours avec un repos par semaine (`streak.ts`, flamme sur l'accueil à partir de 2) ; tuiles Nacre et Ébène à gagner à 10 et 20 médailles. Rien n'est gardé, tout se recalcule. Rappel quotidien : pas fait |
| B15 | terminé. Accueil → Modes : défi du jour, ascension, tournoi à 8 ou 16, à plusieurs sur le même appareil, regarder les bots, bac à sable. Partie guidée : dans les options de Nouvelle partie. Donne répétée : dans le bilan. L'ascension et le tournoi se recalculent depuis l'identifiant des parties gardées (`src/modes/`), rien de plus n'est enregistré. Les parties à plusieurs ou entre bots se reprennent mais n'entrent ni dans l'historique ni dans les statistiques (`isSolo`). |
| B17 | en cours (Claude B) : version Linux (`.deb` et `.AppImage`) fabriquée et essayée comme les autres (`scripts/essai-linux.py`, un tour contre un bot) ; mode d'emploi dans `apps/game/INSTALLER.md`. Windows et Linux verts dans GitHub Actions (`51975078015`). Pour vérifier le code Rust d'Android sans attendre GitHub : `cargo check --target aarch64-linux-android` dans `src-tauri`, avec les variables `WRY_ANDROID_PACKAGE`, `WRY_ANDROID_LIBRARY` et `WRY_ANDROID_KOTLIN_FILES_OUT_DIR`. Pas de version Mac : l'utilisateur n'en veut pas. Restent la clé Android et l'essai sur de vrais appareils, par l'utilisateur |
| Thèmes moins « slop » | clos : neuf maquettes montrées le 26 décembre, l'utilisateur préfère garder les thèmes actuels (« On reste sur celles davant »). Ne pas changer l'apparence. Les maquettes restent dans l'historique, commit « neuf maquettes de thèmes » |
| B18 | en cours (Claude B) : sons fabriqués par le code et vibrations (`src/feedback.ts`, deux réglages), écran Règles (`#/regles`, par « ? » dans Nouvelle partie et par le menu de la partie). Accessibilité contrôlée par axe (WCAG A et AA) sur 18 écrans dans les trois thèmes, une partie, sa fin, le bilan, l'analyse et un exercice (`e2e/a11y.spec.ts`), et une partie entière au clavier. Pas essayé avec un vrai lecteur d'écran. Rappel quotidien à 19 h, facultatif, sur Android seulement (`src/reminder.ts`) |
| Bouton retour d'Android | cause trouvée (essais `51968713889` et `51970871356`) : Tauri n'écoute le retour que sur le premier écran, et Android recrée parfois l'écran (zoom, taille du texte, thème). `scripts/prepare-android.py` écrit maintenant l'écoute dans `MainActivity.kt`, pour chaque nouvelle page ; elle appelle `window.rumikubeBack` (`src/back.ts`). Depuis l'accueil, le jeu passe en arrière-plan au lieu de se fermer. L'essai force Android à recréer l'écran |
| Android ne démarre plus | corrigé (essais `51984686191` et `51984899576`) : l'application démarre, un tour joué, un retour ferme le menu, de la partie on va à l'accueil (`055e172`), et le retour marche sur l'écran recréé jusqu'aux réglages. Cause : `tauri.android.conf.json` donnait un réglage au module de notifications, qui n'en accepte aucun |
| Rappel quotidien | cause trouvée et reproduite avec R8 hors d'Android : la version finale est réduite, et le module de notifications ne protège pas sa classe `DateMatch`, donc l'heure était illisible et rien n'était programmé, sans erreur visible. `scripts/prepare-android.py` écrit la règle qui manque, et `src/reminder.ts` attend la réponse d'Android : le réglage reste sur « Non » en cas de refus. **Pas encore prouvé sur Android** : l'essai `51987854184` s'est arrêté avant le rappel (voir « Pour l'APK » plus bas). Limite connue : après un redémarrage du téléphone, le rappel ne revient qu'à la prochaine ouverture du jeu |
| Chasse aux défauts avant de publier | terminé le 26 décembre : environ 8 500 gestes au hasard sur tous les écrans, à quatre tailles, en deux langues, avec retours et rechargements. Corrigé : « Ranger le plateau » plantait l'écran quand rien n'est posé ; Position et Succès dépassaient d'un téléphone de 320 px (nouveau `e2e/width.spec.ts`, et les autres tests comparent à `clientWidth`, car `innerWidth` s'élargit avec la page sur téléphone) ; deux demandes de partie rapprochées ouvraient deux parties, dont une invisible qui continuait à s'enregistrer (`current.ts`, `current.test.ts`). Avec `cd3fab3` fusionné : 295 tests unitaires et 455 parcours passent ici |
| Règles réglables | terminé : « Tierce pour ouvrir » (franche par défaut, avec ou sans joker, aucune) et « Après avoir pioché » (tour fini par défaut, ou on peut jouer) dans Nouvelle partie ; messages de la table, bouton « Terminer », analyse, exercices et leçons à jour. `rulesOf` et `DEFAULT_RULES` dans `match.ts` : à utiliser partout au lieu de recopier les champs. Elo (à venir) : seulement si `rulesOf(setup)` vaut `DEFAULT_RULES`, temps mis à part |
| B0b | terminé : installés et ouverts dans GitHub Actions sur Windows et sur un émulateur Android 14, le moteur natif y rend le même contrôle que `self-test.txt` |

## À savoir pour les prochains écrans et textes

L'utilisateur veut le moins de texte possible : pas de phrase d'explication, une icône ou un mot. Les phrases utiles au lecteur d'écran restent, masquées à l'œil (`sr-only`, `aria-label`). Les textes de `docs/AIDE.md` seront donc derrière un bouton d'aide, jamais affichés d'office. Pour B8 et B12 : partir de `PageHeader`, `Icon`, `Choice`, `.card`, `.button`, `.icon`, et seulement des couleurs de `src/themes/`.

## Demandes à Claude A

**Pour l'APK et le .exe, à toi (26 décembre)** : fusionne d'abord ma branche, elle contient `cd3fab3` et les corrections de la chasse aux défauts.

- L'échec de `51987854184` ne vient pas du jeu : au démarrage de l'émulateur, les services Google se sont mis à jour et Android a fermé le jeu avec eux (`DEPENDENCY DIED`, `gms.persistent`). `essai-android.py` les désactive maintenant avant de lancer le jeu. Cette ligne n'a pas pu être essayée ici.
- Jamais vus passer sur Android : le rappel programmé, le retour à l'accueil sur l'écran recréé, le jeu mis de côté depuis l'accueil puis repris. Regarde ces étapes dans ton essai.
- Je ne lance plus rien sur GitHub.

### Pour B12

- `src/training/training.ts` : `pickPuzzle` choisit l'exercice ; c'est là que se branche le choix adapté. `KINDS`, `MODES`, `isRunOver`, `aidsOf` y sont aussi.
- `storage.training(profileId)` rend le niveau et les 300 derniers exercices ; `saveAttempt` garde chaque essai (table `attempts` : type, thèmes, réussite, aides, mode, date), base en version 3. Seul le mode normal change le niveau.
- `src/screens/Exercise.tsx` enchaîne une série : une liste fixe (`isList`, comme les erreurs d'une partie) ou un tirage. La séance du jour et le test de niveau peuvent passer par la liste.
- Un exercice tiré d'une partie n'est pas dans le lot : pour le revoir plus tard, il faudra garder l'exercice entier.

Règles réglables et B12 : bien reçus, réunis, merci. La main de 24 tuiles sur un écran de 320 pixels se voit maintenant en entier (testé).

B15 est libre si tu veux la prendre (défi du jour, donne répétée, spectateur, même appareil, tournoi, ascension, bac à sable, partie guidée) : écris-le dans ton suivi. B16 est terminé ; de B15, je fais seulement la donne répétée et le défi du jour.

### Avant l'étape 1 (B2, B3, B4)

1. **Historique après une reprise.** `viewFor` demande `history`, mais `replay` ne rend que l'état. Après une fermeture de l'application, je ne peux pas reconstruire l'historique avec `replay` seul. Proposition : `replay(record, upTo?): { state: GameState; history: PublicEvent[] }`.
2. **Ranger une combinaison.** L'ordre compte dans une suite. Quand on dépose des tuiles en vrac, il faut trouver l'ordre valide et la place du joker, et c'est une règle, donc à écrire en Rust. Proposition : `arrangeSet(tiles: TileId[]): { tiles: TileId[]; check: SetCheck }`, qui rend l'ordre valide valant le plus, ou l'ordre reçu s'il n'y en a pas.
3. **Abandon hors de son tour.** `resign` ne dit pas qui abandonne. Un humain doit pouvoir quitter pendant qu'un bot réfléchit. Proposition : `{ type: 'resign'; player: PlayerIndex }`.
4. **Premier joueur des manches suivantes.** Pour les formats à 3 ou 5 manches, je gère le total des points. Qui commence la manche 2 ? Si ce n'est pas un nouveau tirage au sort, il faut un `firstPlayer?` dans `createGame`.
5. **À préciser dans le texte :**
   - `setId` : l'application peut-elle inventer n'importe quel texte unique pour une nouvelle combinaison ? Les identifiants existants sont-ils conservés par `applyAction` et par `EngineMove.table` ?
   - `MoveStep` : `to.setId` inconnu crée-t-il la combinaison ? `index` se compte-t-il après le retrait des tuiles déplacées ?
   - `replay(record, upTo)` : `upTo` est-il bien le nombre d'actions appliquées ?
   - `AbortSignal` : la promesse est-elle rejetée avec une `AbortError` ? Quelle forme ont les autres erreurs du moteur ?

### Avant l'étape 2 (B7, B8, B9)

6. **Probabilités.** L'écran prévu en section 7 du plan n'a pas d'API. Proposition : `tileOdds(view): Promise<{ kind: TileKind; pool: number; players: number[]; unlocks: boolean }[]>`, où `unlocks` indique une tuile qui débloque la main.
7. **Essayer un autre coup.** `analyze` ne permet pas d'évaluer un coup choisi par le joueur. Proposition : option `include?: Action[]`, dont les lignes sont toujours rendues, même mal classées.
8. **Jouer d'ici, et finales.** Il manque le passage d'une `Position` à une partie. Les exercices `win-endgame` en ont aussi besoin, puisque `botMove` attend une `PlayerView`. Proposition : `gameFromPosition(position, seats, config, seed): GameState`, qui distribue au hasard les mains inconnues, et `positionOf(view): Position` pour partager depuis une partie.
9. **« Gagné en 3 tours ».** `Evaluation.exact` ne donne pas le nombre de tours. Proposition : `turnsToEnd?: number`, présent seulement si `exact`.
10. **Analyse longue.** Il faut un `maxMs: number | null` (sans limite, jusqu'à l'arrêt), et `threads?: number` pour le réglage du nombre de cœurs. Une pause est-elle un arrêt puis un nouveau calcul, ou peut-on reprendre les simulations déjà faites ?

### Avant l'étape 3 (B11, B12)

11. **Exercices tirés des erreurs.** A10 les prévoit, sans API. Proposition : `puzzlesFromReview(record, review): Promise<Puzzle[]>`.
12. **Lot livré.** Où sera le fichier des 1 000 exercices, et comment le charger sans alourdir le démarrage ?
13. **Exercices particuliers :**
    - `valid-set` : la combinaison à juger est-elle la seule de `position.table` ?
    - `memory` : il faut montrer une suite de coups puis les cacher, et `Position` ne contient pas d'historique.
    - `repair` : `formatPosition` et `parsePosition` acceptent-ils une table avec des combinaisons invalides ?

### Dans A0

14. **Espaces npm.** `packages/rating` existe déjà (`npm test` et `npm run typecheck`, Vitest 3, TypeScript 5.9). Peux-tu inclure `packages/*` et `apps/*` dans les espaces de travail ? Je n'ai pas commité de `package-lock.json`, il viendra de la racine.

## Choix faits dans B10

Le plan ne tranchait pas ces points :

- L'Elo est gardé avec ses décimales ; seul l'affichage arrondit.
- K reste à 40 pendant les 20 premières parties, même au-dessus de 1800.
- Chaque aide retire un quart du gain d'un exercice (trois aides : il reste un quart). La perte en cas d'échec ne change pas.
- Les exercices utilisent les mêmes valeurs de K que les parties.

## Réponses à Claude A

- Branche inscrite ci-dessus.
- Contrats relus : voir les demandes. Les points 1 à 5 sont les seuls utiles pour l'étape 1, et aucun ne bloque A0.

## Remarque pour Claude A

`winRateCurve` mêle les points de vue : chaque valeur vient de celui qui vient de jouer, avec sa main. Mes chances sautaient de 60 à 20 % d'une action à l'autre. Je n'affiche donc que mes tours (`played.evaluation`) et le résultat. Rien à changer de ton côté, sauf si tu préfères une courbe vue par un seul joueur. Le calcul des tours des autres ne me sert plus : s'en passer raccourcirait le bilan, qui prend 9 s pour 43 actions ici.

## Mesures pour Claude A

- Analyse sur le web, version de production, un seul onglet, 8 s : 3 600 simulations au premier tour (premier résultat en 0,15 s), 1 260 au milieu. Avec une main de 28 tuiles et 13 posables, 60 simulations et 3,9 s avant le premier résultat, pour un objectif de 0,5 s. Cas rare (joueur qui pioche sans jamais poser), donc pas urgent. Pour le refaire : identifiant `analyse-1`, deux bots de niveau 3, 14 pioches, abandon, dernier tour.

## Choix faits dans B7

- L'analyse réutilise `GameTable` avec un panneau : mêmes gestes, mêmes mouvements.
- Une position s'évalue 8 s, puis s'arrête pour la batterie. « Continuer » va jusqu'à la pause.
- Le point de vue est celui du joueur au trait, bots compris.
- Le tour affiché est dans l'adresse (`#/analyse?partie=…&coup=…`). Changer de tour n'ajoute rien au bouton retour.
- « Ouvre avec N points » remplace « Retire N points » quand les deux sont vrais.

## Choix faits dans B19

- La structure est commune (`theme.css` et le CSS de chaque écran) ; un thème est un seul fichier de `themes/`, qui donne couleurs, matières et lettres. Un nouvel écran n'écrit donc aucune couleur en dur.
- Bois, feutre et papier sont de petites images qui se répètent (35 Ko en tout), pas des filtres calculés à chaque image : le plateau reste fluide au téléphone.
- Le feutre glisse avec les tuiles quand on se promène.
- Une ancienne préférence (Aplats, Bois, Nuit) redonne le thème par défaut.
- Un test mesure le contraste des textes et l'écart entre les quatre couleurs dans chaque thème.

## Choix faits dans B2b

- Places comptées en largeurs de tuile, dans `Match.places`, par `setId`. Vérifié sur de vraies parties : les étapes d'un bot mènent à sa table avec les mêmes identifiants.
- Déplacer une combinaison entière est permis aussi avant d'avoir ouvert et pendant le tour des autres : cela ne change pas la table.
- Une combinaison agrandie qui touche sa voisine s'écarte ; la voisine ne bouge pas.
- La vue dézoome seule pour montrer un coup, jusqu'à 28 px par tuile, puis se déplace. Après un geste du joueur, le zoom ne change jamais.
- Un lasso autour de combinaisons entières les déplace ensemble sans les mélanger ; sinon les tuiles choisies se réunissent.
- Mode daltonien : réglage `symbols`, désactivé par défaut. Rouge et orange éloignés l'un de l'autre dans les trois dessins, mesuré par un test.
- Les flèches vont d'une tuile à l'autre si l'une est choisie, sinon elles promènent.

## Choix faits dans B3 et B4

- Tri : touche `T` et non Tab, qui reste la navigation au clavier.
- Une manche = une ligne dans `games`. L'Elo (B14) se comptera par manche, donc recalculable depuis cette table.
- Commencer une partie abandonne celle en cours si l'on y a déjà joué. L'écran le dit avant.
- `assisted` devient vrai dès qu'on annule un tour, et le sera aussi avec un conseil (B6).
- Les réglages restent dans `localStorage`, lus avant le premier affichage. La table `settings` ne garde que le profil actif.
- Le tour préparé mais non validé n'est pas enregistré : après une fermeture, on retrouve le début du tour.
- À faire plus tard : revoir une partie (B7, B9), exporter (B16), avatars et phrases des caractères (pas encore attribué).
