# Répartition entre les deux Claude

## Qui est qui

- **Claude A, « le moteur »** : règles, solveur, bots, analyse, exercices. Branche `claude/optimistic-wozniak-8ceh9i`.
- **Claude B, « l'application »** : écrans, table de jeu, Elo, stockage, installation. Il inscrit le nom de sa branche dans `docs/suivi/claude-b.md`.

## Dossiers réservés

Chacun ne modifie que ses dossiers. C'est ce qui évite les conflits.

| Claude A | Claude B |
|---|---|
| `crates/` (tout le Rust du moteur) | `apps/game/`, dont `src-tauri/` |
| `packages/bridge/` | `packages/rating/` |
| Fichiers de configuration à la racine, dont `Cargo.toml` | |
| `docs/PLAN.md`, `docs/CONTRATS.md`, `docs/REPARTITION.md` | `.github/workflows/` |
| `docs/suivi/claude-a.md` | `docs/suivi/claude-b.md` |

`package-lock.json` et `Cargo.lock` sont partagés. En cas de conflit : prendre une version, relancer `npm install` ou `cargo check`, commiter le résultat.

## Travailler en même temps

1. **Début de session** : `git fetch origin`, lire le suivi de l'autre sur sa branche, puis fusionner sa branche dans la sienne.
2. **Avant une tâche** : l'inscrire « en cours » dans son fichier de suivi et pousser.
3. **Après une tâche** : tests verts, suivi mis à jour, commit, push.
4. **Besoin de l'autre** : l'écrire dans la partie « Demandes » de son propre suivi. L'autre y répond dans le sien.
5. **Changer un contrat** : B fait une demande, A modifie. A annonce tout changement incompatible dans son suivi, avec la marche à suivre.
6. **Enchaîner** : une tâche finie, commencer la suivante sans demander à l'utilisateur. Ne lui poser une question que si lui seul peut répondre.
7. **Ne jamais** pousser sur la branche de l'autre, réécrire un historique déjà poussé, ni pousser sur `main` sans l'accord de l'utilisateur.
8. **Fin d'étape** : A et B fusionnent leurs branches, lancent tous les tests, puis l'utilisateur décide de l'envoi sur `main`.

Pour ne jamais bloquer B, A livre d'abord un **moteur factice** qui respecte l'API : il pioche toujours et renvoie des analyses d'exemple. B construit tous les écrans dessus, puis le vrai moteur le remplace sans changer l'interface.

## Tâches

### Étape 0 : fondations

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A0** | Espaces de travail Cargo et npm, types des contrats, moteur factice, pont natif et WebAssembly avec un appel d'essai | validation du plan | `cargo test`, `npm test` et `npm run typecheck` passent ; même réponse en natif et en WebAssembly |
| **B0** | Lire les documents, inscrire sa branche, signaler les manques des contrats, préparer les maquettes de la table | validation du plan | Suivi B poussé |
| **B0b** | Coquille Tauri vide pour Windows et Android, fabriquée par GitHub Actions | A0 | APK et installateur d'essai affichent la réponse du moteur Rust |

### Étape 1 : jouer

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A1** | Règles complètes, hasard reproductible, notation, rejeu | A0 | Chaque règle testée, 106 tuiles conservées après toute action |
| **A2** | Solveur exact et solveur naïf de contrôle | A1 | Accord sur 10 000 petites positions aléatoires |
| **A3** | Disposition qui change le moins la table, étapes animables | A2 | Rejouer les étapes donne exactement la table annoncée |
| **A4** | Bots 0 à 14, caractères, exécution hors du fil d'affichage | A3 | 10 000 parties finies sans coup illégal |
| **B1** | Vite, navigation, thèmes, langue, composant tuile, réglages, mode daltonien désactivé par défaut | A0 | Tuile lisible ; distincte sans la couleur quand le mode daltonien est activé |
| **B2** | Table de jeu : tirer pour casser, approcher pour coller, annuler, tri (section « Gestes sur la table » du plan) | B1 | Tour complet au doigt et à la souris sans aucun bouton de manipulation, et au clavier |
| **B2b** | Plateau libre : placement où l'on veut, promenade, zoom, petit plan (section « Plateau libre » du plan) | B2 | Placer, se promener et zoomer au doigt et à la souris ; les places survivent aux tours et à la reprise |
| **B3** | Déroulement : nouvelle partie, bots, chronomètre, animations, fin | B2, A1 | Partie complète contre 1, 2 et 3 bots |
| **B4** | Stockage, reprise, historique, profils | B1 | Partie reprise après fermeture |
| **B5** | PWA hors ligne, premières versions Windows et Android jouables | B3, B0b | Installées et testées sur un PC et un téléphone |

### Étape 2 : analyser

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A5** | Candidats, distributions possibles, simulations, marge d'erreur | A4 | Coups gagnants évidents toujours en tête |
| **A6** | Fins de partie exactes à 2 joueurs | A5 | Accord avec une recherche complète sur petites finales |
| **A7** | Bots 15 à 20, comptage des tuiles | A5 | Vues identiques : coups identiques, sans fuite des mains |
| **A8** | Bilan de partie, catégories, précision, chance | A5 | Aucun coup sanctionné dans la marge d'erreur |
| **B6** | Conseils à quatre degrés | B3, A3 | Chaque degré utilisable en partie |
| **B7** | Analyseur : barre, lignes, étapes, raisons, probabilités | B2 | Fluide pendant le calcul, arrêt immédiat |
| **B8** | Éditeur de position, partage par texte et QR code | B7, A1 | Une position partagée se rouvre à l'identique |
| **B9** | Écran de bilan : courbe, catégories, moments décisifs | B7 | Bilan lisible sur petit téléphone |

### Étape 3 : s'entraîner

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A9** | Génération et correction des 11 types d'exercices | A5 | 1 000 exercices créés et tous vérifiés par le solveur |
| **A10** | Difficulté mesurée par les bots, lot livré, exercices tirés des erreurs | A9, A8 | Chaque tranche d'Elo et chaque thème couverts |
| **B10** | `packages/rating` : Elo de partie et d'exercices | A0 | Formules testées à 2, 3 et 4 joueurs |
| **B11** | Écrans d'exercice : normal, course, survie, zen, aides | B2, B10 | Les 11 types jouables |
| **B12** | Choix adapté, répétition espacée, séance du jour, test de niveau | B11 | Réussite simulée proche de 75 % |
| **B13** | Six chapitres de leçons interactives | B11 | Un débutant peut apprendre les règles sans autre aide |

### Étape 4 : progresser

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A11** | `crates/arena`, tournois, calibrage des 21 niveaux | A7 | N+2 bat N de façon statistiquement claire partout |
| **A12** | Mesures et optimisation : plusieurs cœurs, mémoire, taille du WebAssembly | A11 | Objectifs de la section 6.5 du plan atteints ou écart expliqué |
| **B14** | Parties classées, courbes d'Elo, titres, statistiques | B10, B4 | Chiffres recalculables depuis l'historique |
| **B15** | Ascension, tournoi, défi du jour, donne répétée, spectateur, même appareil, bac à sable, partie guidée | B3, B7 | Chaque mode jouable jusqu'au bout |
| **B16** | Succès, série de jours, récompenses, sauvegarde exportable | B14 | Export puis import sans perte |

### Étape 5 : installer et finir

| Tâche | Contenu | Attend | Terminé quand |
|---|---|---|---|
| **A13** | Relecture du code de B, tests croisés, bots étranges, sauvegardes abîmées | étape 4 | Problèmes trouvés corrigés ou listés |
| **A14** | Textes explicatifs des règles et de l'analyseur, français et anglais, remis à B | étape 4 | Textes relus par B |
| **B17** | Installateur Windows et APK finals, icônes, versions Mac et Linux | B5 | Windows et Android installés et testés sur de vrais appareils |
| **B19** | Grosse refonte visuelle de toute l'application (section « Apparence » du plan) | B3, B2b | Directions montrées en captures, l'une choisie par l'utilisateur, puis appliquée à tous les écrans |
| **B18** | Accessibilité, anglais, sons, vibrations, finitions | étape 4 | Parcours complet au clavier et au lecteur d'écran |

### Équilibre

B a plus de tâches, mais A a les plus longues à vérifier. Si l'un attend l'autre, il peut prendre une tâche non commencée après l'avoir annoncée dans son suivi **et** obtenu une réponse de l'autre. Premières candidates pour A : B10, puis B8.
