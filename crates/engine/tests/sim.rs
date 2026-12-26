//! Parties simulées : figer les jokers ne doit jamais rendre une table impossible.
use rumikube_core::*;
use rumikube_engine::sim::{Sim, settled};
use rumikube_engine::*;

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
        let mut sim =
            Sim { table: Counts::EMPTY, racks, opened, pool, current: 0, passes: 0, min_points: 30 };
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
                min_points: 0,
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
