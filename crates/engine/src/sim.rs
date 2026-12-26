//! Parties simulées à toute vitesse. Seul le compte des tuiles est gardé : une fois le joueur ouvert,
//! la disposition de la table ne change rien à ce qu'il peut poser.

use crate::solver::{is_useless, nothing_fits};
use crate::{Counts, Problem, Solver, Weights, most_tiles};
use rumikube_core::{JOKER_POINTS, Opening, TileKind};

const MOST_TILES: Weights = most_tiles();

#[derive(Clone, Debug)]
pub struct Sim {
    pub table: Counts,
    pub racks: Vec<Counts>,
    pub opened: Vec<bool>,
    /// On pioche par la fin.
    pub pool: Vec<TileKind>,
    pub current: usize,
    pub passes: usize,
    pub opening: Opening,
    pub play_after_draw: bool,
    /// Le joueur courant a déjà pioché : il pose ou finit son tour.
    pub has_drawn: bool,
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
        } else if let Some(kind) = if self.has_drawn { None } else { self.pool.pop() } {
            self.racks[me].add(kind);
            self.passes = 0;
            if self.play_after_draw {
                self.has_drawn = true;
                return None;
            }
        } else if self.pool.is_empty() {
            self.passes += 1;
            if self.passes == self.racks.len() {
                return Some(self.outcome());
            }
        }
        self.has_drawn = false;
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
        self.best(solver, None).0
    }

    /// `greedy`, avec la place des jokers de la table obtenue. `drawn` : la seule tuile nouvelle depuis
    /// que ce joueur n'a rien pu poser sur cette table. S'il peut poser, c'est donc grâce à elle.
    fn best(&self, solver: &mut Solver, drawn: Option<TileKind>) -> (Counts, Vec<TileKind>) {
        const NOTHING: (Counts, Vec<TileKind>) = (Counts::EMPTY, vec![]);
        let me = self.current;
        let opened = self.opened[me];
        let mut required = if opened { self.table } else { Counts::EMPTY };
        let mut optional = self.racks[me];
        let mut forced = Counts::EMPTY;
        if let Some(drawn) = drawn {
            if is_useless(&required, &optional, drawn) {
                return NOTHING;
            }
            forced.add(drawn);
            required += &forced;
            optional -= &forced;
        } else if nothing_fits(&required, &optional) {
            return NOTHING;
        }
        let problem = Problem {
            required,
            optional,
            weights: &MOST_TILES,
            opening: if opened { Opening::NONE } else { self.opening },
            habits: None,
        };
        solver.place(&problem).map_or(NOTHING, |(played, jokers)| {
            forced += &played;
            (forced, jokers)
        })
    }

    /// Un tour : le joueur pose le plus possible. Les jokers posés sont figés, voir `settled`.
    pub fn step(&mut self, solver: &mut Solver) -> (Counts, Option<Outcome>) {
        self.step_with(solver, None)
    }

    fn step_with(&mut self, solver: &mut Solver, drawn: Option<TileKind>) -> (Counts, Option<Outcome>) {
        let (played, jokers) = self.best(solver, drawn);
        let outcome = self.play(&played);
        if played.jokers() > 0 {
            settle(&mut self.table, &jokers);
        }
        (played, outcome)
    }

    /// Joue jusqu'au bout.
    pub fn finish(mut self, solver: &mut Solver) -> Outcome {
        // Joueurs qui n'avaient rien à poser sur la table actuelle, et ce qu'ils ont pioché depuis.
        // Avant l'ouverture la table ne compte pas : on reste bloqué même si elle change.
        let mut stuck: [Option<Option<TileKind>>; 4] = [None; 4];
        loop {
            let me = self.current;
            let next = if self.has_drawn { None } else { self.pool.last().copied() };
            let (played, end) = match stuck[me] {
                Some(None) => (Counts::EMPTY, self.play(&Counts::EMPTY)),
                Some(drawn) => self.step_with(solver, drawn),
                None => self.step_with(solver, None),
            };
            if let Some(outcome) = end {
                return outcome;
            }
            if played.total() == 0 {
                stuck[me] = Some(next);
            } else {
                stuck[me] = None;
                (0..self.racks.len()).filter(|p| self.opened[*p]).for_each(|p| stuck[p] = None);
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
            opening: Opening::NONE,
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
