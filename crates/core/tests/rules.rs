use rumikube_core::*;

const CONFIG: GameConfig = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 3 };

fn seats(n: usize) -> Vec<Seat> {
    (0..n).map(|i| Seat::Human { name: format!("J{i}") }).collect()
}

/// Partie depuis une position ; la pioche est complétée avec les tuiles restantes.
fn game(table_and_racks: &str, opened: &str) -> GameState {
    let used = table_and_racks.split(['/', ',', ';', '.']).filter(|w| *w != "-").count();
    let text = format!("v1/{table_and_racks}/{}/0/{opened}", 106 - used);
    let position = parse_position(&text).unwrap();
    let players = position.racks.len();
    game_from_position(&position, seats(players), CONFIG, "test").unwrap()
}

/// Table proposée, écrite avec les tuiles que possède la partie.
fn play(state: &GameState, table: &str) -> Action {
    let mut free: Vec<TileId> = state.table.iter().flat_map(|s| s.tiles.clone()).collect();
    free.extend(&state.racks[usize::from(state.current)]);
    let mut take = |word: &str| {
        let kind = parse_position(&format!("v1/{word}/-;-/0/0/00")).unwrap().table[0].tiles[0].kind();
        free.remove(free.iter().position(|t| t.kind() == kind).unwrap_or_else(|| panic!("{word} absent")))
    };
    let sets = table.split(',').enumerate();
    let table = sets
        .map(|(i, set)| TableSet { id: format!("n{i}"), tiles: set.split('.').map(&mut take).collect() })
        .collect();
    Action::Play { table }
}

fn error(state: &GameState, action: &Action) -> RuleError {
    apply_action(state, action).expect_err("coup refusé attendu")
}

fn ok(state: &GameState, action: &Action) -> GameState {
    let before = state.clone();
    let (next, _) = apply_action(state, action).unwrap();
    assert_eq!(*state, before, "l'état reçu a changé");
    next.validate().unwrap();
    next
}

#[test]
fn deal() {
    for players in 2..=4 {
        let state = create_game("graine", seats(players), CONFIG, None).unwrap();
        state.validate().unwrap();
        assert!(state.racks.iter().all(|r| r.len() == 14));
        assert_eq!(state.pool.len(), 106 - 14 * players);
        assert_eq!(state, create_game("graine", seats(players), CONFIG, None).unwrap());
        let forced = create_game("graine", seats(players), CONFIG, Some(1)).unwrap();
        assert_eq!((forced.current, &forced.racks), (1, &state.racks));
    }
    assert!(create_game("x", seats(1), CONFIG, None).is_err());
    assert!(create_game("x", seats(5), CONFIG, None).is_err());
    assert!(create_game("x", seats(2), CONFIG, Some(2)).is_err());
    let first: std::collections::HashSet<_> =
        (0..50).map(|i| create_game(&i.to_string(), seats(4), CONFIG, None).unwrap().current).collect();
    assert_eq!(first.len(), 4);
}

#[test]
fn opening_needs_thirty_points_in_one_turn() {
    let state = game("-/K9.B9.O9.R1.R2.R3.J.K10.B10.O10;K1", "00");
    let low = play(&state, "K9.B9.O9");
    assert_eq!(error(&state, &low), RuleError::OpeningTooLow { points: 27, required: 30 });
    assert!(ok(&state, &play(&state, "K9.B9.O9,R1.R2.R3")).opened[0]);
    assert!(ok(&state, &play(&state, "K10.B10.O10")).opened[0]);
    // Le joker vaut la tuile qu'il représente.
    ok(&state, &play(&state, "K9.B9.O9.J"));
}

#[test]
fn opening_cannot_use_the_table() {
    let state = game("R5.R6.R7,K1.B1.O1/R8.K10.B10.O10;K2", "00");
    assert_eq!(error(&state, &play(&state, "R5.R6.R7.R8,K1.B1.O1")), RuleError::OpeningTouchesTable);
    let both = play(&state, "R5.R6.R7.R8,K1.B1.O1,K10.B10.O10");
    assert_eq!(error(&state, &both), RuleError::OpeningTouchesTable);
    // L'ordre des combinaisons peut changer.
    ok(&state, &play(&state, "K10.B10.O10,K1.B1.O1,R5.R6.R7"));
}

#[test]
fn table_can_be_rearranged_after_opening() {
    let state = game("R5.R6.R7.R8/K8.B8.R4;K2", "11");
    let next = ok(&state, &play(&state, "R4.R5.R6.R7,K8.B8.R8"));
    assert_eq!(next.result.as_ref().unwrap().reason, EndReason::EmptyRack);
    // Le joker récupéré doit être rejoué.
    let state = game("R5.J.R7/R6.K8.B8.K1;K2", "11");
    let Action::Play { mut table } = play(&state, "R5.R6.R7") else { unreachable!() };
    assert_eq!(
        error(&state, &Action::Play { table: table.clone() }),
        RuleError::TableTileMissing { tiles: vec![TileId::try_from(104).unwrap()] }
    );
    let Action::Play { table: full } = play(&state, "R5.R6.R7,K8.B8.J") else { unreachable!() };
    ok(&state, &Action::Play { table: full.clone() });
    table = full;
    table[1].id = "n0".into();
    assert_eq!(error(&state, &Action::Play { table }), RuleError::DuplicateSetId { set_id: "n0".into() });
}

#[test]
fn refuses_impossible_tables() {
    let state = game("R5.R6.R7/R8.K1;K2", "11");
    let set = |tiles: &[u8]| TableSet {
        id: format!("{tiles:?}"),
        tiles: tiles.iter().map(|t| TileId::try_from(*t).unwrap()).collect(),
    };
    let proposed = |sets: &[&[u8]]| Action::Play { table: sets.iter().map(|s| set(s)).collect() };
    let (r5, r8, k1, k2) = (34, 40, 0, 2);
    let base = [r5, 36, 38];
    let t = |id: u8| vec![TileId::try_from(id).unwrap()];
    assert_eq!(error(&state, &proposed(&[&base])), RuleError::NothingPlayed);
    assert_eq!(error(&state, &proposed(&[&base, &[k2]])), RuleError::UnknownTile { tiles: t(k2) });
    assert_eq!(error(&state, &proposed(&[&base, &[r8, r8]])), RuleError::DuplicateTile { tiles: t(r8) });
    assert_eq!(error(&state, &proposed(&[&[36, 38, r8]])), RuleError::TableTileMissing { tiles: t(r5) });
    let invalid = RuleError::InvalidSet { set_id: "[0]".into(), reason: SetError::TooShort };
    assert_eq!(error(&state, &proposed(&[&base, &[k1]])), invalid);
    let empty = RuleError::InvalidSet { set_id: "[]".into(), reason: SetError::TooShort };
    assert_eq!(error(&state, &proposed(&[&[r5, 36, 38, r8], &[]])), empty);
}

#[test]
fn drawing_ends_the_turn() {
    let state = game("-/K1;K2;K3", "000");
    let (next, events) = apply_action(&state, &Action::Draw).unwrap();
    assert_eq!((next.racks[0].len(), next.current, next.turn), (2, 1, 1));
    assert_eq!(events, [PublicEvent::Drew { player: 0, count: 1 }]);
    assert_eq!(error(&state, &Action::Pass), RuleError::PassNotAllowed);
    assert_eq!(ok(&state, &Action::Timeout).racks[0].len(), 4);
}

/// Pioche vide : tout ce qui n'est pas en main est sur la table, en suites complètes et groupes.
fn empty_pool(racks: [Vec<u8>; 3]) -> GameState {
    let mut state = create_game("vide", seats(3), CONFIG, Some(0)).unwrap();
    let racks: Vec<Vec<TileId>> =
        racks.map(|r| r.into_iter().map(|t| TileId::try_from(t).unwrap()).collect()).to_vec();
    let rest = TileId::all().filter(|t| !racks.iter().flatten().any(|r| r == t)).collect();
    state.table = vec![TableSet { id: "reste".into(), tiles: rest }];
    state.pool.clear();
    state.racks = racks;
    state.validate().unwrap();
    state
}

#[test]
fn blocked_game_scores() {
    // K1 K1' = 2 points, K2 = 2 points, joker = 30 points.
    let mut state = empty_pool([vec![0, 1], vec![2], vec![104]]);
    assert_eq!(error(&state, &Action::Draw), RuleError::PoolEmpty);
    state = ok(&state, &Action::Pass);
    state = ok(&state, &Action::Timeout);
    assert_eq!(state.result, None);
    state = ok(&state, &Action::Pass);
    let result = state.result.clone().unwrap();
    assert_eq!(result.reason, EndReason::Blocked);
    assert_eq!(result.ranks, [1, 1, 3]);
    assert_eq!(result.points, [14.0, 14.0, -28.0]);
    assert_eq!(result.rack_points, [2, 2, 30]);
    assert_eq!(error(&state, &Action::Pass), RuleError::GameOver);
    assert_eq!(error(&state, &Action::Resign { player: 0 }), RuleError::GameOver);
}

#[test]
fn resigning_is_last_even_with_the_lightest_rack() {
    let state = empty_pool([vec![24], vec![0], vec![18]]); // 13, 1 et 10 points
    let state = ok(&state, &Action::Resign { player: 1 });
    let result = state.result.unwrap();
    assert_eq!(result.ranks, [2, 3, 1]);
    assert_eq!(result.points, [-3.0, -3.0, 6.0]);
    let state = empty_pool([vec![24], vec![0], vec![18]]);
    assert_eq!(error(&state, &Action::Resign { player: 3 }), RuleError::UnknownPlayer);
}

#[test]
fn views_hide_other_racks_and_the_pool() {
    let a = create_game("vue", seats(3), CONFIG, Some(0)).unwrap();
    let mut b = a.clone();
    std::mem::swap(&mut b.racks[1][0], &mut b.pool[0]);
    assert_eq!(view_for(&a, 0, vec![]), view_for(&b, 0, vec![]));
    assert!(view_for(&a, 3, vec![]).is_err());
}

#[test]
fn positions() {
    for text in
        ["v1/R5.R6.R7,K9.B9.O9/K7.B7.J;?7/38/0/11", "v1/-/-;?14;K1.K1/0/2/010", "v1/R5.K6/J.J;R13/99/1/00"]
    {
        assert_eq!(format_position(&parse_position(text).unwrap()), text);
    }
    for bad in [
        "",
        "v2/-/-;-/0/0/00",
        "v1/-/-;-/0/0",
        "v1/-/-/0/0/0",
        "v1/-/-;-/0/2/00",
        "v1/-/-;-/0/0/0",
        "v1/-/-;-/107/0/00",
        "v1/-/-;-/0/0/0x",
        "v1/R14/-;-/0/0/00",
        "v1/R05/-;-/0/0/00",
        "v1/é5/-;-/0/0/00",
        "v1/R5.R5.R5/-;-/0/0/00",
        "v1/J.J/J;-/0/0/00",
        "v1/R5..R6/-;-/0/0/00",
    ] {
        assert!(parse_position(bad).is_err(), "{bad}");
    }
}

#[test]
fn game_from_a_partial_position() {
    let position = parse_position("v1/R5.R6.R7/K7.B7.J;?7;?5/88/1/110").unwrap();
    let state = game_from_position(&position, seats(3), CONFIG, "a").unwrap();
    assert_eq!(state.racks.iter().map(Vec::len).collect::<Vec<_>>(), [3, 7, 5]);
    assert_eq!((state.current, state.pool.len()), (1, 88));
    let view = view_for(&state, 0, vec![]).unwrap();
    assert_eq!(position_of(&view), position);
    let try_text = |text: &str, n| game_from_position(&parse_position(text).unwrap(), seats(n), CONFIG, "a");
    assert!(try_text("v1/-/K7;?7/97/0/11", 2).is_err()); // 105 tuiles
    assert!(try_text("v1/-/K7;?106/0/0/11", 2).is_err());
    assert!(try_text("v1/R5.R6/K7;?7/96/0/11", 2).is_err());
    assert!(try_text("v1/-/-;?7/99/0/11", 2).is_err());
    assert!(try_text("v1/-/K7;?7/98/0/11", 3).is_err());
}

/// Parties au hasard, avec beaucoup de coups interdits : aucune tuile ne se perd,
/// un refus ne change rien, la partie finit et se rejoue à l'identique.
#[test]
fn random_games_keep_every_tile() {
    let (mut finished, mut accepted, mut refused) = (0, 0, 0);
    for game in 0..300 {
        let mut rng = Rng::new(game);
        let players = 2 + game as usize % 3;
        let config = GameConfig { opening_points: [0, 30][game as usize / 3 % 2], ..CONFIG };
        let initial = create_game(&game.to_string(), seats(players), config, None).unwrap();
        let mut state = initial.clone();
        let mut actions = vec![];
        let mut events = vec![];
        while state.result.is_none() {
            let action = random_action(&state, &mut rng);
            match apply_action(&state, &action) {
                Ok((next, new)) => {
                    next.validate().unwrap();
                    let valid = next.table.iter().all(|s| check_set(&s.tiles).is_ok());
                    assert!(valid, "table invalide acceptée");
                    if matches!(action, Action::Play { .. }) {
                        accepted += 1;
                    }
                    state = next;
                    actions.push(action);
                    events.extend(new);
                }
                Err(_) => refused += 1,
            }
            assert!(actions.len() < 2_000, "partie sans fin");
        }
        finished += 1;
        let result = state.result.as_ref().unwrap();
        assert!(result.points.iter().sum::<f64>().abs() < 1e-9);
        let record = GameRecord { version: 1, initial, actions };
        assert_eq!(replay(&record, None).unwrap(), (state, events));
        assert_eq!(replay(&record, Some(0)).unwrap().0, record.initial);
    }
    assert_eq!(finished, 300);
    assert!(accepted > 1_000 && refused > 1_000, "{accepted} coups, {refused} refus");
}

fn random_action(state: &GameState, rng: &mut Rng) -> Action {
    let rack = &state.racks[usize::from(state.current)];
    if rng.below(12) == 0 {
        return if state.pool.is_empty() { Action::Pass } else { Action::Draw };
    }
    let mut table = state.table.clone();
    // Un triplet valide de la main, trouvé au hasard, ou n'importe quoi.
    for _ in 0..60 {
        let mut hand = rack.clone();
        rng.shuffle(&mut hand);
        hand.truncate(3);
        if let Some(tiles) = arrange_set(&hand) {
            table.push(TableSet { id: format!("t{}", state.turn), tiles });
            break;
        }
    }
    if !table.is_empty() && rng.below(2) == 0 {
        let tile = rack[rng.below(rack.len())];
        let set = rng.below(table.len());
        table[set].tiles.push(tile);
        if let Some(tiles) = arrange_set(&table[set].tiles) {
            table[set].tiles = tiles;
        }
    }
    if table.len() > 1 && rng.below(4) == 0 {
        let (from, to) = (rng.below(table.len()), rng.below(table.len()));
        if let Some(tile) = table[from].tiles.pop() {
            table[to].tiles.push(tile);
        }
    }
    Action::Play { table }
}
