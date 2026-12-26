use rumikube_core::*;
use rumikube_engine::*;

const CONFIG: GameConfig = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };

fn seats(n: usize) -> Vec<Seat> {
    (0..n).map(|i| Seat::Human { name: i.to_string() }).collect()
}

/// Position dont la pioche est complétée ; `unknown` tuiles sont en mains cachées.
fn position(table_and_racks: &str, unknown: usize, opened: &str) -> AnalysisInput {
    let used =
        table_and_racks.split(['/', ',', ';', '.']).filter(|w| *w != "-" && !w.starts_with('?')).count();
    let text = format!("v1/{table_and_racks}/{}/0/{opened}", 106 - used - unknown);
    AnalysisInput::Position { position: parse_position(&text).unwrap(), config: CONFIG }
}

fn analyse(input: &AnalysisInput, chunks: u32) -> AnalysisUpdate {
    let mut analysis = Analysis::new(input, 3, &[], 1).unwrap();
    analysis.run(chunks, 2);
    analysis.update()
}

fn tiles(line: &Line) -> usize {
    match &line.mv {
        EngineMove::Play { tiles, .. } => tiles.len(),
        _ => 0,
    }
}

fn check(update: &AnalysisUpdate, players: usize) {
    assert!(!update.lines.is_empty());
    assert!(update.lines.is_sorted_by(|a, b| a.evaluation.win_rate[0] >= b.evaluation.win_rate[0]));
    for line in &update.lines {
        let e = &line.evaluation;
        assert_eq!((e.win_rate.len(), e.points.len()), (players, players));
        assert!((e.win_rate.iter().sum::<f64>() - 1.0).abs() < 1e-9, "{e:?}");
        assert!(e.points.iter().sum::<f64>().abs() < 1e-6, "{e:?}");
        assert!(e.win_rate.iter().all(|w| (0.0..=1.0).contains(w)));
        assert!(e.exact || e.margin > 0.0);
        if let EngineMove::Play { table, .. } = &line.mv {
            assert!(table.iter().all(|s| check_set(&s.tiles).is_ok()));
        }
    }
}

#[test]
fn an_immediate_win_comes_first() {
    for input in [
        position("R3.R4.J.R6.R7,K1.K2.K3/R5.R5.K12.B12;?7", 7, "11"),
        position("K1.K2.K3/R10.B10.O10;?5;?9", 14, "000"),
    ] {
        let update = analyse(&input, 2);
        let best = &update.lines[0];
        assert!(best.evaluation.exact);
        assert_eq!((best.evaluation.win_rate[0], best.evaluation.turns_to_end), (1.0, Some(1)));
        assert_eq!(best.reasons, [Reason::WinsNow]);
        check(&update, best.evaluation.win_rate.len());
    }
}

/// L'adversaire n'a plus qu'une tuile, jouable : il faut se débarrasser du joker maintenant.
#[test]
fn sheds_the_joker_when_the_opponent_is_about_to_win() {
    let input = position("K1.K2.K3,B5.B6.B7/J.K13.R1;K4", 0, "11");
    let update = analyse(&input, 5);
    check(&update, 2);
    let best = &update.lines[0];
    assert!(tiles(best) > 0, "{best:?}");
    let draw = Analysis::new(&input, 9, &[], 1)
        .map(|mut a| {
            a.run(5, 1);
            a.update()
        })
        .unwrap();
    let draw = draw.lines.iter().find(|l| l.mv == EngineMove::Draw).unwrap();
    assert!(best.evaluation.points[0] > draw.evaluation.points[0]);
}

#[test]
fn thread_count_does_not_change_the_result() {
    let input = position("R3.R4.R5.R6.R7,K1.K2.K3/R5.K4.B9.O9.K12.B12.R13;?7", 7, "11");
    let run = |threads| {
        let mut analysis = Analysis::new(&input, 3, &[], 7).unwrap();
        analysis.run(3, threads);
        analysis.update()
    };
    assert_eq!(run(1), run(4));
    // Avancer paquet par paquet revient au même.
    let mut analysis = Analysis::new(&input, 3, &[], 7).unwrap();
    (0..3).for_each(|_| analysis.run(1, 3));
    assert_eq!(analysis.update(), run(1));
}

#[test]
fn hidden_racks_do_not_leak() {
    let mut state = create_game("fuite", seats(2), CONFIG, Some(0)).unwrap();
    let mut history = vec![];
    for _ in 0..6 {
        let (next, events) = apply_action(&state, &Action::Draw).unwrap();
        state = next;
        history.extend(events);
    }
    let run = |state: &GameState| {
        let view = view_for(state, 0, history.clone()).unwrap();
        analyse(&AnalysisInput::Player { view }, 2)
    };
    let mut other = state.clone();
    std::mem::swap(&mut other.racks[1][0], &mut other.pool[3]);
    assert_eq!(run(&state), run(&other));
    check(&run(&state), 2);
    check(&analyse(&AnalysisInput::Open { state }, 2), 2);
}

#[test]
fn a_requested_move_is_always_evaluated() {
    let input = position("R5.R6.R7,K1.K2.K3/R8.K9.B9.O9.B1;?9", 9, "11");
    let AnalysisInput::Position { position, .. } = &input else { unreachable!() };
    let Rack::Known(rack) = &position.racks[0] else { unreachable!() };
    let mut table = position.table.clone();
    table[0].tiles.push(rack[0]);
    let include = [Action::Play { table: table.clone() }, Action::Draw];
    let mut analysis = Analysis::new(&input, 1, &include, 1).unwrap();
    analysis.run(3, 2);
    let update = analysis.update();
    let mine = update.lines.iter().find(|l| tiles(l) == 1).unwrap();
    let EngineMove::Play { table: shown, steps, .. } = &mine.mv else { unreachable!() };
    assert_eq!((shown, steps.len()), (&table, 1));
    assert!(update.lines.iter().any(|l| l.mv == EngineMove::Draw));

    table[1].tiles.pop();
    assert!(Analysis::new(&input, 1, &[Action::Play { table }], 1).is_err());
    assert!(Analysis::new(&input, 1, &[Action::Resign { player: 0 }], 1).is_err());
}

#[test]
fn inconsistent_positions_are_refused() {
    for (text, opened) in [
        ("v1/R5.R6.R7/K1;?5/96/0/11", "pioche"),
        ("v1/R5.R6/K1;?5/98/0/11", "table"),
        ("v1/-/?5;K1/100/0/11", "main inconnue"),
        ("v1/-/-;?5/101/0/11", "main vide"),
    ] {
        let input = AnalysisInput::Position { position: parse_position(text).unwrap(), config: CONFIG };
        assert!(Analysis::new(&input, 1, &[], 1).is_err(), "{opened}");
    }
}

#[test]
fn odds_are_exact_probabilities() {
    let AnalysisInput::Position { position, .. } = position("R5.R6.R7,K1.K2.K3/R8.R8.K9.B9;?9", 9, "11")
    else {
        unreachable!()
    };
    let state = game_from_position(&position, seats(2), CONFIG, "odds").unwrap();
    let view = view_for(&state, 0, vec![]).unwrap();
    let odds = tile_odds(&mut Solver::new(), &view).unwrap();
    let of = |color, number| &odds[usize::from(u8::from(TileKind::new(color, number)))];
    // Les deux rouge 8 sont chez moi.
    assert_eq!(
        (of(Color::Red, 8).pool, of(Color::Red, 8).players[1], of(Color::Red, 8).players[0]),
        (0.0, 0.0, 1.0)
    );
    // Noir 9 : un exemplaire caché parmi 96, dont 87 en pioche.
    assert!((of(Color::Black, 9).pool - 87.0 / 96.0).abs() < 1e-12);
    assert!((of(Color::Black, 9).players[1] - 9.0 / 96.0).abs() < 1e-12);
    // Orange 9 : deux exemplaires.
    let both_away = (87.0 / 96.0) * (86.0 / 95.0);
    assert!((of(Color::Orange, 9).players[1] - (1.0 - both_away)).abs() < 1e-12);
    // On peut poser rouge 8 ; orange 9 et rouge 9 font un groupe en plus.
    assert!(of(Color::Orange, 9).unlocks && of(Color::Red, 9).unlocks);
    assert!(!of(Color::Blue, 1).unlocks);
}
