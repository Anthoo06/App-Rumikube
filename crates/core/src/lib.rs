//! Règles du jeu. Aucune dépendance à l'interface, à Tauri ou au navigateur.

mod game;
mod position;
mod rng;
mod sets;
mod tile;
mod types;

pub use game::{HAND_SIZE, JOKER_POINTS, apply_action, create_game, rack_points, replay, view_for};
pub use position::{format_position, game_from_position, parse_position, position_of};
pub use rng::Rng;
pub use sets::{SetError, SetInfo, SetKind, arrange_set, check_set};
pub use tile::{Color, JOKER_KIND, TILE_COUNT, TileId, TileKind};
pub use types::*;
