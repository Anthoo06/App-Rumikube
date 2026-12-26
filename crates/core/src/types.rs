//! Types échangés avec l'interface. Ils suivent `docs/CONTRATS.md`, section 2.

use crate::{SetError, TileId};
use serde::{Deserialize, Serialize};

/// Numéro de joueur, de 0 à 3.
pub type PlayerIndex = u8;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TableSet {
    pub id: String,
    pub tiles: Vec<TileId>,
}

/// Suite exigée pour ouvrir.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpeningRun {
    /// Sans joker : une tierce franche.
    Pure,
    /// Avec ou sans joker.
    Any,
    #[default]
    None,
}

/// Ce qu'il faut poser pour ouvrir.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Opening {
    pub points: u8,
    pub run: OpeningRun,
}

impl Opening {
    /// Rien à remplir : le joueur a déjà ouvert.
    pub const NONE: Opening = Opening { points: 0, run: OpeningRun::None };

    pub fn is_none(self) -> bool {
        self == Opening::NONE
    }
}

/// Les parties d'avant ces règles n'ont ni `openingRun` ni `playAfterDraw` : elles gardent les leurs.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameConfig {
    pub opening_points: u8,
    pub turn_seconds: Option<u16>,
    pub timeout_draw: u8,
    #[serde(default)]
    pub opening_run: OpeningRun,
    /// Après avoir pioché, on peut encore poser pendant le même tour.
    #[serde(default)]
    pub play_after_draw: bool,
}

impl GameConfig {
    /// 30 points, sans tierce obligatoire ni pose après la pioche.
    pub const CLASSIC: GameConfig = GameConfig {
        opening_points: 30,
        turn_seconds: None,
        timeout_draw: 1,
        opening_run: OpeningRun::None,
        play_after_draw: false,
    };

    pub fn opening(&self) -> Opening {
        Opening { points: self.opening_points, run: self.opening_run }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Persona {
    Balanced,
    Rusher,
    Hoarder,
    Architect,
    Careful,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Seat {
    Human { name: String },
    Bot { name: String, level: u8, persona: Persona },
}

/// État complet, mains et pioche comprises. Ne jamais le donner à un bot.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameState {
    pub version: u8,
    pub seed: String,
    pub config: GameConfig,
    pub seats: Vec<Seat>,
    pub racks: Vec<Vec<TileId>>,
    pub opened: Vec<bool>,
    pub table: Vec<TableSet>,
    pub pool: Vec<TileId>,
    pub current: PlayerIndex,
    pub turn: u32,
    pub consecutive_passes: u8,
    /// Le joueur courant a déjà pioché et peut encore poser.
    #[serde(default)]
    pub has_drawn: bool,
    pub result: Option<GameResult>,
}

/// Ce qu'un joueur a le droit de voir. Seule entrée possible pour un bot.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerView {
    pub config: GameConfig,
    pub me: PlayerIndex,
    pub current: PlayerIndex,
    pub rack: Vec<TileId>,
    pub table: Vec<TableSet>,
    pub rack_counts: Vec<u8>,
    pub opened: Vec<bool>,
    pub pool_count: u8,
    pub turn: u32,
    pub consecutive_passes: u8,
    #[serde(default)]
    pub has_drawn: bool,
    pub history: Vec<PublicEvent>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Action {
    Play { table: Vec<TableSet> },
    Draw,
    Pass,
    Timeout,
    Resign { player: PlayerIndex },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PublicEvent {
    Played { player: PlayerIndex, tiles: Vec<TileId>, table: Vec<TableSet> },
    Drew { player: PlayerIndex, count: u8 },
    Passed { player: PlayerIndex },
    Resigned { player: PlayerIndex },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum EndReason {
    EmptyRack,
    Blocked,
    Resign,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameResult {
    pub reason: EndReason,
    pub ranks: Vec<u8>,
    pub points: Vec<f64>,
    pub rack_points: Vec<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "code", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum RuleError {
    GameOver,
    NothingPlayed,
    InvalidSet {
        set_id: String,
        reason: SetError,
    },
    TableTileMissing {
        tiles: Vec<TileId>,
    },
    UnknownTile {
        tiles: Vec<TileId>,
    },
    DuplicateTile {
        tiles: Vec<TileId>,
    },
    DuplicateSetId {
        set_id: String,
    },
    UnknownPlayer,
    OpeningTooLow {
        points: u32,
        required: u32,
    },
    /// Il manque une suite ; `pure` : sans joker.
    OpeningNeedsRun {
        pure: bool,
    },
    OpeningTouchesTable,
    PoolEmpty,
    AlreadyDrawn,
    PassNotAllowed,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GameRecord {
    pub version: u8,
    pub initial: GameState,
    pub actions: Vec<Action>,
}

/// Une main connue, ou seulement son nombre de tuiles.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Rack {
    Known(Vec<TileId>),
    Unknown { unknown: u8 },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub table: Vec<TableSet>,
    pub racks: Vec<Rack>,
    pub pool_count: u8,
    pub current: PlayerIndex,
    pub opened: Vec<bool>,
}
