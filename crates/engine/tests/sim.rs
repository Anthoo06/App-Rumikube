//! Parties simulées : figer les jokers ne doit jamais rendre une table impossible.
use rumikube_core::*;
use rumikube_engine::sim::{Sim, settled};
use rumikube_engine::*;

const CLASSIC: Opening = Opening { points: 30, run: OpeningRun::None };

#[test]
fn settled_tables_stay_playable() {
    let mut solver = Solver::new();
    let (mut tripled, mut with_joker) = (0, 0);
    for game in 0..400 {
        let mut rng = Rng::new(game);
        let mut pool: Vec<TileKind> = TileId::all().map(|t| t.kind()).collect();
        rng.shuffle(&mut pool);
        let players = 2 + game as usize % 3;
        let racks = (0..players)
            .map(|_| {
                let mut rack = Counts::EMPTY;
                pool.split_off(pool.len() - 14).into_iter().for_each(|k| rack.add(k));
                rack
            })
            .collect();
        let opened = vec![false; players];
        let mut sim = Sim {
            table: Counts::EMPTY,
            racks,
            opened,
            pool,
            current: 0,
            passes: 0,
            opening: CLASSIC,
            play_after_draw: false,
            has_drawn: false,
        };
        // Une seconde table garde ses jokers libres : la figer d'un coup doit aussi marcher.
        let mut free = Counts::EMPTY;
        loop {
            let (played, end) = sim.step(&mut solver);
            assert_eq!(sim.table.jokers(), 0);
            assert!(solver.is_feasible(&sim.table), "partie {game} : table figée impossible");
            free += &played;
            with_joker += usize::from(free.jokers() > 0 && played.total() > 0);
            let at_once = settled(&mut solver, free);
            assert_eq!((at_once.jokers(), at_once.total()), (0, free.total()));
            assert!(solver.is_feasible(&at_once));
            tripled += usize::from(sim.table.0.iter().any(|n| *n > 2));
            // Une table faisable se résout toujours : un échec se verrait comme un joueur qui pioche.
            let whole = Problem {
                required: sim.table,
                optional: Counts::EMPTY,
                weights: &[0; 53],
                opening: Opening::NONE,
                habits: None,
            };
            assert!(solver.solve(&whole).is_some());
            if end.is_some() {
                break;
            }
        }
    }
    assert!(tripled > 0 && with_joker > 0, "le cas à vérifier n'est jamais arrivé");
}

/// Les raccourcis des parties simulées posent toujours aussi bien que le solveur général.
#[test]
fn simulated_plays_are_optimal() {
    let mut solver = Solver::new();
    let weights = most_tiles();
    let value = |played: &Counts| (0..53).map(|k| weights[k] * i32::from(played.0[k])).sum::<i32>();
    let mut compared = 0;
    for game in 0..600 {
        let mut rng = Rng::new(1000 + game);
        let mut pool: Vec<TileKind> = TileId::all().map(|t| t.kind()).collect();
        rng.shuffle(&mut pool);
        let players = 2 + game as usize % 3;
        let racks = (0..players)
            .map(|_| {
                let mut rack = Counts::EMPTY;
                pool.split_off(pool.len() - 14).into_iter().for_each(|k| rack.add(k));
                rack
            })
            .collect();
        let opened = vec![false; players];
        let mut sim = Sim {
            table: Counts::EMPTY,
            racks,
            opened,
            pool,
            current: 0,
            passes: 0,
            opening: CLASSIC,
            play_after_draw: false,
            has_drawn: false,
        };
        loop {
            let me = sim.current;
            let opened = sim.opened[me];
            let problem = Problem {
                required: if opened { sim.table } else { Counts::EMPTY },
                optional: sim.racks[me],
                weights: &weights,
                opening: if opened { Opening::NONE } else { CLASSIC },
                habits: None,
            };
            let best = solver.solve(&problem).map_or(0, |s| s.score);
            let (played, end) = sim.step(&mut solver);
            assert_eq!(value(&played), best, "partie {game}");
            compared += 1;
            if end.is_some() {
                break;
            }
            assert!(solver.is_feasible(&sim.table), "partie {game}");
        }
    }
    assert!(compared > 20_000);
}

/// `place` et `solve` valent toujours autant, avec des jokers libres et des priorités quelconques.
#[test]
fn place_is_as_good_as_solve() {
    let mut solver = Solver::new();
    let mut with_jokers = 0;
    for case in 0..12_000u64 {
        let mut rng = Rng::new(case);
        // Une table valide, faite de combinaisons au hasard, puis une main.
        let mut left = [2u8; 53];
        left[52] = 2;
        let mut table = Counts::EMPTY;
        for _ in 0..rng.below(14) {
            let kinds: Vec<usize> = if rng.below(2) == 0 {
                let (color, first, length) = (rng.below(4), rng.below(11), 3 + rng.below(4));
                (first..(first + length).min(13)).map(|n| color * 13 + n).collect()
            } else {
                let (number, without) = (rng.below(13), rng.below(5));
                (0..4).filter(|c| *c != without).map(|c| c * 13 + number).collect()
            };
            let joker = (rng.below(4) == 0 && left[52] > 0).then(|| rng.below(kinds.len()));
            let tiles: Vec<usize> =
                kinds.iter().enumerate().map(|(i, k)| if joker == Some(i) { 52 } else { *k }).collect();
            if tiles.iter().all(|k| left[*k] > 0) {
                for kind in tiles {
                    left[kind] -= 1;
                    table.0[kind] += 1;
                }
            }
        }
        let mut hand = Counts::EMPTY;
        for _ in 0..1 + rng.below(16) {
            let kind = if rng.below(12) == 0 { 52 } else { rng.below(52) };
            if left[kind] > 0 {
                left[kind] -= 1;
                hand.0[kind] += 1;
            }
        }
        let weights: Weights = match case % 3 {
            0 => most_tiles(),
            1 => std::array::from_fn(|_| rng.below(2000) as i32 - 700),
            _ => std::array::from_fn(|k| if k == case as usize % 53 { 2000 } else { -100 - (k as i32 % 13) }),
        };
        let problem = Problem {
            required: table,
            optional: hand,
            weights: &weights,
            opening: Opening::NONE,
            habits: None,
        };
        let (played, jokers) = solver.place(&problem).expect("la table est valide");
        let value = (0..53).map(|k| weights[k] * i32::from(played.0[k])).sum::<i32>();
        assert_eq!(value, solver.solve(&problem).expect("la table est valide").score, "cas {case}");
        // Les jokers représentent bien les tuiles annoncées.
        let mut all = table;
        all += &played;
        assert_eq!(all.jokers() as usize, jokers.len(), "cas {case}");
        with_jokers += usize::from(!jokers.is_empty());
        all.0[52] = 0;
        jokers.iter().for_each(|k| all.add(*k));
        assert!(solver.is_feasible(&all), "cas {case}");
        assert!((0..53).all(|k| played.0[k] <= hand.0[k]));
    }
    assert!(with_jokers > 3000);
}
