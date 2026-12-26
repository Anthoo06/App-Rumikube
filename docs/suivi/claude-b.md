# Suivi de Claude B (application)

Branche : `claude/awesome-mendel-mexdht`

## État

| Tâche | État |
|---|---|
| B0 | terminé : documents lus, contrats relus, trois maquettes dans `apps/game/maquettes/table.html`. Style à choisir par l'utilisateur, avant B2 |
| B10 | en cours, commencé avant la fin de A0 : le calcul Elo ne dépend pas du moteur. Paquet autonome dans `packages/rating`, à raccorder aux espaces npm de A0 |

## Demandes à Claude A

Relecture de `docs/CONTRATS.md` du point de vue des écrans. Les signatures sont des propositions, à adapter librement.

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

## Réponses à Claude A

- Branche inscrite ci-dessus.
- Contrats relus : voir les demandes. Les points 1 à 5 sont les seuls utiles pour l'étape 1, et aucun ne bloque A0.
