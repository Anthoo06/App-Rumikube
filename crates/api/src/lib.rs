//! Point d'entrée unique du moteur : une requête JSON, une réponse JSON.
//! Le natif (Tauri) et le WebAssembly appellent la même fonction `call`.

use rumikube_core::*;
use rumikube_engine::{Analysis, AnalysisInput, Solver, best_play, bot_move, levels, tile_odds};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Deserialize)]
#[serde(tag = "method", content = "params", rename_all = "camelCase")]
enum Request {
    Info,
    CheckSet {
        tiles: Vec<TileId>,
    },
    ArrangeSet {
        tiles: Vec<TileId>,
    },
    #[serde(rename_all = "camelCase")]
    CreateGame {
        seed: String,
        seats: Vec<Seat>,
        config: GameConfig,
        first_player: Option<PlayerIndex>,
    },
    ApplyAction {
        state: GameState,
        action: Action,
    },
    ViewFor {
        state: GameState,
        player: PlayerIndex,
        history: Vec<PublicEvent>,
    },
    #[serde(rename_all = "camelCase")]
    Replay {
        record: GameRecord,
        up_to: Option<usize>,
    },
    FormatPosition {
        position: Position,
    },
    ParsePosition {
        text: String,
    },
    PositionOf {
        view: PlayerView,
    },
    Levels,
    BestPlay {
        view: PlayerView,
    },
    TileOdds {
        view: PlayerView,
    },
    AnalysisStart {
        input: AnalysisInput,
        lines: usize,
        include: Vec<Action>,
    },
    /// Ajoute des paquets de 20 distributions et rend l'analyse à jour.
    AnalysisStep {
        id: u32,
        chunks: u32,
        threads: Option<usize>,
    },
    AnalysisStop {
        id: u32,
    },
    BotMove {
        view: PlayerView,
        level: u8,
        persona: Persona,
        seed: String,
    },
    GameFromPosition {
        position: Position,
        seats: Vec<Seat>,
        config: GameConfig,
        seed: String,
    },
}

/// Analyses en cours. Une étape retire la sienne pendant le calcul, pour ne pas bloquer les autres.
static ANALYSES: Mutex<(u32, Option<HashMap<u32, Analysis>>)> = Mutex::new((0, None));

fn analyses<T>(use_them: impl FnOnce(&mut u32, &mut HashMap<u32, Analysis>) -> T) -> T {
    let mut guard = ANALYSES.lock().unwrap_or_else(|e| e.into_inner());
    let (last, running) = &mut *guard;
    use_them(last, running.get_or_insert_default())
}

/// Réponse : `{"ok": valeur}` ou `{"error": "message"}`. Ne panique pas sur une requête invalide.
pub fn call(request: &str) -> String {
    match serde_json::from_str(request).map_err(|e| e.to_string()).and_then(handle) {
        Ok(value) => json!({ "ok": value }),
        Err(error) => json!({ "error": error }),
    }
    .to_string()
}

fn handle(request: Request) -> Result<Value, String> {
    Ok(match request {
        Request::Info => json!({ "version": env!("CARGO_PKG_VERSION"), "selfTest": self_test() }),
        Request::CheckSet { tiles } => set_check(&tiles),
        Request::ArrangeSet { tiles } => {
            let tiles = arrange_set(&tiles).unwrap_or(tiles);
            json!({ "check": set_check(&tiles), "tiles": tiles })
        }
        Request::CreateGame { seed, seats, config, first_player } => {
            json!(create_game(&seed, seats, config, first_player)?)
        }
        Request::ApplyAction { state, action } => {
            state.validate()?;
            match apply_action(&state, &action) {
                Ok((state, events)) => json!({ "ok": true, "state": state, "events": events }),
                Err(error) => json!({ "ok": false, "error": error }),
            }
        }
        Request::ViewFor { state, player, history } => json!(view_for(&state, player, history)?),
        Request::Replay { record, up_to } => {
            let (state, history) = replay(&record, up_to)?;
            json!({ "state": state, "history": history })
        }
        Request::FormatPosition { position } => json!(format_position(&position)),
        Request::ParsePosition { text } => json!(parse_position(&text)?),
        Request::PositionOf { view } => json!(position_of(&view)),
        Request::Levels => json!(levels()),
        Request::TileOdds { view } => {
            check_view(&view)?;
            json!(tile_odds(&mut Solver::new(), &view)?)
        }
        Request::AnalysisStart { input, lines, include } => {
            let analysis = Analysis::new(&input, lines, &include, 1)?;
            json!(analyses(|last, running| {
                *last += 1;
                running.insert(*last, analysis);
                *last
            }))
        }
        Request::AnalysisStep { id, chunks, threads } => {
            let mut analysis = analyses(|_, running| running.remove(&id)).ok_or("analyse inconnue")?;
            let cores = || std::thread::available_parallelism().map_or(1, |n| n.get());
            analysis.run(chunks, threads.unwrap_or_else(cores));
            let update = analysis.update();
            analyses(|_, running| running.insert(id, analysis));
            json!(update)
        }
        Request::AnalysisStop { id } => json!(analyses(|_, running| running.remove(&id)).is_some()),
        Request::BestPlay { view } => {
            check_view(&view)?;
            json!(best_play(&mut Solver::new(), &view))
        }
        Request::BotMove { view, level, persona, seed } => {
            check_view(&view)?;
            json!(bot_move(&mut Solver::new(), &view, level, persona, &seed))
        }
        Request::GameFromPosition { position, seats, config, seed } => {
            json!(game_from_position(&position, seats, config, &seed)?)
        }
    })
}

/// Une vue abîmée doit donner une erreur, pas un arrêt du moteur.
fn check_view(view: &PlayerView) -> Result<(), String> {
    let players = view.rack_counts.len();
    if !(2..=4).contains(&players) || view.opened.len() != players || usize::from(view.me) >= players {
        return Err("nombre de joueurs incohérent".into());
    }
    let mut tiles: Vec<&TileId> = view.rack.iter().chain(view.table.iter().flat_map(|s| &s.tiles)).collect();
    let total = tiles.len();
    tiles.sort();
    tiles.dedup();
    if tiles.len() != total {
        return Err("une tuile est présente deux fois".into());
    }
    match view.table.iter().find(|s| check_set(&s.tiles).is_err()) {
        Some(set) => Err(format!("la combinaison {} est invalide", set.id)),
        None => Ok(()),
    }
}

fn set_check(tiles: &[TileId]) -> Value {
    match check_set(tiles) {
        Ok(set) => {
            json!({ "ok": true, "kind": set.kind, "points": set.points, "represents": set.represents })
        }
        Err(reason) => json!({ "ok": false, "reason": reason }),
    }
}

/// Empreinte du contrôle de tous les triplets ordonnés de sortes.
/// Elle doit être identique en natif et en WebAssembly.
fn self_test() -> u32 {
    let tiles: Vec<TileId> = (0..=52).map(|k| TileKind::try_from(k).unwrap().tiles()[0]).collect();
    let mut hash: u32 = 0x811c_9dc5;
    for &a in &tiles {
        for &b in &tiles {
            for &c in &tiles {
                let points = check_set(&[a, b, c]).map_or(0, |set| set.points);
                hash = (hash ^ points).wrapping_mul(0x0100_0193);
            }
        }
    }
    hash
}
