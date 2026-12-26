//! Solveur, bots, analyse et exercices.

mod analysis;
mod bots;
mod deal;
pub mod endgame;
mod fast;
mod plan;
mod puzzle;
mod review;
pub mod sim;
mod solver;
mod types;

pub use analysis::{Analysis, CHUNK, draw_luck, tile_odds};
pub use bots::{LEVELS, Skill, Taste, Vision, best_play, bot_move, levels, play_with};
pub use plan::{apply_steps, plan_move};
pub use puzzle::{PuzzleRequest, check_puzzle, generate_puzzle, puzzle_range, puzzles_from_review};
pub use review::{Depth, Review};
pub use solver::{Counts, Habits, Problem, Solution, Solver, Weights, most_tiles};
pub use types::*;
