//! Temps d'analyse au fil d'une partie : `cargo run --release --example analyse -p rumikube-engine`
use rumikube_core::*;
use rumikube_engine::*;
use std::time::Instant;

fn main() {
    let config = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
    let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
    let mut state = create_game("analyse", seats, config, None).unwrap();
    let (mut solver, mut history) = (Solver::new(), vec![]);
    while state.result.is_none() {
        let view = view_for(&state, state.current, history.clone()).unwrap();
        if state.turn.is_multiple_of(6) {
            let start = Instant::now();
            let mut analysis =
                Analysis::new(&AnalysisInput::Player { view: view.clone() }, 3, &[], 1).unwrap();
            let ready = start.elapsed();
            analysis.run(1, 1);
            let first = start.elapsed();
            analysis.run(9, 4);
            let update = analysis.update();
            let show = |l: &Line| {
                let n = if let EngineMove::Play { tiles, .. } = &l.mv { tiles.len() } else { 0 };
                format!(
                    "{n}t {:.0}%±{:.0}",
                    100.0 * l.evaluation.win_rate[usize::from(view.me)],
                    100.0 * l.evaluation.margin
                )
            };
            println!(
                "tour {:2} : préparation {ready:.0?}, 20 donnes {:.0?} (1 cœur), 200 donnes {:.0?} (4 cœurs) | {}",
                state.turn,
                first - ready,
                start.elapsed(),
                update.lines.iter().map(show).collect::<Vec<_>>().join("  ")
            );
        }
        let action = match bot_move(&mut solver, &view, 19, Persona::Balanced, "g") {
            EngineMove::Play { table, .. } => Action::Play { table },
            EngineMove::Draw => Action::Draw,
            EngineMove::Pass => Action::Pass,
        };
        let (next, events) = apply_action(&state, &action).unwrap();
        state = next;
        history.extend(events);
    }
}
