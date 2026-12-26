//! Le solveur est comparé à un solveur naïf qui essaie toutes les répartitions possibles.

use rumikube_core::*;
use rumikube_engine::*;

fn tiles(text: &str) -> Vec<TileId> {
    if text.is_empty() {
        return vec![];
    }
    let position = parse_position(&format!("v1/-/{};-/0/0/00", text.replace(' ', "."))).unwrap();
    let Rack::Known(tiles) = position.racks[0].clone() else { unreachable!() };
    tiles
}

/// Contrôle que la solution utilise bien les tuiles annoncées dans des combinaisons valides.
/// Rend le total des points.
fn verify(solution: &Solution, problem: &Problem) -> u32 {
    let mut used = Counts::EMPTY;
    let mut points = 0;
    for set in &solution.sets {
        let ids: Vec<TileId> = set.iter().map(|k| k.tiles()[0]).collect();
        points += check_set(&ids).unwrap_or_else(|e| panic!("{set:?} : {e:?}")).points;
        for kind in set {
            used.0[usize::from(u8::from(*kind))] += 1;
        }
    }
    let mut score = 0;
    for kind in 0..53 {
        assert_eq!(used.0[kind], problem.required.0[kind] + solution.played.0[kind]);
        assert!(solution.played.0[kind] <= problem.optional.0[kind]);
        score += i32::from(solution.played.0[kind]) * problem.weights[kind];
    }
    assert_eq!(score, solution.score);
    assert!(points >= u32::from(problem.opening.points));
    points
}

fn solve(table: &str, rack: &str, min_points: u8) -> Option<Solution> {
    let problem = Problem {
        required: Counts::of(&tiles(table)),
        optional: Counts::of(&tiles(rack)),
        weights: &most_tiles(),
        opening: Opening { points: min_points, run: OpeningRun::None },
        habits: None,
    };
    let solution = Solver::new().solve(&problem);
    if let Some(solution) = &solution {
        verify(solution, &problem);
    }
    solution
}

fn most(table: &str, rack: &str) -> u32 {
    solve(table, rack, 0).unwrap().played.total()
}

#[test]
fn known_positions() {
    assert_eq!(most("", "R5 R6 R7 K1"), 3);
    assert_eq!(most("", "R5 R6 K1"), 0);
    assert_eq!(most("R5 R6 R7 R8", "R4 K8 B8"), 3);
    assert_eq!(most("R3 R4 R5 R6 R7", "R5"), 1);
    assert_eq!(most("R5 J R7", "R6 K8 B8"), 3);
    // Trois jetons « rouge 7 » : deux tuiles dans des groupes, un joker dans la suite.
    assert_eq!(most("", "R7 R7 K7 B7 K7 B7 R6 J R8"), 9);
    // Trois suites rouges en parallèle sur le 3, grâce au joker.
    assert_eq!(most("", "R1 R2 R3 R3 R4 R5 J R4 R5"), 9);
    assert_eq!(most("", "J J K5"), 3);
    // Table impossible à remettre en ordre.
    assert_eq!(solve("R5 R6", "K1", 0), None);
    assert_eq!(most("", ""), 0);
}

#[test]
fn opening() {
    assert!(solve("", "K9 B9 O9 R1", 30).is_none());
    assert_eq!(solve("", "K9 B9 O9 J", 30).unwrap().played.total(), 4);
    assert_eq!(solve("", "K9 B9 O9 R1 R2 R3", 30).unwrap().played.total(), 6);
    assert_eq!(solve("", "K10 B10 O10 R1 R2", 30).unwrap().played.total(), 3);
}

/// Pour chaque ensemble de tuiles, le plus de points que valent des combinaisons qui les utilisent toutes.
fn naive(all: &[TileId]) -> Vec<Option<u32>> {
    let size = 1usize << all.len();
    let subset =
        |mask: usize| (0..all.len()).filter(|i| mask >> i & 1 == 1).map(|i| all[i]).collect::<Vec<_>>();
    let single: Vec<Option<u32>> = (0..size)
        .map(|mask| arrange_set(&subset(mask)).map(|order| check_set(&order).unwrap().points))
        .collect();
    let mut best = vec![None; size];
    best[0] = Some(0);
    for mask in 1..size {
        // La première tuile est forcément dans une des combinaisons.
        let first = mask.isolate_lowest_one();
        let rest = mask ^ first;
        let mut sub = rest;
        loop {
            let set = sub | first;
            if let (Some(a), Some(b)) = (single[set], best[mask ^ set]) {
                best[mask] = best[mask].max(Some(a + b));
            }
            if sub == 0 {
                break;
            }
            sub = (sub - 1) & rest;
        }
    }
    best
}

/// Tuiles serrées (peu de nombres et de couleurs) pour que beaucoup de combinaisons se chevauchent.
fn dense_tiles(rng: &mut Rng, count: usize) -> Vec<TileId> {
    let numbers = 2 + rng.below(6);
    let first = 1 + rng.below(14 - numbers);
    let colors = 1 + rng.below(4);
    let mut pool: Vec<TileId> = JOKER_KIND.tiles().to_vec();
    pool.truncate(rng.below(3));
    let jokers = pool.len();
    for color in &Color::ALL[..colors] {
        for number in first..first + numbers {
            pool.extend(TileKind::new(*color, number as u8).tiles());
        }
    }
    rng.shuffle(&mut pool[jokers..]);
    pool.truncate(count);
    rng.shuffle(&mut pool);
    pool
}

fn compare_with_naive(seeds: std::ops::Range<u64>, sizes: std::ops::Range<usize>) {
    let mut solver = Solver::new();
    let (mut solved, mut impossible, mut openings) = (0, 0, 0);
    for seed in seeds {
        let mut rng = Rng::new(seed);
        let count = sizes.start + rng.below(sizes.len());
        let all = dense_tiles(&mut rng, count);
        let best = naive(&all);
        let weights: Weights = match seed % 3 {
            0 => most_tiles(),
            // Poids quelconques, parfois négatifs : garder une tuile peut valoir mieux.
            _ => std::array::from_fn(|_| rng.below(41) as i32 - 10),
        };
        // Table au hasard parmi les ensembles possibles, et une fois sur huit n'importe laquelle.
        let table = if rng.below(8) == 0 {
            rng.below(best.len())
        } else {
            let possible: Vec<usize> = (0..best.len()).filter(|m| best[*m].is_some()).collect();
            possible[rng.below(possible.len())]
        };
        let split =
            |wanted: usize| Counts::of((0..all.len()).filter(|i| table >> i & 1 == wanted).map(|i| &all[i]));
        let min_points = if table == 0 { rng.below(51) as u8 } else { 0 };
        let opening = Opening { points: min_points, run: OpeningRun::None };
        let problem =
            Problem { required: split(1), optional: split(0), weights: &weights, opening, habits: None };
        let expected = (0..best.len())
            .filter(|m| m & table == table && best[*m].is_some_and(|p| p >= u32::from(min_points)))
            .map(|m| {
                let added = (0..all.len()).filter(|i| (m ^ table) >> i & 1 == 1);
                added.map(|i| weights[usize::from(u8::from(all[i].kind()))]).sum::<i32>()
            })
            .max();
        let found = solver.solve(&problem);
        assert_eq!(found.as_ref().map(|s| s.score), expected, "graine {seed}, {all:?}, table {table:b}");
        assert_eq!(solver.best_score(&problem), expected);
        assert_eq!(solver.exists(&problem), expected.is_some());
        assert_eq!(solver.is_feasible(&problem.required), best[table].is_some());
        match found {
            Some(solution) => {
                verify(&solution, &problem);
                solved += 1;
                openings += usize::from(min_points > 0);
            }
            None => impossible += 1,
        }
    }
    assert!(solved > 0 && impossible > 0 && openings > 0, "{solved} {impossible} {openings}");
}

// Plusieurs tests pour les lancer en parallèle : 12 000 positions en tout.
#[test]
fn agrees_with_naive_small_a() {
    compare_with_naive(0..6_000, 3..11);
}

#[test]
fn agrees_with_naive_small_b() {
    compare_with_naive(6_000..11_400, 6..12);
}

#[test]
fn agrees_with_naive_medium() {
    compare_with_naive(20_000..20_600, 12..14);
}

#[test]
fn agrees_with_naive_large() {
    compare_with_naive(30_000..30_060, 14..16);
}
