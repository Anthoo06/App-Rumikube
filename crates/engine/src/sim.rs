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
        let me = self.current;
        let opened = self.opened[me];
        let required = if opened { self.table } else { Counts::EMPTY };
        if nothing_fits(&required, &self.racks[me]) {
            return Counts::EMPTY;
        }
        let problem = Problem {
            required,
            optional: self.racks[me],
            weights: &most_tiles(),
            min_points: if opened { 0 } else { self.min_points },
            habits: None,
        };
        solver.solve(&problem).map_or(Counts::EMPTY, |s| s.played)
    }

    /// Joue jusqu'au bout.
    pub fn finish(mut self, solver: &mut Solver) -> Outcome {
        loop {
            let played = self.greedy(solver);
            if let Some(outcome) = self.play(&played) {
                return outcome;
            }
        }
    }
}
