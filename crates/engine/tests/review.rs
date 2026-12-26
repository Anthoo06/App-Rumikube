use rumikube_core::*;
use rumikube_engine::*;

const CONFIG: GameConfig = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };

fn seats(n: usize) -> Vec<Seat> {
    (0..n).map(|i| Seat::Human { name: i.to_string() }).collect()
}

fn review(record: GameRecord, players: Vec<PlayerIndex>) -> GameReview {
    let mut review = Review::new(record, players, Depth::Quick).unwrap();
    while !review.done() {
        review.step(4).unwrap();
    }
    assert_eq!(review.progress(), 1.0);
    review.finish()
}

fn from_position(text: &str, actions: impl Fn(&GameState) -> Vec<Action>) -> GameRecord {
    let position = parse_position(text).unwrap();
    let initial = game_from_position(&position, seats(position.racks.len()), CONFIG, "bilan").unwrap();
    let actions = actions(&initial);
    GameRecord { version: 1, initial, actions }
}

#[test]
fn drawing_instead_of_winning_is_a_missed_win() {
    let record = from_position("v1/K1.K2.K3/R10.B10.O10;?7/93/0/11", |_| vec![Action::Draw]);
    let review = review(record, vec![0]);
    let turn = &review.turns[0];
    assert_eq!((turn.grade, turn.player, turn.action_index), (MoveGrade::MissedWin, 0, 0));
    assert!(turn.loss > 0.2 && review.accuracy[0] < 20.0, "{} {}", turn.loss, review.accuracy[0]);
    assert_eq!(turn.best.reasons, [Reason::WinsNow]);
    assert_eq!(turn.played.mv, EngineMove::Draw);
}

#[test]
fn winning_is_the_best_move() {
    let record = from_position("v1/K1.K2.K3/R10.B10.O10;?7/93/0/11", |state| {
        let mut table = state.table.clone();
        table.push(TableSet { id: "fin".into(), tiles: state.racks[0].clone() });
        vec![Action::Play { table }]
    });
    let review = review(record, vec![0, 1]);
    assert_eq!((review.turns[0].grade, review.turns[0].loss), (MoveGrade::Best, 0.0));
    assert_eq!(review.win_rate_curve, [[1.0, 0.0]]);
    assert_eq!(review.accuracy, [100.0, 100.0]);
}

/// Le milieu d'une partie entre bots.
#[test]
fn the_middle_of_a_game() {
    let mut state = create_game("bilan entier", seats(2), CONFIG, Some(0)).unwrap();
    let (mut solver, mut actions) = (Solver::new(), vec![]);
    let mut initial = state.clone();
    for turn in 0..34 {
        if turn == 24 {
            initial = state.clone();
            actions.clear();
        }
        let view = view_for(&state, state.current, vec![]).unwrap();
        let action = match bot_move(&mut solver, &view, 19, Persona::Balanced, "g") {
            EngineMove::Play { table, .. } => Action::Play { table },
            EngineMove::Draw => Action::Draw,
            EngineMove::Pass => Action::Pass,
        };
        state = apply_action(&state, &action).unwrap().0;
        actions.push(action);
    }
    let review = review(GameRecord { version: 1, initial, actions }, vec![0, 1]);
    assert_eq!((review.turns.len(), review.win_rate_curve.len()), (10, 10));
    for turn in &review.turns {
        assert!((0.0..=1.0).contains(&turn.loss));
        assert_eq!(
            turn.loss == 0.0,
            matches!(turn.grade, MoveGrade::Best | MoveGrade::Brilliant),
            "{turn:?}"
        );
    }
    assert!(review.luck.iter().all(|l| l.abs() <= 1.0));
}

#[test]
fn damaged_records_are_refused() {
    let initial = create_game("x", seats(2), CONFIG, None).unwrap();
    let record = GameRecord { version: 1, initial, actions: vec![Action::Pass] };
    assert!(Review::new(record.clone(), vec![0], Depth::Quick).is_err());
    assert!(Review::new(GameRecord { actions: vec![], ..record }, vec![2], Depth::Quick).is_err());
}

#[test]
fn draw_luck_compares_with_chance() {
    let position = parse_position("v1/K1.K2.K3/R8.B8;?7/94/0/11").unwrap();
    let state = game_from_position(&position, seats(2), CONFIG, "x").unwrap();
    let view = view_for(&state, 0, vec![]).unwrap();
    // Utiles : les deux noir 8, les deux orange 8, les deux noir 4 et les deux jokers, parmi 101 tuiles.
    let (useful, expected) = draw_luck(&mut Solver::new(), &view, TileKind::new(Color::Black, 8)).unwrap();
    assert_eq!((useful, expected), (1.0, 8.0 / 101.0));
    assert_eq!(draw_luck(&mut Solver::new(), &view, TileKind::new(Color::Red, 1)).unwrap().0, 0.0);
}
