//! Types échangés avec l'interface. Ils suivent `docs/CONTRATS.md`, section 3.

use rumikube_core::{
    GameConfig, GameState, PlayerIndex, PlayerView, Position, PublicEvent, RuleError, TableSet, TileId,
    TileKind,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum StepSource {
    Rack,
    Set { set_id: String },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StepTarget {
    pub set_id: String,
    pub index: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MoveStep {
    pub tiles: Vec<TileId>,
    pub from: StepSource,
    pub to: StepTarget,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum EngineMove {
    Play { tiles: Vec<TileId>, table: Vec<TableSet>, steps: Vec<MoveStep> },
    Draw,
    Pass,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Evaluation {
    pub win_rate: Vec<f64>,
    pub points: Vec<f64>,
    pub margin: f64,
    pub exact: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turns_to_end: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "code", rename_all = "kebab-case")]
pub enum Reason {
    WinsNow,
    Opens { points: u32 },
    ShedsPoints { points: u32 },
    KeepsJoker,
    UsesJoker,
    UsefulDraws { kinds: Vec<TileKind>, count: u32 },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    #[serde(rename = "move")]
    pub mv: EngineMove,
    pub evaluation: Evaluation,
    pub reasons: Vec<Reason>,
    pub continuation: Vec<EngineMove>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AnalysisUpdate {
    pub lines: Vec<Line>,
    pub simulations: u32,
    pub done: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum AnalysisInput {
    Player { view: PlayerView },
    Open { state: GameState },
    Position { position: Position, config: GameConfig },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MoveGrade {
    Brilliant,
    Best,
    Good,
    Inaccuracy,
    Mistake,
    Blunder,
    MissedWin,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedTurn {
    pub action_index: u32,
    pub player: PlayerIndex,
    pub played: Line,
    pub best: Line,
    pub loss: f64,
    pub grade: MoveGrade,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameReview {
    pub turns: Vec<ReviewedTurn>,
    pub accuracy: Vec<f64>,
    pub win_rate_curve: Vec<Vec<f64>>,
    pub luck: Vec<f64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PuzzleKind {
    ValidSet,
    Opening,
    MaxPlay,
    PlaceTile,
    FreeJoker,
    Finish,
    Repair,
    BestMove,
    Odds,
    Memory,
    Endgame,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PuzzleTheme {
    Basics,
    Opening,
    Extend,
    SplitRun,
    StealGroup,
    Chain,
    Joker,
    Strategy,
    Counting,
    Endgame,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum PuzzleGoal {
    PlayAtLeast { tiles: u8 },
    OpeningAtLeast { points: u32 },
    Place { tile: TileId },
    ReplayJoker { joker: TileId },
    EmptyRack,
    RepairTable,
    Choice { choices: Vec<PuzzleChoice>, accepted: Vec<u8> },
    WinEndgame,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PuzzleChoice {
    Boolean {
        value: bool,
    },
    Tile {
        kind: TileKind,
    },
    Move {
        #[serde(rename = "move")]
        mv: EngineMove,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Puzzle {
    pub version: u8,
    pub id: String,
    pub kind: PuzzleKind,
    pub themes: Vec<PuzzleTheme>,
    pub rating: f64,
    pub position: Position,
    pub goal: PuzzleGoal,
    pub solution: Vec<EngineMove>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub history: Option<Vec<PublicEvent>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PuzzleAnswer {
    Table { table: Vec<TableSet> },
    Choice { index: u8 },
}

/// `error`, `achieved` et `required` n'existent que pour une réponse fausse.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PuzzleVerdict {
    pub correct: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<RuleError>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub achieved: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub required: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TileOdds {
    pub kind: TileKind,
    pub pool: f64,
    pub players: Vec<f64>,
    pub unlocks: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LevelInfo {
    pub level: u8,
    pub name_key: String,
    pub elo: f64,
    pub calibrated: bool,
}
