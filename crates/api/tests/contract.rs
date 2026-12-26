//! Les exemples de `packages/bridge/fixtures/contract.json` sont typés côté TypeScript.
//! Ici, chaque exemple doit être lu puis réécrit à l'identique par les types Rust.

use rumikube_core::*;
use rumikube_engine::*;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Map, Value, json};

/// JavaScript ne distingue pas 25 et 25.0.
fn decimals(value: Value) -> Value {
    match value {
        Value::Number(n) => json!(n.as_f64().unwrap()),
        Value::Array(items) => items.into_iter().map(decimals).collect(),
        Value::Object(fields) => fields.into_iter().map(|(k, v)| (k, decimals(v))).collect(),
        other => other,
    }
}

fn round_trip<T: DeserializeOwned + Serialize>(fixtures: &mut Map<String, Value>, name: &str) {
    let examples = fixtures.remove(name).unwrap_or_else(|| panic!("exemples absents : {name}"));
    let examples = examples.as_array().unwrap();
    assert!(!examples.is_empty(), "{name} : aucun exemple");
    for example in examples {
        let value: T =
            serde_json::from_value(example.clone()).unwrap_or_else(|e| panic!("{name} : {e}\n{example}"));
        assert_eq!(decimals(serde_json::to_value(value).unwrap()), decimals(example.clone()), "{name}");
    }
}

#[test]
fn rust_and_typescript_types_agree() {
    let text = include_str!("../../../packages/bridge/fixtures/contract.json");
    let mut fixtures: Map<String, Value> = serde_json::from_str(text).unwrap();
    let f = &mut fixtures;
    round_trip::<GameState>(f, "GameState");
    round_trip::<PlayerView>(f, "PlayerView");
    round_trip::<Action>(f, "Action");
    round_trip::<PublicEvent>(f, "PublicEvent");
    round_trip::<GameResult>(f, "GameResult");
    round_trip::<RuleError>(f, "RuleError");
    round_trip::<GameRecord>(f, "GameRecord");
    round_trip::<Position>(f, "Position");
    round_trip::<EngineMove>(f, "EngineMove");
    round_trip::<AnalysisUpdate>(f, "AnalysisUpdate");
    round_trip::<AnalysisInput>(f, "AnalysisInput");
    round_trip::<GameReview>(f, "GameReview");
    round_trip::<Puzzle>(f, "Puzzle");
    round_trip::<PuzzleAnswer>(f, "PuzzleAnswer");
    round_trip::<PuzzleVerdict>(f, "PuzzleVerdict");
    round_trip::<TileOdds>(f, "TileOdds");
    round_trip::<LevelInfo>(f, "LevelInfo");
    assert!(f.is_empty(), "exemples sans contrôle Rust : {:?}", f.keys().collect::<Vec<_>>());
}

fn call(request: Value) -> Value {
    serde_json::from_str(&rumikube_api::call(&request.to_string())).unwrap()
}

#[test]
fn answers_a_set_check() {
    let answer = call(json!({ "method": "checkSet", "params": { "tiles": [34, 36, 104] } }));
    assert_eq!(
        answer,
        json!({ "ok": { "ok": true, "kind": "run", "points": 18, "represents": [17, 18, 19] } })
    );
    let answer = call(json!({ "method": "checkSet", "params": { "tiles": [34] } }));
    assert_eq!(answer, json!({ "ok": { "ok": false, "reason": "too-short" } }));
}

#[test]
fn bad_requests_return_an_error() {
    for request in [
        json!({ "method": "nope" }),
        json!({ "method": "checkSet", "params": { "tiles": [106] } }),
        json!({ "method": "checkSet", "params": { "tiles": [-1] } }),
        json!(null),
    ] {
        assert!(call(request.clone())["error"].is_string(), "{request}");
    }
    assert!(rumikube_api::call("pas du json").contains("error"));
}

/// La même valeur est vérifiée côté WebAssembly dans `packages/bridge/test/core.test.ts`.
#[test]
fn self_test_fingerprint() {
    let expected: u32 =
        include_str!("../../../packages/bridge/fixtures/self-test.txt").trim().parse().unwrap();
    assert_eq!(call(json!({ "method": "info" }))["ok"]["selfTest"], expected);
}

#[test]
fn older_games_keep_their_rules() {
    let config: rumikube_core::GameConfig =
        serde_json::from_str(r#"{"openingPoints":30,"turnSeconds":null,"timeoutDraw":1}"#).unwrap();
    assert_eq!(config, rumikube_core::GameConfig::CLASSIC);
}
