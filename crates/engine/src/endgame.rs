//! Fins de partie exactes : à 2 joueurs, pioche vide, toutes les tuiles sont connues.
//!
//! Chaque pose vide un peu une main et deux passes de suite finissent la partie : l'arbre est fini.
//! On l'explore en entier, ou l'on renonce si le budget est dépassé.

use crate::sim::points_of;
use crate::solver::nothing_fits;
use crate::{Counts, Problem, Solver};
use std::cmp::Ordering;
use std::collections::HashMap;

/// Au-delà, le nombre de poses à essayer explose.
const MAX_USABLE: u32 = 14;
/// Coût d'un coup exploré, dans la même unité que `Solver::work`.
const MOVE_COST: u32 = 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct EndState {
    pub table: Counts,
    /// Main du joueur 0 et du joueur 1.
    pub racks: [Counts; 2],
    pub opened: [bool; 2],
    pub current: usize,
    pub passes: u8,
    pub opening_points: u8,
}

/// Résultat certain avec le meilleur jeu des deux côtés, vu par le joueur 0.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Verdict {
    /// 1 gagné, 0,5 nul, 0 perdu.
    pub win: f64,
    pub points: f64,
    /// Tours restants, passes comprises.
    pub turns: u32,
}

/// Ce que vaut un résultat gardé en mémoire, après une coupe.
#[derive(Clone, Copy)]
enum Bound {
    Exact,
    AtLeast,
    AtMost,
}

pub struct Endgame {
    solver: Solver,
    known: HashMap<EndState, (Verdict, Counts, Bound)>,
    /// Poses possibles selon la table, la main et l'ouverture.
    playable: HashMap<(Counts, Counts, bool), Vec<Counts>>,
    budget: u32,
}

impl Endgame {
    /// `budget` : travail accepté, en états du solveur (`Solver::work`).
    pub fn new(budget: u32) -> Self {
        Endgame { solver: Solver::new(), known: HashMap::new(), playable: HashMap::new(), budget }
    }

    /// Toutes les poses possibles (la première, vide, est de passer) et leur résultat. `None` si c'est trop long.
    pub fn moves(&mut self, state: &EndState) -> Option<Vec<(Counts, Verdict)>> {
        let plays = self.plays(state)?;
        plays
            .into_iter()
            .map(|played| Some((played, self.after(state, &played, f64::NEG_INFINITY, f64::INFINITY)?)))
            .collect()
    }

    /// Meilleure suite depuis cette position, `length` coups au plus.
    pub fn best_line(&mut self, state: &EndState, length: usize) -> Option<Vec<Counts>> {
        let mut state = *state;
        let mut line = vec![];
        while line.len() < length {
            let (_, played) = self.solve(&state)?;
            line.push(played);
            match state.play(&played) {
                Ok(next) => state = next,
                Err(_) => break,
            }
        }
        Some(line)
    }

    pub fn solve(&mut self, state: &EndState) -> Option<(Verdict, Counts)> {
        self.search(state, f64::NEG_INFINITY, f64::INFINITY)
    }

    /// Alpha-bêta sur les points. On ne coupe que si c'est strictement hors de la fenêtre :
    /// les égalités sont explorées, donc le nombre de tours reste exact.
    fn search(&mut self, state: &EndState, mut alpha: f64, mut beta: f64) -> Option<(Verdict, Counts)> {
        if let Some((verdict, played, bound)) = self.known.get(state) {
            let enough = match bound {
                Bound::Exact => true,
                Bound::AtLeast => verdict.points > beta,
                Bound::AtMost => verdict.points < alpha,
            };
            if enough {
                return Some((*verdict, *played));
            }
        }
        let window = (alpha, beta);
        let mut best: Option<(Verdict, Counts)> = None;
        // Les grosses poses d'abord : elles coupent plus tôt.
        for played in self.plays(state)?.into_iter().rev() {
            self.budget = self.budget.checked_sub(MOVE_COST)?;
            let verdict = self.after(state, &played, alpha, beta)?;
            if best.as_ref().is_none_or(|(b, _)| better(&verdict, b, state.current) == Ordering::Greater) {
                best = Some((verdict, played));
            }
            let points = best.expect("un coup au moins").0.points;
            if state.current == 0 {
                alpha = alpha.max(points);
            } else {
                beta = beta.min(points);
            }
            if (state.current == 0 && points > window.1) || (state.current == 1 && points < window.0) {
                break;
            }
        }
        let (verdict, played) = best.expect("passer est toujours possible");
        let bound = if verdict.points > window.1 {
            Bound::AtLeast
        } else if verdict.points < window.0 {
            Bound::AtMost
        } else {
            Bound::Exact
        };
        self.known.insert(*state, (verdict, played, bound));
        Some((verdict, played))
    }

    fn after(&mut self, state: &EndState, played: &Counts, alpha: f64, beta: f64) -> Option<Verdict> {
        match state.play(played) {
            Err(end) => Some(end),
            Ok(next) => {
                let (verdict, _) = self.search(&next, alpha, beta)?;
                Some(Verdict { turns: verdict.turns + 1, ..verdict })
            }
        }
    }

    fn plays(&mut self, state: &EndState) -> Option<Vec<Counts>> {
        let me = state.current;
        let rack = state.racks[me];
        let key = (state.table, rack, state.opened[me]);
        if let Some(plays) = self.playable.get(&key) {
            return Some(plays.clone());
        }
        let (required, min_points) =
            if state.opened[me] { (state.table, 0) } else { (Counts::EMPTY, state.opening_points) };
        let mut plays = vec![Counts::EMPTY];
        if nothing_fits(&required, &rack) {
            return Some(plays);
        }
        let usable = crate::solver::usable(&required, &rack);
        if usable.iter().map(|c| u32::from(*c)).sum::<u32>() > MAX_USABLE {
            return None;
        }
        let kinds: Vec<(usize, u8)> = (0..53).filter(|k| usable[*k] > 0).map(|k| (k, usable[k])).collect();
        let mut played = Counts::EMPTY;
        // Compteur : on parcourt tous les nombres d'exemplaires de chaque sorte.
        'all: loop {
            let mut i = 0;
            loop {
                let Some((kind, most)) = kinds.get(i) else { break 'all };
                if played.0[*kind] < *most {
                    played.0[*kind] += 1;
                    break;
                }
                played.0[*kind] = 0;
                i += 1;
            }
            let mut all = required;
            all += &played;
            let problem = Problem {
                required: all,
                optional: Counts::EMPTY,
                weights: &[0; 53],
                min_points,
                habits: None,
            };
            if self.solver.exists(&problem) {
                plays.push(played);
            }
            self.budget = self.budget.checked_sub(self.solver.work())?;
        }
        // La passe reste en tête, le reste du plus petit au plus gros.
        plays.sort_by_key(|p| p.total());
        self.playable.insert(key, plays.clone());
        Some(plays)
    }
}

/// `a` est-il meilleur que `b` pour ce joueur : gagner, puis les points, puis gagner vite ou perdre tard.
pub fn better(a: &Verdict, b: &Verdict, player: usize) -> Ordering {
    let for_zero = a.win.total_cmp(&b.win).then(a.points.total_cmp(&b.points));
    let result = if player == 0 { for_zero } else { for_zero.reverse() };
    let won = if player == 0 { a.win > 0.5 } else { a.win < 0.5 };
    let faster = b.turns.cmp(&a.turns);
    result.then(if won { faster } else { faster.reverse() })
}

impl EndState {
    /// L'état suivant, ou le résultat si la partie est finie.
    pub fn play(&self, played: &Counts) -> Result<EndState, Verdict> {
        let mut next = *self;
        let me = self.current;
        if played.total() > 0 {
            next.racks[me] -= played;
            next.table += played;
            next.opened[me] = true;
            next.passes = 0;
        } else {
            next.passes += 1;
        }
        if next.racks[me].total() == 0 || next.passes == 2 {
            let gap = f64::from(points_of(&next.racks[1])) - f64::from(points_of(&next.racks[0]));
            let win = match gap.total_cmp(&0.0) {
                Ordering::Greater => 1.0,
                Ordering::Equal => 0.5,
                Ordering::Less => 0.0,
            };
            return Err(Verdict { win, points: gap, turns: 1 });
        }
        next.current = 1 - me;
        Ok(next)
    }
}
