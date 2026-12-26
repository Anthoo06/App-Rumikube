//! Temps de réflexion du niveau 20, sur un cœur puis sur tous : `cargo run --release --example think -p rumikube-engine`
use rumikube_core::*;
use rumikube_engine::*;
use std::time::Instant;

fn main() {
    let config = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
    let mut solver = Solver::new();
    let (mut one, mut all) = (vec![], vec![]);
    for game in 0..8 {
        let seats = (0..2 + game % 3).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&format!("temps{game}"), seats, config.clone(), None).unwrap();
        while state.result.is_none() {
            let view = view_for(&state, state.current, vec![]).unwrap();
            if state.turn % 9 == 4 {
                let start = Instant::now();
                let alone = play_with(&mut solver, &view, Skill::of_level(20), Persona::Balanced, "g");
                one.push(start.elapsed().as_millis());
                let start = Instant::now();
                assert_eq!(alone, bot_move(&mut solver, &view, 20, Persona::Balanced, "g"));
                all.push(start.elapsed().as_millis());
            }
            let action = match bot_move(&mut solver, &view, 19, Persona::Balanced, "g") {
                EngineMove::Play { table, .. } => Action::Play { table },
                EngineMove::Draw => Action::Draw,
                EngineMove::Pass => Action::Pass,
            };
            state = apply_action(&state, &action).unwrap().0;
        }
    }
    for (name, mut times) in [("un cœur", one), ("tous les cœurs", all)] {
        times.sort();
        let at = |share: usize| times[(times.len() - 1) * share / 100];
        println!("{name} : médiane {} ms, 90 % {} ms, maximum {} ms", at(50), at(90), at(100));
    }
}
