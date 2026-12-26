//! Solveur, bots, analyse et exercices.

mod bots;
mod plan;
mod solver;
mod types;

pub use bots::{LEVELS, Skill, Taste, Vision, best_play, bot_move, levels, play_with};
pub use plan::{apply_steps, plan_move};
pub use solver::{Counts, Habits, Problem, Solution, Solver, Weights, most_tiles};
pub use types::*;
