//! Mesure la vitesse du solveur et des parties simulées : `cargo run --release --example speed -p rumikube-engine`
use rumikube_core::*;
use rumikube_engine::sim::Sim;
use rumikube_engine::*;
use std::time::Instant;

const CLASSIC: Opening = Opening { points: 30, run: OpeningRun::None };

fn main() {
    let mut solver = Solver::new();
    let start = Instant::now();
    let (mut turns, mut times) = (0u32, vec![]);
    let games = 300;
    for game in 0..games {
        let mut sim = deal(game);
        loop {
            let t = Instant::now();
            let played = sim.greedy(&mut solver);
            times.push(t.elapsed().as_secs_f64() * 1e6);
            turns += 1;
            if sim.play(&played).is_some() {
                break;
            }
        }
    }
    let total = start.elapsed().as_secs_f64();
    times.sort_by(f64::total_cmp);
    let at = |q: f64| times[(times.len() as f64 * q) as usize];
    let start = Instant::now();
    let mut sum = 0.0;
    for game in 0..games {
        sum += deal(game).finish(&mut solver).points[0];
    }
    println!(
        "{:.2} ms par partie simulée (contrôle {sum})",
        start.elapsed().as_secs_f64() * 1000.0 / games as f64
    );
    println!("{:.2} ms par partie, {} tours en moyenne", total * 1000.0 / games as f64, turns / games as u32);
    println!(
        "solveur : médiane {:.0} µs, 90 % {:.0} µs, 99 % {:.0} µs, max {:.0} µs",
        at(0.5),
        at(0.9),
        at(0.99),
        at(1.0 - 1e-9)
    );
}

fn deal(game: u64) -> Sim {
    let mut rng = Rng::new(game);
    let mut pool: Vec<TileKind> = TileId::all().map(|t| t.kind()).collect();
    rng.shuffle(&mut pool);
    let racks = (0..2)
        .map(|_| {
            let mut rack = Counts::EMPTY;
            pool.split_off(pool.len() - 14).iter().for_each(|k| rack.0[usize::from(u8::from(*k))] += 1);
            rack
        })
        .collect();
    Sim {
        table: Counts::EMPTY,
        racks,
        opened: vec![false; 2],
        pool,
        current: 0,
        passes: 0,
        opening: CLASSIC,
        play_after_draw: false,
        has_drawn: false,
    }
}
