//! Point d'entrée unique du moteur : une requête JSON, une réponse JSON.
//! Le natif (Tauri) et le WebAssembly appellent la même fonction `call`.

use rumikube_core::{TileId, TileKind, arrange_set, check_set};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(tag = "method", content = "params", rename_all = "camelCase")]
enum Request {
    Info,
    CheckSet { tiles: Vec<TileId> },
    ArrangeSet { tiles: Vec<TileId> },
}

/// Réponse : `{"ok": valeur}` ou `{"error": "message"}`. Ne panique pas sur une requête invalide.
pub fn call(request: &str) -> String {
    match serde_json::from_str(request) {
        Ok(request) => json!({ "ok": handle(request) }),
        Err(error) => json!({ "error": error.to_string() }),
    }
    .to_string()
}

fn handle(request: Request) -> Value {
    match request {
        Request::Info => json!({ "version": env!("CARGO_PKG_VERSION"), "selfTest": self_test() }),
        Request::CheckSet { tiles } => set_check(&tiles),
        Request::ArrangeSet { tiles } => {
            let tiles = arrange_set(&tiles).unwrap_or(tiles);
            json!({ "check": set_check(&tiles), "tiles": tiles })
        }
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
