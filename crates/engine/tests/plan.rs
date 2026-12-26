use rumikube_core::*;
use rumikube_engine::*;
use std::collections::HashMap;

/// Table et main écrites ensemble, pour que chaque tuile ait son identifiant.
fn setup(table: &str, rack: &str) -> (Vec<TableSet>, Vec<TileId>) {
    let position = parse_position(&format!("v1/{table}/{rack};-/0/0/11")).unwrap();
    let Rack::Known(rack) = position.racks[0].clone() else { unreachable!() };
    (position.table, rack)
}

fn text(tiles: &[TileId]) -> String {
    let set = TableSet { id: "x".into(), tiles: tiles.to_vec() };
    let racks = vec![Rack::Known(vec![]), Rack::Known(vec![])];
    let position = Position { table: vec![set], racks, pool_count: 0, current: 0, opened: vec![true; 2] };
    format_position(&position).split('/').nth(1).unwrap().into()
}

fn by_id(table: &[TableSet]) -> HashMap<&str, &[TileId]> {
    table.iter().map(|s| (s.id.as_str(), &s.tiles[..])).collect()
}

/// Rend le nombre d'étapes après avoir tout contrôlé.
fn check(table: &[TableSet], played: &[TileId], mv: &EngineMove) -> usize {
    let EngineMove::Play { tiles, table: result, steps } = mv else { panic!("pose attendue") };
    assert_eq!(tiles, played);
    assert!(result.iter().all(|s| check_set(&s.tiles).is_ok()));
    let sorted = |sets: &[TableSet], extra: &[TileId]| {
        let mut all: Vec<TileId> = sets.iter().flat_map(|s| s.tiles.clone()).chain(extra.to_vec()).collect();
        all.sort();
        all
    };
    assert_eq!(sorted(result, &[]), sorted(table, played));
    assert_eq!(by_id(result).len(), result.len(), "identifiants en double");
    // Chaque étape part bien de là où sont les tuiles, puis les étapes donnent la table annoncée.
    let mut now = table.to_vec();
    for step in steps {
        let source = now.iter().find(|s| s.tiles.contains(&step.tiles[0]));
        match &step.from {
            StepSource::Rack => assert!(source.is_none() && step.tiles.iter().all(|t| played.contains(t))),
            StepSource::Set { set_id } => {
                let source = source.unwrap();
                assert_eq!(&source.id, set_id);
                assert!(step.tiles.iter().all(|t| source.tiles.contains(t)));
            }
        }
        now = apply_steps(&now, std::slice::from_ref(step));
    }
    assert_eq!(by_id(&now), by_id(result));
    steps.len()
}

fn plan(table: &str, rack: &str) -> (Vec<String>, usize) {
    let (table, rack) = setup(table, rack);
    let mv = plan_move(&mut Solver::new(), &table, &rack, Opening::NONE).expect("coup possible");
    let steps = check(&table, &rack, &mv);
    let EngineMove::Play { table, .. } = mv else { unreachable!() };
    (table.iter().map(|s| text(&s.tiles)).collect(), steps)
}

#[test]
fn touches_as_little_as_possible() {
    let cases: [(&str, &str, &[&str], usize); 9] = [
        // Rien à déplacer.
        ("R5.R6.R7,K1.K2.K3", "K9.B9.O9", &["R5.R6.R7", "K1.K2.K3", "K9.B9.O9"], 1),
        // Ajouter à un bout, à l'autre.
        ("R5.R6.R7,K1.K2.K3", "R8", &["R5.R6.R7.R8", "K1.K2.K3"], 1),
        ("R5.R6.R7,K1.K2.K3", "R4", &["R4.R5.R6.R7", "K1.K2.K3"], 1),
        ("K9.B9.O9", "R9", &["K9.B9.O9.R9"], 1),
        // Couper une suite en deux.
        ("R3.R4.R5.R6.R7,K1.K2.K3", "R5", &["R3.R4.R5", "K1.K2.K3", "R5.R6.R7"], 2),
        // Prendre une extrémité.
        ("R5.R6.R7.R8,K1.K2.K3", "K8.B8", &["R5.R6.R7", "K1.K2.K3", "R8.K8.B8"], 2),
        // Remplacer un joker et le rejouer.
        ("R5.J.R7,K1.K2.K3", "R6.K8.B8", &["R5.R6.R7", "K1.K2.K3", "J.K8.B8"], 3),
        // Deux suites qui se touchent ne sont pas collées.
        ("R1.R2.R3,R4.R5.R6", "R7", &["R1.R2.R3", "R4.R5.R6.R7"], 1),
        ("", "", &[], 0),
    ];
    for (table, rack, expected, steps) in cases {
        let or_dash = |t: &'static str| if t.is_empty() { "-" } else { t };
        let (mut found, count) = plan(or_dash(table), or_dash(rack));
        let mut expected = expected.to_vec();
        found.sort();
        expected.sort();
        assert_eq!(
            (found, count),
            (expected.iter().map(|s| s.to_string()).collect(), steps),
            "{table} + {rack}"
        );
    }
}

#[test]
fn impossible_moves_are_refused() {
    let (table, rack) = setup("R5.R6.R7", "K9");
    assert_eq!(plan_move(&mut Solver::new(), &table, &rack, Opening::NONE), None);
    // Ouverture : la table ne doit pas servir.
    let (table, rack) = setup("R5.R6.R7", "R8.R9");
    assert_eq!(plan_move(&mut Solver::new(), &table, &rack, GameConfig::CLASSIC.opening()), None);
    let (table, rack) = setup("R5.R6.R7", "K9.B9.O9");
    assert_eq!(plan_move(&mut Solver::new(), &table, &rack, GameConfig::CLASSIC.opening()), None);
}

/// Parties où chacun pose le plus possible : tous les coups sont légaux et leurs étapes exactes.
fn self_play(games: std::ops::Range<u64>) {
    let mut solver = Solver::new();
    let config = GameConfig::CLASSIC;
    let (mut plays, mut steps, mut manipulations) = (0, 0, 0);
    for game in games {
        let seats = (0..2 + game % 3).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&format!("plan{game}"), seats, config.clone(), None).unwrap();
        while state.result.is_none() {
            let player = usize::from(state.current);
            let opened = state.opened[player];
            let rack = state.racks[player].clone();
            let opening = if opened { Opening::NONE } else { GameConfig::CLASSIC.opening() };
            let required =
                if opened { Counts::of(state.table.iter().flat_map(|s| &s.tiles)) } else { Counts::EMPTY };
            let solution = solver.solve(&Problem {
                required,
                optional: Counts::of(&rack),
                weights: &most_tiles(),
                opening,
                habits: None,
            });
            let action = match solution.filter(|s| s.played.total() > 0) {
                Some(solution) => {
                    let mut left = solution.played;
                    let mut take = |t: &TileId| {
                        let count = &mut left.0[usize::from(u8::from(t.kind()))];
                        *count > 0 && {
                            *count -= 1;
                            true
                        }
                    };
                    let played: Vec<TileId> = rack.iter().copied().filter(|t| take(t)).collect();
                    let mv = plan_move(&mut solver, &state.table, &played, opening).unwrap();
                    let count = check(&state.table, &played, &mv);
                    plays += 1;
                    steps += count;
                    let EngineMove::Play { table, steps, .. } = mv else { unreachable!() };
                    manipulations += usize::from(steps.iter().any(|s| s.from != StepSource::Rack));
                    Action::Play { table }
                }
                None if state.pool.is_empty() => Action::Pass,
                None => Action::Draw,
            };
            state = apply_action(&state, &action).unwrap().0;
        }
    }
    println!("{plays} poses, {steps} étapes, {manipulations} avec manipulation");
    assert!(plays > 100 && manipulations > 20);
}

#[test]
fn self_play_a() {
    self_play(0..100);
}

#[test]
fn self_play_b() {
    self_play(100..200);
}
