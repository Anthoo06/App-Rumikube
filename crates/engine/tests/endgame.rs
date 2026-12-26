//! La recherche est comparée à une version naïve écrite à part : sans mémoire, sans solveur rapide.

use rumikube_core::*;
use rumikube_engine::endgame::{EndState, Endgame, Verdict};
use rumikube_engine::*;

/// Peut-on ranger toutes ces tuiles ? Essaie toutes les combinaisons contenant la première.
fn fits(tiles: &[TileId]) -> bool {
    let Some((first, rest)) = tiles.split_first() else { return true };
    (0..1u32 << rest.len()).any(|mask| {
        let (mut set, mut left) = (vec![*first], vec![]);
        for (i, tile) in rest.iter().enumerate() {
            if mask >> i & 1 == 1 { set.push(*tile) } else { left.push(*tile) }
        }
        arrange_set(&set).is_some() && fits(&left)
    })
}

fn points(rack: &[TileId]) -> f64 {
    f64::from(rack_points(rack))
}

/// Victoire puis points du joueur 0.
fn naive(table: &[TileId], racks: &[Vec<TileId>; 2], current: usize, passed: bool) -> (f64, f64) {
    let end = |racks: &[Vec<TileId>; 2]| {
        let gap = points(&racks[1]) - points(&racks[0]);
        (
            if gap > 0.0 {
                1.0
            } else if gap < 0.0 {
                0.0
            } else {
                0.5
            },
            gap,
        )
    };
    let mut results = vec![if passed { end(racks) } else { naive(table, racks, 1 - current, true) }];
    for mask in 1..1u32 << racks[current].len() {
        let (mut all, mut left) = (table.to_vec(), vec![]);
        for (i, tile) in racks[current].iter().enumerate() {
            if mask >> i & 1 == 1 { all.push(*tile) } else { left.push(*tile) }
        }
        if fits(&all) {
            let mut next = racks.clone();
            next[current] = left;
            results.push(if next[current].is_empty() {
                end(&next)
            } else {
                naive(&all, &next, 1 - current, false)
            });
        }
    }
    let order = |a: &(f64, f64), b: &(f64, f64)| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1));
    if current == 0 { results.into_iter().max_by(order) } else { results.into_iter().min_by(order) }.unwrap()
}

#[test]
fn agrees_with_a_complete_search() {
    let mut lengths = [0; 12];
    for seed in 0..400 {
        let mut rng = Rng::new(seed);
        // Table d'une ou deux combinaisons, mains de tuiles proches.
        let base = parse_position(
            ["v1/R4.R5.R6,K6.B6.O6/-;-/0/0/11", "v1/R4.R5.R6.R7/-;-/0/0/11", "v1/K5.J.O5/-;-/0/0/11"]
                [rng.below(3)],
        )
        .unwrap();
        let table: Vec<TileId> = base.table.iter().flat_map(|s| s.tiles.clone()).collect();
        let near = |t: &TileId| t.kind().face().is_none_or(|(_, n)| (3..=8).contains(&n));
        let mut pool: Vec<TileId> = TileId::all().filter(|t| near(t) && !table.contains(t)).collect();
        rng.shuffle(&mut pool);
        let racks = [0, 1].map(|_| pool.split_off(pool.len() - 1 - rng.below(3)));
        let current = rng.below(2);
        let state = EndState {
            table: Counts::of(&table),
            racks: [Counts::of(&racks[0]), Counts::of(&racks[1])],
            opened: [true; 2],
            current,
            passes: 0,
            opening: Opening { points: 30, run: OpeningRun::None },
        };
        let (verdict, _) = Endgame::new(1_000_000).solve(&state).unwrap();
        assert_eq!((verdict.win, verdict.points), naive(&table, &racks, current, false), "graine {seed}");
        lengths[verdict.turns as usize] += 1;
        // La suite annoncée a bien la longueur et le résultat promis.
        let mut endgame = Endgame::new(1_000_000);
        let line = endgame.best_line(&state, 50).unwrap();
        assert_eq!(line.len(), verdict.turns as usize);
        let mut now = state;
        let mut end: Option<Verdict> = None;
        for played in line {
            match now.play(&played) {
                Ok(next) => now = next,
                Err(v) => end = Some(v),
            }
        }
        assert_eq!(end.map(|v| (v.win, v.points)), Some((verdict.win, verdict.points)));
    }
    assert!(lengths[3..].iter().sum::<i32>() > 40, "finales trop simples : {lengths:?}");
}

#[test]
fn gives_up_when_the_budget_is_spent() {
    let position = parse_position("v1/R4.R5.R6/R3.R7.R8.K5.B5;R2/0/0/11").unwrap();
    let racks =
        position.racks.iter().map(|r| if let Rack::Known(t) = r { Counts::of(t) } else { unreachable!() });
    let racks: Vec<Counts> = racks.collect();
    let state = EndState {
        table: Counts::of(&position.table[0].tiles),
        racks: [racks[0], racks[1]],
        opened: [true; 2],
        current: 0,
        passes: 0,
        opening: Opening { points: 30, run: OpeningRun::None },
    };
    assert!(Endgame::new(5).solve(&state).is_none());
    assert!(Endgame::new(1_000_000).solve(&state).is_some());
}

/// Des bots piochent presque toujours, puis jouent bien une fois la pioche vide : l'analyse annonce un résultat certain, et le tenir jusqu'au bout le confirme.
#[test]
fn analysis_keeps_its_promise() {
    let config = GameConfig::CLASSIC;
    let (mut solver, mut solved, mut empty) = (Solver::new(), 0, 0);
    let mut slowest = 0;
    for seed in 0..8 {
        let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&format!("finale{seed}"), seats, config.clone(), None).unwrap();
        let mut promise: Option<(usize, f64, f64)> = None;
        while state.result.is_none() {
            let me = usize::from(state.current);
            let view = view_for(&state, state.current, vec![]).unwrap();
            let mut mv = bot_move(&mut solver, &view, 6, Persona::Balanced, "g");
            if !state.pool.is_empty() && !state.turn.is_multiple_of(6) {
                mv = EngineMove::Draw;
            }
            if state.pool.is_empty() {
                empty += 1;
                let start = std::time::Instant::now();
                let mut analysis = Analysis::new(&AnalysisInput::Player { view }, 1, &[], 1).unwrap();
                slowest = slowest.max(start.elapsed().as_millis());
                if analysis.done() {
                    let line = analysis.update().lines.remove(0);
                    let e = &line.evaluation;
                    assert!(e.exact && e.margin == 0.0 && e.turns_to_end.is_some());
                    assert!(
                        line.continuation.len() < e.turns_to_end.unwrap() as usize
                            || line.continuation.is_empty()
                    );
                    let mine = (me, e.win_rate[me], e.points[me]);
                    if let Some((who, win, points)) = promise {
                        // Les deux jouent au mieux : la valeur ne bouge plus.
                        let same = if who == me { (win, points) } else { (1.0 - win, -points) };
                        assert_eq!((mine.1, mine.2), (same.0, same.1 + 0.0), "graine {seed}");
                    }
                    promise = Some(mine);
                    mv = line.mv;
                    solved += 1;
                } else {
                    assert!(promise.is_none(), "une position résolue le reste");
                }
            }
            let action = match mv {
                EngineMove::Play { table, .. } => Action::Play { table },
                EngineMove::Draw => Action::Draw,
                EngineMove::Pass => Action::Pass,
            };
            state = apply_action(&state, &action).unwrap().0;
        }
        if let Some((who, _, points)) = promise {
            assert_eq!(state.result.as_ref().unwrap().points[who], points, "graine {seed}");
        }
    }
    println!("{solved} positions résolues sur {empty} sans pioche, {slowest} ms au plus");
    assert!(solved > 0);
}
