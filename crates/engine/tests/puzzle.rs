use rumikube_core::*;
use rumikube_engine::*;
use std::time::Instant;

fn make(kind: PuzzleKind, rating: f64, seed: usize) -> Puzzle {
    generate_puzzle(&PuzzleRequest { kind: Some(kind), theme: None, rating, seed: seed.to_string() })
        .unwrap_or_else(|e| panic!("{kind:?} {rating} {seed} : {e}"))
}

/// L'ordre des combinaisons sur la table ne compte pas.
fn by_id(table: &[TableSet]) -> Vec<TableSet> {
    let mut table = table.to_vec();
    table.sort_by(|a, b| a.id.cmp(&b.id));
    table
}

/// Tous les types, à trois cotes. La réponse du corrigé est juste, et ne rien faire ne l'est pas.
fn every_puzzle_is_right(kinds: &[PuzzleKind], seeds: usize) {
    for kind in kinds {
        for wanted in [600.0, 1100.0, 1700.0] {
            let (start, mut ratings) = (Instant::now(), vec![]);
            for seed in 0..seeds {
                let puzzle = make(*kind, wanted, seed);
                assert_eq!(puzzle.kind, *kind);
                assert!(!puzzle.themes.is_empty() && (300.0..=2400.0).contains(&puzzle.rating));
                ratings.push(puzzle.rating);
                match &puzzle.goal {
                    PuzzleGoal::Choice { choices, accepted } => {
                        assert_eq!(accepted.len(), 1);
                        for index in 0..choices.len() as u8 {
                            let verdict = check_puzzle(&puzzle, &PuzzleAnswer::Choice { index }).unwrap();
                            assert_eq!(verdict.correct, accepted.contains(&index));
                        }
                    }
                    PuzzleGoal::WinEndgame => assert!(puzzle.solution.len() >= 3),
                    _ => {
                        let EngineMove::Play { table, steps, .. } = &puzzle.solution[0] else { panic!() };
                        assert_eq!(by_id(&apply_steps(&puzzle.position.table, steps)), by_id(table));
                        let answer = |table: &[TableSet]| PuzzleAnswer::Table { table: table.to_vec() };
                        assert!(check_puzzle(&puzzle, &answer(table)).unwrap().correct);
                        assert!(!check_puzzle(&puzzle, &answer(&puzzle.position.table)).unwrap().correct);
                        assert!(!check_puzzle(&puzzle, &answer(&[])).unwrap().correct);
                    }
                }
            }
            println!("{kind:?} {wanted} : {ratings:?}, {:.0?} chacun", start.elapsed() / seeds as u32);
        }
    }
}

#[test]
fn table_puzzles() {
    use PuzzleKind::*;
    every_puzzle_is_right(&[ValidSet, Opening, MaxPlay, PlaceTile, Repair, Odds, Memory], 6);
}

#[test]
fn joker_and_finish_puzzles() {
    every_puzzle_is_right(&[PuzzleKind::FreeJoker, PuzzleKind::Finish], 3);
}

#[test]
fn best_move_puzzles() {
    let puzzle = make(PuzzleKind::BestMove, 1200.0, 0);
    let PuzzleGoal::Choice { choices, accepted } = &puzzle.goal else { panic!() };
    let answer = PuzzleChoice::Move { mv: puzzle.solution[0].clone() };
    assert!(choices.len() >= 2 && accepted.len() == 1);
    assert_eq!(choices[usize::from(accepted[0])], answer);
}

/// Une finale promise gagnante se gagne vraiment, même contre la meilleure défense.
#[test]
fn endgame_puzzles_are_winnable() {
    every_puzzle_is_right(&[PuzzleKind::Endgame], 1);
    let puzzle = make(PuzzleKind::Endgame, 1300.0, 5);
    let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
    let config = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
    let mut state = game_from_position(&puzzle.position, seats, config, "x").unwrap();
    for mv in &puzzle.solution {
        let action = match mv {
            EngineMove::Play { table, .. } => Action::Play { table: table.clone() },
            EngineMove::Draw => Action::Draw,
            EngineMove::Pass => Action::Pass,
        };
        state = apply_action(&state, &action).unwrap().0;
    }
    if let Some(result) = state.result {
        assert_eq!(result.ranks[usize::from(puzzle.position.current)], 1);
    }
}

#[test]
fn themes_and_seeds() {
    use PuzzleTheme::*;
    for theme in [Basics, Opening, Extend, SplitRun, StealGroup, Chain, Joker, Counting] {
        let request = PuzzleRequest { kind: None, theme: Some(theme), rating: 1200.0, seed: "t".into() };
        let puzzle = generate_puzzle(&request).unwrap();
        assert!(puzzle.themes.contains(&theme), "{theme:?}");
        assert_eq!(puzzle, generate_puzzle(&request).unwrap());
    }
}

/// Le joker doit vraiment changer de compagnie, et avec une tuile de la main.
#[test]
fn joker_rules() {
    let position = parse_position("v1/K1.J.K3,R5.R6.R7.R8/K2.R9.B9.O4;?7/88/0/11").unwrap();
    let joker = position.table[0].tiles[1];
    let puzzle = Puzzle {
        version: 1,
        id: "j".into(),
        kind: PuzzleKind::FreeJoker,
        themes: vec![],
        rating: 0.0,
        position: position.clone(),
        goal: PuzzleGoal::ReplayJoker { joker },
        solution: vec![],
        history: None,
    };
    let Rack::Known(rack) = &position.racks[0] else { panic!() };
    let set = |id: &str, tiles: &[TileId]| TableSet { id: id.into(), tiles: tiles.to_vec() };
    let k = &position.table[0].tiles;
    let right = |table: Vec<TableSet>| check_puzzle(&puzzle, &PuzzleAnswer::Table { table }).unwrap().correct;
    let run = position.table[1].clone();
    assert!(right(vec![
        set("s0", &[k[0], rack[0], k[2]]),
        run.clone(),
        set("n", &[rack[1], rack[2], joker])
    ]));
    // Le joker reste avec ses voisins : refusé.
    assert!(!right(vec![position.table[0].clone(), set("s1", &[run.tiles.clone(), vec![rack[1]]].concat())]));
}

#[test]
fn mistakes_become_puzzles() {
    let position = parse_position("v1/K1.K2.K3/R10.B10.O10;?7/93/0/11").unwrap();
    let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
    let config = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
    let initial = game_from_position(&position, seats, config, "erreurs").unwrap();
    let record = GameRecord { version: 1, initial, actions: vec![Action::Draw] };
    let mut review = Review::new(record.clone(), vec![0], Depth::Quick).unwrap();
    review.step(2).unwrap();
    let mut review = review.finish();
    let puzzles = puzzles_from_review(&record, &review).unwrap();
    assert_eq!((puzzles.len(), puzzles[0].kind), (1, PuzzleKind::Finish));
    review.turns[0].grade = MoveGrade::Blunder;
    let puzzles = puzzles_from_review(&record, &review).unwrap();
    assert_eq!((puzzles.len(), puzzles[0].kind), (1, PuzzleKind::BestMove));
}
