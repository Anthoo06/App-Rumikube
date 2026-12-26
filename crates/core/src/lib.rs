//! Règles du jeu. Aucune dépendance à l'interface, à Tauri ou au navigateur.

mod sets;
mod tile;
mod types;

pub use sets::{SetError, SetInfo, SetKind, arrange_set, check_set};
pub use tile::{Color, JOKER_KIND, TILE_COUNT, TileId, TileKind};
pub use types::*;
