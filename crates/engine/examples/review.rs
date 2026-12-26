//! Temps et notes du bilan de parties entre bots : `cargo run --release --example review -p rumikube-engine`
use rumikube_core::*;
use rumikube_engine::*;
use std::time::Instant;

fn main() {
    let config = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
    let seed = std::env::args().nth(1).unwrap_or("a".into());
    let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
    let initial = create_game(&seed, seats, config, None).unwrap();
    let (mut state, mut solver, mut actions) = (initial.clone(), Solver::new(), vec![]);
    while state.result.is_none() {
        let view = view_for(&state, state.current, vec![]).unwrap();
        // Le joueur 0 est fort, le joueur 1 moyen.
        let level = if state.current == 0 { 14 } else { 5 };
        let action = match bot_move(&mut solver, &view, level, Persona::Balanced, "g") {
            EngineMove::Play { table, .. } => Action::Play { table },
            EngineMove::Draw => Action::Draw,
            EngineMove::Pass => Action::Pass,
        };
        state = apply_action(&state, &action).unwrap().0;
        actions.push(action);
    }
    let start = Instant::now();
    let turns = actions.len();
    let mut review =
        Review::new(GameRecord { version: 1, initial, actions }, vec![0, 1], Depth::Quick).unwrap();
    while !review.done() {
        review.step(4).unwrap();
    }
    let review = review.finish();
    println!(
        "{turns} tours en {:.1?}, précision {:.0?}, chance {:.2?}",
        start.elapsed(),
        review.accuracy,
        review.luck
    );
    for turn in review.turns.iter().filter(|t| t.loss > 0.0) {
        let n = |l: &Line| if let EngineMove::Play { tiles, .. } = &l.mv { tiles.len() } else { 0 };
        println!(
            "  tour {} joueur {} : {:?} -{:.0} pts (joué {} tuiles, mieux {})",
            turn.action_index,
            turn.player,
            turn.grade,
            100.0 * turn.loss,
            n(&turn.played),
            n(&turn.best)
        );
    }
}
