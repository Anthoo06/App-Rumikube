//! Fabrique le lot d'exercices livré avec l'application, toujours le même :
//! `cargo run --release --example pack -p rumikube-engine > packages/bridge/src/puzzles.json`
//! Avec un nombre, seulement les tant premiers.
use rumikube_engine::PuzzleKind::*;
use rumikube_engine::*;
use std::collections::HashSet;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

/// Nombre d'exercices par type : 1 000 en tout, répartis sur les cotes que le type couvre.
const SHARES: [(PuzzleKind, usize); 11] = [
    (ValidSet, 60),
    (Opening, 90),
    (MaxPlay, 200),
    (PlaceTile, 160),
    (FreeJoker, 90),
    (Finish, 100),
    (Repair, 80),
    (BestMove, 60),
    (Odds, 50),
    (Memory, 50),
    (Endgame, 60),
];

fn main() {
    let limit = std::env::args().nth(1).and_then(|n| n.parse().ok()).unwrap_or(usize::MAX);
    let mut requests: Vec<PuzzleRequest> = SHARES
        .iter()
        .flat_map(|(kind, count)| {
            let (low, high) = puzzle_range(*kind);
            (0..*count).map(move |i| PuzzleRequest {
                kind: Some(*kind),
                theme: None,
                rating: low + (high - low) * i as f64 / (*count - 1) as f64,
                seed: format!("lot{i}"),
            })
        })
        .collect();
    requests.truncate(limit);
    let (next, made) = (AtomicUsize::new(0), Mutex::new(vec![]));
    std::thread::scope(|scope| {
        for _ in 0..std::thread::available_parallelism().map_or(1, |n| n.get()) {
            scope.spawn(|| {
                while let Some(request) = requests.get(next.fetch_add(1, Ordering::Relaxed)) {
                    // Une graine peut ne rien donner : on essaie les suivantes.
                    let puzzle = (0..5).find_map(|n| {
                        let seed =
                            if n == 0 { request.seed.clone() } else { format!("{}.{n}", request.seed) };
                        generate_puzzle(&PuzzleRequest { seed, ..request.clone() }).ok()
                    });
                    made.lock().unwrap().push(puzzle.unwrap_or_else(|| panic!("rien pour {request:?}")));
                }
            });
        }
    });
    let mut puzzles = made.into_inner().unwrap();
    puzzles.sort_by(|a, b| a.rating.total_cmp(&b.rating).then(a.id.cmp(&b.id)));
    let mut seen = HashSet::new();
    puzzles.retain(|p| seen.insert(rumikube_core::format_position(&p.position) + &format!("{:?}", p.goal)));
    let lines: Vec<String> = puzzles.iter().map(|p| serde_json::to_string(p).unwrap()).collect();
    println!("[\n{}\n]", lines.join(",\n"));
    for (kind, _) in SHARES {
        let ratings: Vec<f64> = puzzles.iter().filter(|p| p.kind == kind).map(|p| p.rating).collect();
        let range = (ratings.first(), ratings.last());
        eprintln!("{kind:?} : {} exercices, cotes {range:?}", ratings.len());
    }
}
