//! Solveur, bots, analyse et exercices.

mod analysis;
mod bots;
mod deal;
mod plan;
pub mod sim;
mod solver;
mod types;

pub use analysis::{Analysis, tile_odds};
pub use bots::{LEVELS, Skill, Taste, Vision, best_play, bot_move, levels, play_with};
pub use plan::{apply_steps, plan_move};
pub use solver::{Counts, Habits, Problem, Solution, Solver, Weights, most_tiles};
pub use types::*;
