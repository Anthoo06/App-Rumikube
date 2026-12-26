//! Solveur, bots, analyse et exercices.

mod plan;
mod solver;
mod types;

pub use plan::{apply_steps, plan_move};
pub use solver::{Counts, Habits, Problem, Solution, Solver, Weights, most_tiles};
pub use types::*;
