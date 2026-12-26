# Plan de l'application Rumikube

Statut : **proposition, à valider avant de coder.**
Documents liés : [CONTRATS.md](CONTRATS.md) (types et API communs), [REPARTITION.md](REPARTITION.md) (qui fait quoi).

## 1. Objectif

Une application de Rumikube pour téléphone et PC, jouable hors ligne, où l'on peut :

1. **jouer** contre 1 à 3 bots, chacun réglable du niveau 0 au niveau 20 ;
2. **s'entraîner** avec des leçons et des exercices adaptés à son niveau ;
3. **se mesurer** avec un classement Elo ;
4. **analyser** une position ou une partie entière avec un moteur du type Stockfish.

Le fil conducteur est de progresser : une partie donne une analyse, l'analyse montre des erreurs, les erreurs deviennent des exercices, et l'Elo montre le résultat.

**Hors de la V1 :** multijoueur en ligne, comptes, synchronisation cloud, publicité, achats. Le jeu en ligne demande un serveur à payer et à surveiller. L'architecture le laisse possible (section 13).

**Ce qui serait un échec, même si tout fonctionne :**

- un bot qui triche en regardant les mains cachées ;
- un analyseur qui affiche des certitudes alors qu'il estime ;
- une table pénible à manipuler sur un petit écran ;
- des niveaux de bots dont l'ordre ne correspond pas à leur vraie force.

## 2. Choix techniques

### Demande de l'utilisateur

Application aussi disponible sur PC, en Rust si possible, pour être la plus performante possible.

### Approches comparées

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Moteur en Rust, interface React, le tout emballé avec Tauri** — retenue | Tout ce qui calcule est natif et utilise plusieurs cœurs ; Tauri est lui-même en Rust et vise PC, Android et iOS ; même interface partout | Deux langages, et un pont à maintenir entre les deux |
| B. 100 % Rust, interface comprise (Bevy, Slint ou egui) | Un seul langage | Textes, graphiques, mobile et accessibilité nettement plus longs à faire, sans gain visible : le temps se passe dans le moteur, pas dans l'affichage de 106 tuiles |
| C. Tout en TypeScript (Capacitor et Electron) | Le plus simple à construire | Moteur plus lent, donc bots forts et analyse moins profonds ; application PC lourde |

### Pile retenue

| Besoin | Choix |
|---|---|
| Règles, solveur, bots, analyse, exercices | **Rust** |
| Application PC (Windows, Mac, Linux), Android, iOS | **Tauri 2** : moteur Rust natif, calculs répartis sur plusieurs cœurs |
| Version web (PWA) | Le même moteur Rust compilé en **WebAssembly**, dans un Web Worker |
| Interface | TypeScript strict, React, Vite, CSS avec variables pour les thèmes |
| État de l'interface | Zustand |
| Glisser-déposer | Pointer Events, code maison (souris, doigt et stylet avec la même logique) |
| Stockage | IndexedDB via Dexie |
| Tests | `cargo test`, proptest, criterion (mesures) ; Vitest et Playwright pour l'interface |
| Fabrication | GitHub Actions |

Les règles n'existent qu'**une fois**, en Rust. L'interface les appelle par WebAssembly pour ses contrôles immédiats, ce qui évite deux versions qui divergeraient.

Tauri est plus récent sur mobile que sur PC. On fabrique donc un APK d'essai dès l'étape 0. En cas de blocage sérieux, Android passe à Capacitor avec le moteur WebAssembly, sans changer l'interface.

### Installation

- **Android** : fichier APK fabriqué par GitHub Actions.
- **Windows** : installateur. Sans certificat payant, Windows affichera un avertissement au premier lancement.
- **iPhone** : version web installable sur l'écran d'accueil. Une vraie application iOS demande un compte développeur Apple payant.
- **Partout** : version web installable (PWA), utilisable hors ligne après la première ouverture.

« Rummikub » est une marque déposée. Pour un usage personnel, le nom actuel convient. Avant une publication sur un store, il faudra un nom et un habillage originaux.

### Organisation du code

```
crates/
  core/      règles, notation, hasard reproductible
  engine/    solveur, bots, analyse, générateur d'exercices
  wasm/      liaison WebAssembly
  engine-tauri/  commandes natives appelées par l'application
  arena/     tournois automatiques entre bots, calibrage
packages/
  bridge/    types TypeScript, choix natif ou WebAssembly, moteur factice
  rating/    calculs Elo et choix d'exercices
apps/
  game/      application React : écrans, stockage, thèmes
    src-tauri/   enveloppe PC et mobile
docs/
```

`core` et `engine` ne connaissent ni l'interface, ni Tauri, ni le navigateur.

## 3. Règles du jeu

### Règles par défaut

- 106 tuiles : deux fois les nombres 1 à 13 en noir, rouge, bleu et orange, plus 2 jokers.
- 14 tuiles par joueur, de 2 à 4 joueurs. Premier joueur tiré au sort.
- **Groupe** : 3 ou 4 tuiles de même nombre et de couleurs différentes.
- **Suite** : 3 tuiles ou plus de même couleur qui se suivent. Le 1 ne vient pas après le 13.
- **Ouverture** : 30 points minimum, en une fois, avec au moins une tierce franche (une suite sans joker), uniquement avec les tuiles de sa main. La table des autres reste intouchable pendant ce tour.
- **Tour** : poser au moins une tuile, ou piocher. Piocher termine le tour.
- **Manipulation** : après l'ouverture, on réorganise librement la table. À la fin du tour, chaque combinaison doit être valide et aucune tuile de la table ne peut revenir en main.
- **Joker** : il remplace n'importe quelle tuile. On peut le récupérer en réorganisant, à condition qu'il reste sur la table à la fin du tour. Pour l'ouverture, il vaut la tuile qu'il représente.
- **Pioche vide** : on pose ou on passe. Si tous les joueurs passent à la suite, la partie est bloquée.
- **Fin** : une main vide gagne. En cas de blocage, la main la plus légère gagne.
- **Score** : une tuile vaut son nombre, un joker vaut 30. Chaque perdant perd l'écart entre sa main et celle du gagnant ; le gagnant reçoit la somme. En cas d'égalité entre gagnants, ils se partagent cette somme.

Les éditions du jeu diffèrent sur quelques points, dont la récupération du joker. Ce tableau fait référence pour l'application.

### Options d'une partie

| Option | Valeurs | Défaut |
|---|---|---|
| Points d'ouverture | 0, 30, 50 | 30 |
| Tierce pour ouvrir | franche (sans joker), avec ou sans joker, aucune | franche |
| Poser après avoir pioché | oui, non | non |
| Temps par tour | illimité, 30 s, 60 s, 120 s | illimité |
| Pénalité si le temps expire | 1 ou 3 tuiles | 1 |
| Format | 1 manche, 3 manches, 5 manches, premier à 200 points | 1 manche |
| Annuler le dernier tour | oui / non | oui, partie non classée |
| Conseils | oui / non | oui, partie non classée |

Quand le temps expire, la table revient à son état du début du tour et le joueur pioche.
Seules les parties aux règles par défaut (temps au choix), sans conseil ni annulation, comptent pour l'Elo.

## 4. Modes de jeu

| Mode | Contenu |
|---|---|
| Partie rapide | Un bouton : adversaires proches de ton Elo |
| Partie personnalisée | 1 à 3 bots, niveau et caractère de chacun, options |
| Partie classée | Règles fixes, Elo en jeu |
| Ascension | Battre les niveaux 0 à 20 l'un après l'autre : 2 victoires sur 3 pour monter |
| Tournoi | 8 ou 16 participants, tableau à élimination |
| Défi du jour | Même donne pour toute personne à cette date, générée à partir de la date |
| Donne répétée | Rejouer exactement la même distribution pour comparer deux façons de jouer |
| Même appareil | 2 à 4 humains qui se passent le téléphone, écran masqué entre les tours |
| Spectateur | Regarder des bots jouer, vitesse réglable, mains visibles ou non |
| Bac à sable | Table libre pour essayer des manipulations |
| Partie guidée | Le moteur commente chaque tour pendant la partie, non classée |

Une partie interrompue reprend au même endroit, même après fermeture de l'application.

## 5. Les bots, niveaux 0 à 20

### Principes

- **Aucune triche.** Un bot reçoit seulement ce qu'un joueur verrait à sa place. Le type `PlayerView` ne contient pas les mains adverses : la règle est garantie par le code.
- **Des erreurs humaines.** Un bot faible ne joue pas au hasard. Il ne voit pas certaines manipulations, comme un débutant.
- **Une force mesurée.** L'Elo de chaque niveau vient de tournois automatiques.

### Réglages par niveau

« Voit » : ce que le bot sait faire de mieux en un tour.
« Oubli » : probabilité de ne pas voir le coup le plus difficile et de se rabattre sur la vision d'en dessous. Il peut oublier plusieurs fois de suite.
À partir du niveau 5, il se débarrasse d'abord des grosses tuiles ; du 7, il garde son joker ; du 12, il soigne la main qui lui reste.

| Niveau | Nom | Voit | Oubli | Elo |
|---|---|---|---|---|
| 0 | Premier jour | sa main | 95 % | 400 |
| 1 | Curieux | sa main | 89 % | 490 |
| 2 | Apprenti | sa main | 68 % | 580 |
| 3 | Débutant | ajout aux extrémités | 86 % | 670 |
| 4 | Débutant+ | ajout aux extrémités | 81 % | 760 |
| 5 | Amateur | ajout aux extrémités | 74 % | 850 |
| 6 | Amateur+ | ajout aux extrémités | 65 % | 940 |
| 7 | Joueur | ajout aux extrémités | 52 % | 1030 |
| 8 | Joueur+ | ajout aux extrémités | 30 % | 1120 |
| 9 | Habitué | ajout aux extrémités | 0 % | 1210 |
| 10 | Confirmé | 1 combinaison réorganisée | 70 % | 1300 |
| 11 | Confirmé+ | 1 combinaison réorganisée | 62 % | 1390 |
| 12 | Avancé | 1 combinaison réorganisée | 44 % | 1480 |
| 13 | Avancé+ | 2 combinaisons réorganisées | 78 % | 1570 |
| 14 | Expert | 2 combinaisons réorganisées | 66 % | 1660 |
| 15 | Expert+ | 2 combinaisons réorganisées | 42 % | 1750 |
| 16 | Maître | 2 combinaisons réorganisées | 6 % | 1840 |
| 17 | Maître+ | 4 combinaisons réorganisées | 0 % | 1930 |
| 18 | Grand maître | toute la table | 68 % | 2020 |
| 19 | Champion | toute la table | 0 % | 2110 |
| 20 | Imbattable ? | toute la table, plus 100 simulations par coup | 0 % | 2200 |

Ces réglages viennent de la mesure (A11) : chaque niveau gagne 58 à 70 % de ses parties à deux contre le niveau du dessous, sur 700 parties par paire (120 pour le niveau 20, donc à 9 points près). L'écart est mesuré, le zéro de l'échelle est choisi. Pour refaire la mesure : `cargo run --release -p rumikube-arena -- steps`.

### Caractères

Le caractère change le style à force proche :

- **Équilibré** : sans préférence.
- **Pressé** : pose tout ce qu'il peut.
- **Écureuil** : retient ses tuiles pour finir d'un coup.
- **Architecte** : aime les grandes réorganisations.
- **Prudent** : se débarrasse vite des tuiles chères.

Chaque caractère a un avatar et quelques répliques désactivables. Les parties classées utilisent toujours « Équilibré », le seul caractère calibré.

Le bot « réfléchit » de 0,8 à 3 secondes, puis ses tuiles bougent une par une pour que l'on comprenne son coup. La vitesse est réglable.

## 6. Le moteur

### 6.1 Solveur : que peut-on poser ?

Question : avec cette table et cette main, quelles tuiles puis-je poser en laissant une table valide ?

**Idée clé.** Avec nos règles, la disposition de la table ne change pas les possibilités du joueur suivant s'il a ouvert : il peut tout réorganiser. Une position se résume donc aux *tuiles présentes* sur la table et dans chaque main, et un coup au *sous-ensemble de tuiles posées*. Cela réduit énormément la recherche.

**Méthode.** Programmation dynamique sur les nombres, de 1 à 13 :

1. L'état retient, pour chaque couleur, la longueur des suites en cours (0, 1, 2, ou 3 et plus) et le nombre de jokers utilisés.
2. À chaque nombre, on répartit les tuiles entre groupes, prolongement de suites et début de suites.
3. Une suite de longueur 1 ou 2 ne peut pas s'arrêter. À partir de 3, elle le peut.
4. Les tuiles de la table sont obligatoires, celles de la main facultatives.
5. On maximise une somme de poids : nombre de tuiles, points, ou valeur stratégique.

Le résultat est exact : si le solveur dit que 9 tuiles est le maximum, on ne peut pas faire mieux.

**Pièges connus :**

- Avec les jokers, une même tuile (rouge 7) peut servir plus de deux fois dans la table. Limiter à deux suites simultanées par couleur donnerait des résultats faux.
- L'ouverture est un problème séparé : main seule, au moins 30 points.
- `Joker, Joker, 5` peut être une suite ou un groupe. On retient l'interprétation valide qui vaut le plus.

**Vérification.** Un second solveur, naïf et lent, essaie toutes les possibilités sur de petites positions. Les deux doivent être d'accord sur des milliers de positions aléatoires.

### 6.2 Disposition lisible

Parmi les dispositions possibles pour un même coup, on choisit celle qui **change le moins la table**, puis on la traduit en étapes : « prends le rouge 7 au bout de la suite », « forme un groupe de 7 ». Ces étapes servent aux bots, aux conseils, à l'analyse et aux corrigés. Le nombre d'étapes mesure aussi la difficulté humaine du coup.

### 6.3 Évaluation : quel coup est le meilleur ?

Contrairement aux échecs, on ne connaît ni les mains adverses ni la pioche. Il n'y a donc pas toujours de vérité absolue. Le moteur estime les chances de gagner :

1. **Candidats** : le solveur propose les coups intéressants (maximum de tuiles, variantes qui gardent le joker ou un couple utile, piocher).
2. **Distributions possibles** : on répartit les tuiles invisibles entre pioche et adversaires, en respectant tout ce qui est connu. Un adversaire qui vient de piocher a probablement peu de coups possibles : ces indices pondèrent les distributions.
3. **Simulations** : chaque candidat est joué jusqu'au bout par des bots rapides, sur **les mêmes** distributions, ce qui rend la comparaison bien plus fiable.
4. **Résultat** : chances de victoire, score moyen et marge d'erreur.

La réflexion est progressive : une première réponse vite, puis plus précise tant qu'on laisse tourner. On abandonne tôt les candidats nettement dominés.

### 6.4 Fins de partie exactes

À 2 joueurs, pioche vide, les tuiles invisibles sont forcément dans la main adverse. L'information est complète et le moteur peut chercher la solution exacte, comme aux échecs. L'affichage passe alors de « 63 % » à « gagné en 3 tours ». Si la recherche n'aboutit pas dans le temps prévu, on revient à l'estimation, et c'est écrit.

### 6.5 Objectifs de performance

À mesurer sur un téléphone de milieu de gamme :

| Opération | Objectif | Mesuré : médiane | Mesuré : pire cas |
|---|---|---|---|
| Meilleure pose, donc aussi le conseil en partie | moins de 20 ms | 0,2 ms | 2,2 ms |
| Première évaluation affichée | moins de 500 ms | 43 ms | 336 ms |
| Coup d'un bot de niveau 20 | moins de 5 s | 204 ms | 708 ms |
| Analyse rapide d'une partie de 71 tours | moins de 60 s | 17,3 s | |

**Ces chiffres datent d'avant le solveur par nombre** (`crates/engine/src/fast.rs`). Même page, même machine de travail, une partie avant et une après : première évaluation 36 ms puis 7 ms, bot de niveau 20 168 ms puis 17 ms, analyse d'une partie 15,1 s puis 2,0 s (parties différentes : ordre de grandeur). À remesurer sur l'appareil de l'utilisateur.

Mesures du 26 décembre 2026 : une seule partie, version web, un seul cœur, sur l'appareil de l'utilisateur (8 cœurs). Sa gamme n'est pas connue : un téléphone plus modeste sera plus lent. La version native d'Android n'a pas été mesurée. Mémoire du moteur : 11 Mo. Avec plusieurs Workers, le web irait 2,9 fois plus vite sur 4 cœurs ; ce n'est pas fait, les objectifs sont tenus sans.

Ces objectifs valent pour la version native. La version web utilise le même code, avec moins de parallélisme, et sera donc plus lente.

Le PC a en plus un mode « analyse profonde » qui utilise tous les cœurs, avec un réglage du nombre de cœurs. Pour rester reproductible, chaque simulation a sa propre graine, et les résultats sont additionnés dans un ordre fixe : le nombre de cœurs change la vitesse, pas le coup choisi par un bot.

## 7. L'analyseur

### Analyse de position

```
┌───────────────────────────────────────────────┐
│ ◀ Analyse              [Éditer] [Partager]    │
├──┬────────────────────────────────────────────┤
│██│  TABLE                                     │
│██│  [R5 R6 R7 R8]  [N9 B9 O9]  [B1 B2 B3 B4]  │
│██│                                            │
│░░│  MAIN                                      │
│░░│  N7  B7  O11  O12  R13  J                  │
├──┴────────────────────────────────────────────┤
│ 64 % ±2     1 200 simulations     ▮▮ pause    │
│ 1. 64 %  Pose N7 B7 J, reprend R7 à la table  │
│ 2. 58 %  Pose O11 O12 J                       │
│ 3. 41 %  Piocher                              │
├───────────────────────────────────────────────┤
│ Étapes du coup 1            ◀  2 / 2  ▶       │
│ « Forme un groupe de 7 avec N7, B7 et R7 »    │
└───────────────────────────────────────────────┘
```

(Croquis : les pourcentages sont fictifs. Étape 1 de cet exemple : le joker prend la place de R7 dans la suite, qui devient R5 R6 J R8.)

- **Barre d'évaluation** : chances de victoire de chaque joueur.
- **Meilleures lignes** : de 1 à 5 coups, avec pourcentage et marge.
- **Suite probable** : la réponse la plus fréquente des adversaires dans les simulations. Elle est présentée comme probable, car la pioche est inconnue.
- **Lecture étape par étape** : les tuiles bougent sur la table.
- **Pourquoi ce coup ?** : phrases tirées de faits calculés, par exemple « garde le joker », « retire 24 points de ta main », « laisse 5 tuiles utiles à piocher ».
- **Éditeur** : composer une position tuile par tuile, avec contrôle des tuiles en trop.
- **Deux points de vue** : *joueur* (information réelle) et *mains ouvertes* (tout est visible, pour comprendre après coup).
- **Essayer un autre coup** : jouer une variante et voir l'évaluation changer.
- **Jouer d'ici** : lancer une partie contre des bots depuis la position.
- **Probabilités** : chance que chaque tuile soit dans la pioche ou chez un adversaire, et tuiles qui débloquent ta main.
- **Partage** : une position tient dans un texte court et un QR code.

### Bilan de partie

Après chaque partie, le moteur reprend tes tours et affiche :

- la courbe des chances de victoire ;
- une **précision** de 0 à 100 ;
- la catégorie de chaque coup ;
- les trois moments décisifs ;
- la part de **chance** (qualité des tuiles piochées) et la part de **jeu** ;
- un bouton « M'entraîner sur mes erreurs ».

| Catégorie | Chances de victoire perdues |
|---|---|
| Brillant | meilleur coup, nettement supérieur au deuxième, et difficile à voir |
| Meilleur | 0, ou écart inférieur à la marge d'erreur |
| Bon | moins de 3 points |
| Imprécision | 3 à 8 points |
| Erreur | 8 à 15 points |
| Gaffe | plus de 15 points |
| Occasion manquée | la victoire immédiate était possible |

Un coup n'est jamais appelé « erreur » si l'écart est plus petit que la marge : on relance d'abord plus de simulations.

## 8. Entraînement

### Leçons

Chaque leçon tient en quelques écrans interactifs et finit par 5 exercices.

1. **Bases** : tuiles, groupes, suites, ouverture, joker, score.
2. **Premières manipulations** : ajouter, prendre une extrémité, prendre la 4e tuile d'un groupe, couper une suite.
3. **Manipulations avancées** : suite vers groupes, groupes vers suites, enchaînements, récupérer un joker.
4. **Stratégie** : quand ouvrir, quoi garder, quand se débarrasser des grosses tuiles, usage du joker.
5. **Lecture du jeu** : compter les tuiles, estimer la pioche, déduire les mains.
6. **Fin de partie** : pioche vide, bloquer, finir en un tour.

### Exercices

| Type | Consigne |
|---|---|
| Valide ou non | Cette combinaison est-elle correcte ? |
| Ouverture | Trouve 30 points dans cette main |
| Pose maximale | Pose le plus de tuiles possible |
| Place cette tuile | Trouve comment poser le bleu 8 |
| Libère le joker | Récupère-le et réutilise-le |
| Finis en un tour | Vide ta main |
| Réparation | Remets en ordre une table cassée |
| Meilleur choix | Choisis entre plusieurs coups selon les chances de victoire |
| Probabilités | Quelle tuile a le plus de chances d'arriver ? |
| Mémoire | Quelles tuiles sont déjà sorties ? |
| Finale | Gagne contre le moteur, pioche vide |

Tous sont jouables en **normal**, en **course** (le plus possible en 3 minutes), en **survie** (3 erreurs) et en **zen**.

### Fabrication et correction

- Le moteur crée les exercices à partir de parties entre bots. Il y en a donc autant que voulu, et ils ressemblent à de vraies situations.
- Chacun est vérifié par le solveur avant d'être proposé.
- **Toute réponse qui atteint le résultat optimal est acceptée**, même si elle diffère du corrigé.
- Un lot de 1 000 exercices est livré avec l'application, puis de nouveaux sont créés en arrière-plan.
- La difficulté de départ dépend du plus faible niveau de bot qui réussit l'exercice une fois sur deux, et du nombre d'étapes.

### Adaptation

- Un **Elo d'exercices**, séparé de l'Elo de partie, et un niveau par thème.
- Le choix vise environ 75 % de réussite.
- Les thèmes faibles reviennent plus souvent ; un exercice raté revient après 1, 3, 7 puis 21 jours.
- Trois aides : le thème, la première tuile, la première étape. Chaque aide réduit le gain d'Elo.
- **Séance du jour** : 10 exercices, 3 tirés de tes erreurs, 4 d'un thème faible, 3 variés.
- **Test de niveau** à la première ouverture : 10 exercices pour fixer un niveau de départ. On peut le passer.

## 9. Elo et calibrage

### Elo du joueur

À plusieurs, une partie est traitée comme une série de duels :

```
E(i,j) = 1 / (1 + 10^((Rj − Ri) / 400))
nouveau Ri = Ri + K / (n − 1) × Σ [ S(i,j) − E(i,j) ]
S = 1 si i finit devant j, 0,5 à égalité, 0 sinon
```

- Départ à 1000, ou selon le test de niveau.
- K = 40 pour les 20 premières parties, 20 ensuite, 10 au-dessus de 1800.
- Pendant les 20 premières parties, l'Elo est marqué « provisoire ».
- Le classement final suit les points restants en main.
- Abandon : dernière place. Une partie simplement fermée peut être reprise.
- L'Elo des bots ne bouge pas : ce sont les points de repère.
- Elo séparés : partie à 2, partie à 3 ou 4, exercices.
- **Titres** : Novice, Amateur, Joueur, Confirmé, Expert, Maître, Grand maître.

### Calibrage des bots

`crates/arena` fait jouer les niveaux entre eux sans interface :

1. Chaque donne est jouée plusieurs fois en échangeant les places, pour réduire la chance.
2. L'Elo de chaque niveau est calculé à partir de tous les résultats, puis enregistré dans `levels.json`.
3. **Condition de réussite** : chaque niveau N+2 bat le niveau N de façon statistiquement claire. Sinon, on ajuste les réglages et on recommence.

## 10. Écrans et interface

### Liste des écrans

Accueil, nouvelle partie, table de jeu, fin de partie, bilan, analyseur, éditeur de position, entraînement, leçon, exercice, profil et statistiques, historique, succès, règles, réglages, première ouverture.

### Table de jeu

```
Téléphone (paysage conseillé, portrait possible)

┌─────────────────────────────────────────────────────┐
│ Léo niv.8 ▪12   Mia niv.10 ▪7   Pioche 38    ⏱ 0:42 │
├─────────────────────────────────────────────────────┤
│  [R5 R6 R7]    [N9 B9 O9]    [B1 B2 B3 B4]          │
│  [O10 O11 O12 O13]                                  │
├─────────────────────────────────────────────────────┤
│ N1 N2 R4 B7 B8 O3 O3 R11 R12 J                      │
│ [789] [777]   [↶] [Réinitialiser] [Conseil] [Valider]│
└─────────────────────────────────────────────────────┘
```

- **Tout se fait en tirant et en collant**, au doigt comme à la souris (détail ci-dessous). Pas de bouton ni de zone « Nouvelle », pas de mode « couper ».
- **Plateau libre** : on pose ses combinaisons où l'on veut, on dézoome et on se promène (détail ci-dessous).
- Une combinaison invalide est signalée tout de suite par un contour et une icône, avec la raison.
- « Valider » indique ce qui manque : « encore 6 points pour ouvrir ».
- Annuler et rétablir illimités pendant son tour ; réinitialiser remet la table d'origine.
- Tri par couleur, par nombre, ou libre.
- Les tuiles posées ce tour-ci et le dernier coup adverse restent repérables.
- **PC** : clavier (D piocher, Entrée valider, Ctrl+Z annuler, Tab trier, H conseil), survol, fenêtre redimensionnable.

### Gestes sur la table

Demande de l'utilisateur : « Tu le tires et du coup ça le coupe en deux, tu les colles, ça les colle. » La table se comporte comme de vraies tuiles posées devant soi.

**Tirer pour casser.** On appuie sur une tuile et on tire, sans attendre ni sélectionner :

| Geste | Résultat, avec R3 R4 R5 R6 R7 |
|---|---|
| Tirer R5 vers le haut ou le bas | R5 part seul ; il reste R3 R4 et R6 R7 |
| Tirer R5 vers la droite | La suite se coupe en deux : R5 R6 R7 part, R3 R4 reste |
| Tirer R5 vers la gauche | R3 R4 R5 part, R6 R7 reste |
| Tirer une tuile d'un groupe, dans n'importe quel sens | Cette tuile part seule |
| Tirer le bord d'une combinaison | Toute la combinaison se déplace |

Les tuiles qui vont partir se soulèvent dès le début du geste, pour que l'on voie ce que l'on prend. Le sens est fixé au début ; revenir au point de départ annule.

**Approcher pour coller.** On lâche près d'autres tuiles et elles se collent :

- Un aimant montre l'endroit avant que l'on lâche.
- Les tuiles se remettent seules dans le bon ordre, joker compris (`arrangeSet`).
- Deux morceaux incomplets peuvent se coller, même si le résultat n'est pas encore valide (R5 et R6, par exemple).
- Si les tuiles ne vont pas ensemble, l'aimant ne se déclenche pas et elles restent à côté.
- Poser un second R5 au milieu de R3 R4 R5 R6 R7 donne directement R3 R4 R5 et R5 R6 R7.

**Lâcher sur un espace vide** crée une combinaison, à cet endroit précis. Rien d'autre à faire.

**Depuis la main**, c'est pareil : on tire une tuile, ou plusieurs après les avoir touchées. Une tuile posée pendant ce tour peut revenir en main de la même façon ; une tuile déjà sur la table avant le tour ne le peut pas.

Le clavier et « toucher puis toucher la destination » restent possibles pour l'accessibilité, sans jamais être nécessaires.

### Plateau libre

Demande de l'utilisateur : « On peut les placer où on veut sur le plateau et on peut dézoomer et se balader sur le plateau. Ne pas être limité à toujours un truc linéaire. »

- **Placement libre.** Le plateau est une surface en deux dimensions, plus grande que l'écran. Une combinaison reste exactement là où on la lâche. Aucun rangement automatique en lignes.
- **Déplacer** une combinaison entière en la tirant par son bord, même sans rien jouer.
- **Deux doigts : la vue.** Glisser à deux doigts pour se promener, pincer pour zoomer, les deux en même temps. Double toucher sur le fond : voir tout le plateau. Sur PC : molette pour zoomer autour du curseur, clic du milieu ou Espace + glisser pour se promener, flèches au clavier.
- **Un doigt : les tuiles.** Sur une tuile, on la tire. Sur le fond vide, on trace un **lasso** : on entoure les tuiles voulues, elles se sélectionnent, et tirer l'une d'elles les déplace toutes. À la souris, pareil avec le bouton gauche. Toucher le fond vide annule la sélection. L'utilisateur n'est pas sûr que ce soit utile : le faire simplement, à la fin de B2b, puis lui demander après essai.
- **En tirant une tuile près d'un bord**, le plateau défile, pour la poser plus loin.
- **Pas de chevauchement** : si l'on lâche trop près d'une combinaison sans se coller, la nouvelle s'écarte juste assez.
- **Stabilité** : les places sont gardées d'un tour à l'autre et avec la sauvegarde. Le coup d'un bot ne bouge que les combinaisons qu'il modifie ; ses nouvelles combinaisons vont dans un espace vide proche, et la vue les montre si elles sont hors de l'écran.
- **Repères** : un petit plan apparaît dès que des combinaisons sont hors de l'écran, avec un bouton « Tout voir ».
- **Ranger** : un bouton facultatif aligne tout, si l'on veut de l'ordre. Il s'annule.

Les places ne concernent que l'affichage : le moteur les ignore, et l'application les garde par `setId`, qui ne change pas quand une combinaison est modifiée.

### Conseils pendant la partie

Quatre degrés, pour aider sans donner la réponse : « tu peux jouer », puis les tuiles concernées, puis la première étape, puis la solution animée.

### Apparence

- Une identité propre, avec des tuiles très lisibles.
- **Grosse refonte visuelle (B19), demandée par l'utilisateur : « vraiment beaucoup » d'améliorations.** L'apparence actuelle ne lui plaît pas ; elle sert de base de travail, pas de style définitif. À couvrir :
  - tuiles avec matière, relief, ombres et reflets, qui donnent envie de les toucher ;
  - plateau et chevalet avec une vraie texture et une lumière cohérente ;
  - mouvements : tuiles qui se soulèvent, se collent avec un petit choc, glissent lors du coup d'un bot, distribution au début, célébration de la victoire ;
  - accueil, menus, fin de partie, profil et analyseur dessinés comme un vrai jeu, pas comme un formulaire ;
  - avatars des bots, icônes, typographie, écran de lancement et icône de l'application ;
  - thèmes réellement différents, pas seulement des couleurs changées.
  Montrer d'abord des captures de plusieurs directions à l'utilisateur, qui choisit.
- Thèmes clair, sombre et table en bois ; plusieurs dessins de tuiles.
- Sons et vibrations réglables séparément.

### Accessibilité

- **Mode daltonien**, dans les réglages : ajoute un symbole à chaque couleur. **Désactivé par défaut**, à la demande de l'utilisateur. Les quatre couleurs doivent donc être bien distinctes sans lui, et la lecture d'écran annonce toujours la couleur.
- Tuiles agrandissables, zones tactiles de 44 px minimum, animations réductibles.
- Lecture d'écran et parcours clavier complets.
- Français d'abord, puis anglais ; tous les textes sont dans des fichiers de langue.

## 11. Progression et statistiques

- **Statistiques** : victoires par nombre de joueurs et par niveau de bot, courbes d'Elo, précision moyenne, tour moyen d'ouverture, tuiles posées par tour, réussite par thème, coups manqués les plus fréquents.
- **Succès** : une quarantaine, de « Première ouverture » à « Battre le niveau 20 ».
- **Série de jours** avec un jour de repos permis par semaine, sans notification culpabilisante.
- **Rappel quotidien** facultatif, désactivé par défaut.
- **Récompenses** : thèmes et dessins de tuiles. Rien à acheter.
- **Historique** : toutes les parties peuvent être revues, filtrées, mises en favori et exportées.
- **Profils** : plusieurs joueurs sur le même appareil.
- **Sauvegarde** : export et import d'un fichier, pour passer du téléphone au PC.

Aucune donnée ne quitte l'appareil, sauf en ligne : le prénom choisi et les coups passent chiffrés par des relais publics.

## 12. Qualité

| Risque | Protection |
|---|---|
| Règle fausse | Tests de chaque règle, dont tous les cas de joker |
| Tuile perdue ou dupliquée | Test par propriétés : 106 tuiles uniques après chaque action |
| Solveur faux | Comparaison avec un solveur naïf |
| Bot qui triche | Même vue, mains cachées différentes : même coup |
| Partie sans fin | 10 000 parties entre bots doivent se terminer |
| Résultat non reproductible | Même graine, mêmes actions : même partie |
| Écran figé | Calculs hors du fil d'affichage (natif ou Worker), mesure des performances |
| Natif et WebAssembly en désaccord | Mêmes positions, mêmes graines : résultats identiques exigés |
| Affichage cassé | Captures Playwright : petit téléphone, tablette, PC |
| Mise à jour qui casse la sauvegarde | Données versionnées, tests de migration |

Un lot est terminé quand ses tests passent, que les types sont corrects et que le comportement a été vérifié dans l'application.

## 13. Étapes

Chaque étape donne une version utilisable.

| Étape | Résultat visible |
|---|---|
| **0. Fondations** | Projet installable, types communs, moteur factice, pont Rust vérifié sur PC, web et Android |
| **1. Jouer** | Partie complète contre 1 à 3 bots, niveaux 0 à 14, sauvegarde |
| **2. Analyser** | Solveur en conseil, analyseur, éditeur, bilan, niveaux 15 à 20 |
| **3. S'entraîner** | Exercices adaptés, leçons, Elo d'exercices |
| **4. Progresser** | Elo de partie calibré, statistiques, succès, ascension, tournoi, défi du jour |
| **5. Installer** | APK, installateur Windows, PWA, accessibilité, anglais, finitions |

La PWA et les premières versions Windows et Android jouables sont fabriquées dès la fin de l'étape 1, pour tester tôt sur de vrais appareils.

**Après la V1, si tu le souhaites :** lecture d'une vraie table avec l'appareil photo, règle stricte du joker, parties en équipe.

Le découpage en tâches est dans [REPARTITION.md](REPARTITION.md).
