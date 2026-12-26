//! Parties simulées à toute vitesse. Seul le compte des tuiles est gardé : une fois le joueur ouvert,
//! la disposition de la table ne change rien à ce qu'il peut poser.

use crate::solver::nothing_fits;
use crate::{Counts, Problem, Solver, most_tiles};
use rumikube_core::{JOKER_POINTS, TileKind};

#[derive(Clone, Debug)]
pub struct Sim {
    pub table: Counts,
    pub racks: Vec<Counts>,
    pub opened: Vec<bool>,
    /// On pioche par la fin.
    pub pool: Vec<TileKind>,
    pub current: usize,
    pub passes: usize,
    pub min_points: u8,
}

/// Fin de partie : part de victoire et points de chacun.
#[derive(Clone, Debug, PartialEq)]
pub struct Outcome {
    pub wins: [f64; 4],
    pub points: [f64; 4],
}

pub fn points_of(rack: &Counts) -> u32 {
    let tiles: u32 = (0..52).map(|k| u32::from(rack.0[k]) * (k as u32 % 13 + 1)).sum();
    tiles + u32::from(rack.jokers()) * JOKER_POINTS
}

impl Sim {
    /// Pose ces tuiles, ou pioche (ou passe) si `played` est vide. Rend le résultat si la partie est finie.
    pub fn play(&mut self, played: &Counts) -> Option<Outcome> {
        let me = self.current;
        if played.total() > 0 {
            self.racks[me] -= played;
            self.table += played;
            self.opened[me] = true;
            self.passes = 0;
            if self.racks[me].total() == 0 {
                return Some(self.outcome());
            }
        } else if let Some(kind) = self.pool.pop() {
            self.racks[me].add(kind);
            self.passes = 0;
        } else {
            self.passes += 1;
            if self.passes == self.racks.len() {
                return Some(self.outcome());
            }
        }
        self.current = (me + 1) % self.racks.len();
        None
    }

    fn outcome(&self) -> Outcome {
        let hands: Vec<u32> = self.racks.iter().map(points_of).collect();
        let best = *hands.iter().min().expect("au moins 2 joueurs");
        let winners = hands.iter().filter(|h| **h == best).count() as f64;
        let total: u32 = hands.iter().map(|h| h - best).sum();
        let mut outcome = Outcome { wins: [0.0; 4], points: [0.0; 4] };
        for (p, hand) in hands.iter().enumerate() {
            if *hand == best {
                outcome.wins[p] = 1.0 / winners;
                outcome.points[p] = f64::from(total) / winners;
            } else {
                outcome.points[p] = -f64::from(hand - best);
            }
        }
        outcome
    }

    /// Ce que pose le joueur courant : le plus de tuiles possible.
    pub fn greedy(&self, solver: &mut Solver) -> Counts {
        self.best(solver).0
    }

    /// `greedy`, avec la place des jokers de la table obtenue.
    fn best(&self, solver: &mut Solver) -> (Counts, Vec<TileKind>) {
        let me = self.current;
        let opened = self.opened[me];
        let required = if opened { self.table } else { Counts::EMPTY };
        if nothing_fits(&required, &self.racks[me]) {
            return (Counts::EMPTY, vec![]);
        }
        let problem = Problem {
            required,
            optional: self.racks[me],
            weights: &most_tiles(),
            min_points: if opened { 0 } else { self.min_points },
            habits: None,
        };
        solver.solve(&problem).map_or((Counts::EMPTY, vec![]), |s| (s.played, s.jokers))
    }

    /// Un tour : le joueur pose le plus possible. Les jokers posés sont figés, voir `settled`.
    pub fn step(&mut self, solver: &mut Solver) -> (Counts, Option<Outcome>) {
        let (played, jokers) = self.best(solver);
        let outcome = self.play(&played);
        if played.jokers() > 0 {
            settle(&mut self.table, &jokers);
        }
        (played, outcome)
    }

    /// Joue jusqu'au bout.
    pub fn finish(mut self, solver: &mut Solver) -> Outcome {
        loop {
            if let (_, Some(outcome)) = self.step(solver) {
                return outcome;
            }
        }
    }
}

/// Une table valide où chaque joker est remplacé par la tuile qu'il représente. Un joker libre multiplie
/// le temps du solveur par 4 à 8, et les parties simulées peuvent se passer de le déplacer.
pub fn settled(solver: &mut Solver, mut table: Counts) -> Counts {
    if table.jokers() > 0 {
        let problem = Problem {
            required: table,
            optional: Counts::EMPTY,
            weights: &[0; 53],
            min_points: 0,
            habits: None,
        };
        let solution = solver.solve(&problem).expect("la table est valide");
        settle(&mut table, &solution.jokers);
    }
    table
}

fn settle(table: &mut Counts, jokers: &[TileKind]) {
    jokers.iter().for_each(|kind| table.add(*kind));
    table.0[52] = 0;
}
