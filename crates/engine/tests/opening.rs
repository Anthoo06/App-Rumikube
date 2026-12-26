//! Ouvrir avec une suite obligatoire : comparé à une recherche exhaustive.
use rumikube_core::*;
use rumikube_engine::sim::Sim;
use rumikube_engine::*;

const RUNS: [OpeningRun; 3] = [OpeningRun::Pure, OpeningRun::Any, OpeningRun::None];

/// Une combinaison : tuiles prises, points, et suite franche ou non.
type Set = (Counts, u32, bool, bool);

fn all_sets(hand: &Counts) -> Vec<Set> {
    let mut found = vec![];
    let mut add = |kinds: Vec<usize>, is_run: bool| {
        for held in 0u32..1 << kinds.len() {
            if held.count_ones() > 2 {
                continue;
            }
            let mut taken = Counts::EMPTY;
            for (i, kind) in kinds.iter().enumerate() {
                taken.0[if held >> i & 1 == 1 { 52 } else { *kind }] += 1;
            }
            if (0..53).all(|k| taken.0[k] <= hand.0[k]) {
                let points = kinds.iter().map(|k| (k % 13) as u32 + 1).sum();
                found.push((taken, points, is_run && held == 0, is_run));
            }
        }
    };
    for number in 0..13 {
        for colors in [0b0111, 0b1011, 0b1101, 0b1110, 0b1111] {
            add((0..4).filter(|c| colors >> c & 1 == 1).map(|c| c * 13 + number).collect(), false);
        }
    }
    for color in 0..4 {
        for length in 3..=5 {
            (0..=13 - length).for_each(|a| add((a..a + length).map(|n| color * 13 + n).collect(), true));
        }
    }
    found
}

/// Le plus de points de solveur que l'on peut poser, en essayant tout.
fn brute(
    sets: &[Set],
    hand: Counts,
    state: (u32, bool, bool),
    weights: &Weights,
    goal: Opening,
) -> Option<i32> {
    let (points, pure, any) = state;
    let done = points >= u32::from(goal.points)
        && match goal.run {
            OpeningRun::Pure => pure,
            OpeningRun::Any => any,
            OpeningRun::None => true,
        };
    let mut best = done.then_some(0);
    for (i, (taken, more, is_pure, is_run)) in sets.iter().enumerate() {
        if (0..53).any(|k| taken.0[k] > hand.0[k]) {
            continue;
        }
        let mut rest = hand;
        rest -= taken;
        let gain: i32 = (0..53).map(|k| weights[k] * i32::from(taken.0[k])).sum();
        let next = (points + more, pure || *is_pure, any || *is_run);
        best = best.max(brute(&sets[i..], rest, next, weights, goal).map(|score| score + gain));
    }
    best
}

#[test]
fn openings_are_optimal() {
    let mut solver = Solver::new();
    let weights = most_tiles();
    let (mut possible, mut refused) = (0, 0);
    for case in 0..1500 {
        let mut rng = Rng::new(case);
        // Des nombres proches : beaucoup de combinaisons possibles.
        let first = rng.below(8);
        let mut hand = Counts::EMPTY;
        for _ in 0..8 + rng.below(6) {
            let kind = if rng.below(9) == 0 { 52 } else { rng.below(4) * 13 + first + rng.below(6) };
            if hand.0[kind] < 2 {
                hand.0[kind] += 1;
            }
        }
        let sets = all_sets(&hand);
        for run in RUNS {
            let opening = Opening { points: [0, 30, 50][rng.below(3)], run };
            let problem =
                Problem { required: Counts::EMPTY, optional: hand, weights: &weights, opening, habits: None };
            let expected = brute(&sets, hand, (0, false, false), &weights, opening);
            assert_eq!(solver.solve(&problem).map(|s| s.score), expected, "cas {case} {opening:?}");
            assert_eq!(solver.best_score(&problem), expected, "cas {case} {opening:?}");
            if let Some(solution) = solver.solve(&problem) {
                possible += 1;
                // Exactement ces tuiles, sans tuile facultative.
                let exact = Problem { required: solution.played, optional: Counts::EMPTY, ..problem };
                assert!(solver.exists(&exact), "cas {case} {opening:?}");
            } else {
                refused += 1;
            }
        }
    }
    assert!(possible > 1000 && refused > 300, "{possible} {refused}");
}

/// Des parties entières : chaque coup des bots et de l'analyse respecte les règles.
#[test]
fn bots_follow_every_rule() {
    let mut solver = Solver::new();
    let (mut opened, mut after_draw) = (0, 0);
    for game in 0..36usize {
        let config = GameConfig {
            opening_points: [0, 30, 50][game / 3 % 3],
            opening_run: RUNS[game % 3],
            play_after_draw: game % 4 != 0,
            ..GameConfig::CLASSIC
        };
        let seats = (0..2 + game % 3).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&format!("règles{game}"), seats, config, None).unwrap();
        let mut history = vec![];
        while state.result.is_none() {
            let view = view_for(&state, state.current, history.clone()).unwrap();
            let me = usize::from(state.current);
            let level = [19, 12, 9][me % 3];
            let mv = bot_move(&mut solver, &view, level, Persona::Balanced, "b");
            if state.turn % 9 == 4 {
                let mut analysis = Analysis::new(&AnalysisInput::Player { view }, 3, &[], 5).unwrap();
                analysis.run(1, 1);
                for line in analysis.update().lines {
                    apply_action(&state, &action_of(line.mv))
                        .unwrap_or_else(|e| panic!("partie {game} : {e:?}"));
                }
            }
            if let EngineMove::Play { .. } = mv {
                opened += u32::from(!state.opened[me]);
                after_draw += u32::from(state.has_drawn);
            }
            let (next, events) =
                apply_action(&state, &action_of(mv)).unwrap_or_else(|e| panic!("partie {game} : {e:?}"));
            state = next;
            history.extend(events);
        }
    }
    assert!(opened > 40 && after_draw > 60, "{opened} {after_draw}");
}

fn action_of(mv: EngineMove) -> Action {
    match mv {
        EngineMove::Play { table, .. } => Action::Play { table },
        EngineMove::Draw => Action::Draw,
        EngineMove::Pass => Action::Pass,
    }
}

/// La simulation pose la tuile piochée tout de suite, ou finit le tour si elle ne sert à rien.
#[test]
fn simulated_players_play_after_drawing() {
    let kinds =
        |text: &str| Counts::of(&parse_position(&format!("v1/{text}/-;-/0/0/00")).unwrap().table[0].tiles);
    let sim = |drawn: &str| Sim {
        table: kinds("K1.K2.K3"),
        racks: vec![kinds("K5"), kinds("O9")],
        opened: vec![true; 2],
        pool: ["R1", drawn]
            .map(|t| parse_position(&format!("v1/{t}/-;-/0/0/00")).unwrap().table[0].tiles[0].kind())
            .to_vec(),
        current: 0,
        passes: 0,
        opening: Opening::NONE,
        play_after_draw: true,
        has_drawn: false,
    };
    let mut solver = Solver::new();
    let mut lucky = sim("K4");
    assert!(lucky.step(&mut solver).1.is_none());
    assert_eq!((lucky.current, lucky.has_drawn), (0, true));
    let (_, end) = lucky.step(&mut solver);
    assert_eq!(end.expect("main vide").wins[0], 1.0);

    let mut unlucky = sim("B9");
    unlucky.step(&mut solver);
    unlucky.step(&mut solver);
    assert_eq!((unlucky.current, unlucky.has_drawn, unlucky.pool.len()), (1, false, 1));
}
