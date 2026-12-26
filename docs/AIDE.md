# Textes d'aide, français et anglais (A14)

Pour les écrans « Règles », « Analyseur » et « Bilan ». Chaque ligne a une clé, à reprendre dans `i18n`. Les règles ont été relues avec le code du moteur.

## Règles

| Clé | Français | English |
|---|---|---|
| `help.goal` | Sois le premier à poser toutes tes tuiles. | Be the first to play all your tiles. |
| `help.tiles` | Il y a 106 tuiles : deux fois les nombres 1 à 13 en noir, rouge, bleu et orange, plus 2 jokers. Chacun en reçoit 14. | There are 106 tiles: two of each number from 1 to 13 in black, red, blue and orange, plus 2 jokers. Everyone starts with 14. |
| `help.group` | **Groupe** : 3 ou 4 tuiles du même nombre, toutes de couleurs différentes. | **Group**: 3 or 4 tiles with the same number, all in different colours. |
| `help.run` | **Suite** : au moins 3 nombres qui se suivent, de la même couleur. Le 1 ne vient pas après le 13. | **Run**: at least 3 consecutive numbers in the same colour. 1 does not follow 13. |
| `help.opening` | **Ouvrir** : ta première pose doit valoir au moins 30 points, avec une suite sans joker et tes tuiles seulement. Ce tour-là, tu ne touches pas aux autres combinaisons. | **Opening**: your first play must be worth at least 30 points, include a run without a joker, and use only your own tiles. You cannot touch the other sets on that turn. |
| `help.turn` | À ton tour, pose au moins une tuile ou pioche. Piocher termine ton tour. | On your turn, play at least one tile or draw. Drawing ends your turn. |
| `help.rearrange` | Une fois ouvert, réorganise la table comme tu veux. À la fin du tour, tout doit être valide, et aucune tuile de la table ne revient dans ta main. | Once you have opened, rearrange the table as you like. When your turn ends, every set must be valid and no table tile may return to your rack. |
| `help.gesture` | Tire une tuile pour couper une combinaison. Approche des tuiles pour les coller. Deux doigts déplacent et agrandissent la vue. | Pull a tile to split a set. Bring tiles close to join them. Use two fingers to move and zoom the view. |
| `help.joker` | Le joker remplace n'importe quelle tuile. Tu peux le reprendre en réorganisant, s'il reste sur la table à la fin du tour. À l'ouverture, il vaut la tuile qu'il remplace. | A joker stands for any tile. You can move it while rearranging, as long as it stays on the table when your turn ends. When opening, it is worth the tile it replaces. |
| `help.empty-pool` | Quand la pioche est vide, tu poses ou tu passes. Si tout le monde passe à la suite, la partie est bloquée et la main la plus légère gagne. | When the pool is empty, play or pass. If everyone passes in a row, the game is blocked and the lightest rack wins. |
| `help.score` | Il reste des tuiles aux perdants : chacune vaut son nombre, un joker vaut 30. Chaque perdant perd son écart avec le gagnant, qui reçoit le total. | Losers count their remaining tiles at face value, 30 for a joker. Each loses the difference with the winner, who gets the total. |

## Analyseur

| Clé | Français | English |
|---|---|---|
| `help.analysis.how` | Le moteur imagine des centaines de distributions possibles des tuiles cachées, joue chaque partie jusqu'au bout et compte les victoires. | The engine imagines hundreds of ways the hidden tiles could be dealt, plays each game to the end and counts the wins. |
| `help.analysis.win-rate` | **Chances de victoire** : la part de ces parties gagnées après ce coup. | **Winning chances**: the share of those games won after this move. |
| `help.analysis.margin` | **Marge** : le doute qui reste. Deux coups dont l'écart est plus petit que la marge se valent. Elle diminue avec le temps. | **Margin**: the remaining doubt. Two moves closer than the margin are equally good. It shrinks with time. |
| `help.analysis.exact` | **Certain** : pioche vide et peu de tuiles. Le moteur a tout exploré, ce n'est plus une estimation. | **Exact**: the pool is empty and few tiles remain. The engine has explored everything, so this is no longer an estimate. |
| `help.analysis.fair` | L'analyse ne voit que ce que tu vois. Elle n'utilise ni la main des autres, ni la pioche. | The analysis only sees what you see. It never uses other racks or the pool. |
| `help.analysis.line` | La suite montrée est la réponse la plus fréquente, pas une promesse, sauf si le résultat est certain. | The line shown is the most frequent reply, not a promise, unless the result is exact. |
| `help.odds.unlocks` | **Tuile utile** : la piocher te permettrait de poser, ou de poser plus. | **Useful tile**: drawing it would let you play, or play more. |

## Bilan de partie

| Clé | Français | English |
|---|---|---|
| `help.review.brilliant` | **Brillant** : le meilleur coup, bien au-dessus des autres et difficile à voir. | **Brilliant**: the best move, well ahead of the others and hard to spot. |
| `help.review.best` | **Meilleur** : aucun autre coup n'est clairement supérieur. | **Best**: no other move is clearly better. |
| `help.review.good` | **Bon** : moins de 3 points de chances perdus. | **Good**: less than 3 points of winning chances lost. |
| `help.review.inaccuracy` | **Imprécision** : 3 à 8 points perdus. | **Inaccuracy**: 3 to 8 points lost. |
| `help.review.mistake` | **Erreur** : 8 à 15 points perdus. | **Mistake**: 8 to 15 points lost. |
| `help.review.blunder` | **Gaffe** : plus de 15 points perdus. | **Blunder**: more than 15 points lost. |
| `help.review.missed-win` | **Occasion manquée** : la victoire était assurée. | **Missed win**: the win was certain. |
| `help.review.accuracy` | **Précision** : 100 si aucun coup n'a coûté de chances. Environ 50 pour 8 points perdus par tour. | **Accuracy**: 100 if no move cost you any chances. About 50 for 8 points lost per turn. |
| `help.review.luck` | **Chance** : tes pioches utiles, comparées à ce que donnerait le hasard. Zéro est normal. | **Luck**: your useful draws compared with what chance would give. Zero is normal. |
| `help.review.fair` | Un coup n'est jamais compté comme une erreur si l'écart peut venir du hasard. | A move is never called a mistake if the gap could be down to chance. |
