use rumikube_core::*;
use rumikube_engine::*;

const CONFIG: GameConfig = GameConfig { opening_points: 30, turn_seconds: None, timeout_draw: 1 };
const PERSONAS: [Persona; 5] =
    [Persona::Balanced, Persona::Rusher, Persona::Hoarder, Persona::Architect, Persona::Careful];

fn seats(n: usize) -> Vec<Seat> {
    (0..n).map(|i| Seat::Human { name: i.to_string() }).collect()
}

fn action(mv: EngineMove) -> Action {
    match mv {
        EngineMove::Play { table, .. } => Action::Play { table },
        EngineMove::Draw => Action::Draw,
        EngineMove::Pass => Action::Pass,
    }
}

/// Vue depuis une position, la pioche complétée avec le reste des tuiles.
fn view(table_and_racks: &str) -> PlayerView {
    let used = table_and_racks.split(['/', ',', ';', '.']).filter(|w| *w != "-").count();
    let position = parse_position(&format!("v1/{table_and_racks}/{}/0/11", 106 - used)).unwrap();
    let state = game_from_position(&position, seats(2), CONFIG, "vue").unwrap();
    view_for(&state, 0, vec![]).unwrap()
}

fn played(mv: &EngineMove) -> usize {
    match mv {
        EngineMove::Play { tiles, .. } => tiles.len(),
        _ => 0,
    }
}

#[test]
fn every_level_and_persona_plays_legal_games() {
    let mut solver = Solver::new();
    for level in 0..20 {
        for (i, persona) in PERSONAS.into_iter().enumerate() {
            let players = 2 + (usize::from(level) + i) % 3;
            let mut state = create_game(&format!("{level}{i}"), seats(players), CONFIG, None).unwrap();
            while state.result.is_none() {
                let view = view_for(&state, state.current, vec![]).unwrap();
                let mv = bot_move(&mut solver, &view, level, persona, "g");
                assert_eq!(
                    mv,
                    bot_move(&mut Solver::new(), &view, level, persona, "g"),
                    "coup non reproductible"
                );
                state = apply_action(&state, &action(mv))
                    .unwrap_or_else(|e| panic!("{level} {persona:?} : {e:?}"))
                    .0;
                assert!(state.turn < 1_000);
            }
        }
    }
}

/// Mêmes informations visibles, mains cachées différentes : même coup.
#[test]
fn bots_cannot_cheat() {
    let mut solver = Solver::new();
    for seed in 0..40 {
        let mut state = create_game(&format!("triche{seed}"), seats(3), CONFIG, Some(0)).unwrap();
        for _ in 0..12 {
            let view = view_for(&state, state.current, vec![]).unwrap();
            let mv = bot_move(&mut solver, &view, 19, Persona::Balanced, "g");
            state = apply_action(&state, &action(mv)).unwrap().0;
            if state.result.is_some() {
                break;
            }
        }
        let me = usize::from(state.current);
        let mut other = state.clone();
        let mut hidden: Vec<TileId> = other.pool.clone();
        (0..3).filter(|p| *p != me).for_each(|p| hidden.extend(&state.racks[p]));
        Rng::new(seed).shuffle(&mut hidden);
        for p in (0..3).filter(|p| *p != me) {
            other.racks[p] = hidden.split_off(hidden.len() - state.racks[p].len());
        }
        other.pool = hidden;
        // Le niveau 20 simule : quelques positions suffisent.
        for level in [2, 8, 14, 19, 20].into_iter().take(if seed < 3 { 5 } else { 4 }) {
            let mv = |s: &GameState, solver: &mut Solver| {
                bot_move(solver, &view_for(s, s.current, vec![]).unwrap(), level, Persona::Balanced, "g")
            };
            assert_eq!(mv(&state, &mut solver), mv(&other, &mut solver));
        }
    }
}

#[test]
fn strong_bots_take_the_win() {
    let mut solver = Solver::new();
    // Finir demande de couper la suite rouge et de rejouer le joker.
    let view = view("R3.R4.J.R6.R7,K1.K2.K3/R5.R5.K12.B12;K9.K10");
    for level in 19..LEVELS {
        for persona in PERSONAS {
            let mv = bot_move(&mut solver, &view, level, persona, "g");
            assert_eq!(played(&mv), 4, "{level} {persona:?} : {mv:?}");
        }
    }
    assert_eq!(played(&best_play(&mut solver, &view).unwrap()), 4);
}

#[test]
fn best_play_is_none_when_nothing_fits() {
    assert_eq!(best_play(&mut Solver::new(), &view("R3.R4.R5/K1.K13;K9")), None);
}

/// Avec la table à réorganiser, un débutant voit moins qu'un expert, jamais plus.
#[test]
fn vision_grows_with_the_level() {
    let mut solver = Solver::new();
    let taste = Taste { big_first: false, hold_joker: false, plan_ahead: false };
    let ladder = [
        Vision::RackOnly,
        Vision::Ends,
        Vision::Sets(1),
        Vision::Sets(2),
        Vision::Sets(4),
        Vision::Everything,
    ];
    let mut totals = [0; 6];
    for seed in 0..12 {
        let mut state = create_game(&format!("vision{seed}"), seats(2), CONFIG, None).unwrap();
        // Un tour sur quatre suffit : comparer six visions coûte cher.
        while state.result.is_none() {
            let view = view_for(&state, state.current, vec![]).unwrap();
            let next = action(bot_move(&mut solver, &view, 6, Persona::Balanced, "g"));
            if !state.turn.is_multiple_of(4) {
                state = apply_action(&state, &next).unwrap().0;
                continue;
            }
            let counts = ladder.map(|vision| {
                let skill = Skill { vision, miss: 0.0, taste, deals: 0 };
                played(&play_with(&mut solver, &view, skill, Persona::Rusher, "g"))
            });
            assert!(counts.is_sorted(), "{counts:?}");
            totals.iter_mut().zip(counts).for_each(|(t, c)| *t += c);
            state = apply_action(&state, &action(bot_move(&mut solver, &view, 6, Persona::Balanced, "g")))
                .unwrap()
                .0;
        }
    }
    assert!(totals.windows(2).all(|w| w[0] < w[1]), "{totals:?}");
}

#[test]
fn passes_when_the_pool_is_empty() {
    let mut view = view("R3.R4.R5/K1.K13;K9");
    view.pool_count = 0;
    assert_eq!(bot_move(&mut Solver::new(), &view, 19, Persona::Balanced, "g"), EngineMove::Pass);
}

/// Le niveau 20 simule, donc il est lent : un tour par partie, à différents moments et avec chaque caractère.
#[test]
fn the_simulating_level_plays_legal_moves() {
    let mut solver = Solver::new();
    for (i, persona) in PERSONAS.into_iter().enumerate() {
        let mut state = create_game(&format!("sim{i}"), seats(2 + i % 3), CONFIG, None).unwrap();
        for turn in 0..=12 + 6 * i {
            if state.result.is_some() {
                break;
            }
            let view = view_for(&state, state.current, vec![]).unwrap();
            let level = if turn == 12 + 6 * i { 20 } else { 16 };
            let mv = bot_move(&mut solver, &view, level, persona, "g");
            assert_eq!(mv, bot_move(&mut Solver::new(), &view, level, persona, "g"), "non reproductible");
            state = apply_action(&state, &action(mv)).unwrap().0;
        }
    }
}
