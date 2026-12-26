//! Vitesse sur un cœur et empreinte des résultats : `cargo run --release --example bench -p rumikube-engine`
//! Une accélération qui ne change rien au jeu garde les mêmes empreintes.
use rumikube_core::*;
use rumikube_engine::sim::Sim;
use rumikube_engine::*;
use std::fmt::Debug;
use std::time::Instant;

const CLASSIC: Opening = Opening { points: 30, run: OpeningRun::None };

fn main() {
    let mut solver = Solver::new();
    let config = GameConfig::CLASSIC;

    // Le solveur seul, jokers libres, sur chaque tour de parties complètes.
    let mut print = Print::default();
    let mut tables = vec![];
    for game in 0..150 {
        let mut sim = deal(game);
        loop {
            tables.push(sim.clone());
            let played = sim.greedy(&mut solver);
            if sim.play(&played).is_some() {
                break;
            }
        }
    }
    let start = Instant::now();
    for sim in &tables {
        print.add(&sim.greedy(&mut solver));
    }
    report("solveur, par tour", start, tables.len(), print);

    // Parties simulées.
    let mut print = Print::default();
    let start = Instant::now();
    for game in 0..600 {
        print.add(&deal(game).finish(&mut solver));
    }
    report("partie simulée", start, 600, print);

    // Analyses et coups de bots sur de vraies positions.
    let mut views = vec![];
    for game in 0..3 {
        let seats = (0..2 + game).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&format!("bench{game}"), seats, config.clone(), None).unwrap();
        let mut history = vec![];
        while state.result.is_none() {
            let view = view_for(&state, state.current, history.clone()).unwrap();
            let action = match bot_move(&mut solver, &view, 17, Persona::Balanced, "b") {
                EngineMove::Play { table, .. } => Action::Play { table },
                EngineMove::Draw => Action::Draw,
                EngineMove::Pass => Action::Pass,
            };
            views.push(view);
            let (next, events) = apply_action(&state, &action).unwrap();
            state = next;
            history.extend(events);
        }
    }
    let views: Vec<_> = views.into_iter().step_by(4).collect();
    let mut print = Print::default();
    let start = Instant::now();
    for view in &views {
        let mut analysis = Analysis::new(&AnalysisInput::Player { view: view.clone() }, 3, &[], 1).unwrap();
        analysis.run(2, 1);
        print.add(&analysis.update());
    }
    report("analyse, 40 distributions", start, views.len(), print);
    let mut print = Print::default();
    let start = Instant::now();
    for view in &views {
        print.add(&play_with(&mut solver, view, Skill::of_level(20), Persona::Balanced, "b"));
    }
    report("coup de niveau 20", start, views.len(), print);
}

fn report(name: &str, start: Instant, count: usize, print: Print) {
    let each = start.elapsed().as_secs_f64() * 1e6 / count as f64;
    println!("{name:28} {each:9.1} µs   empreinte {:016x}", print.0);
}

struct Print(u64);

impl Default for Print {
    fn default() -> Self {
        Print(0xcbf2_9ce4_8422_2325)
    }
}

impl Print {
    fn add(&mut self, value: &impl Debug) {
        for byte in format!("{value:?}").bytes() {
            self.0 = (self.0 ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
        }
    }
}

fn deal(game: u64) -> Sim {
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
    Sim {
        table: Counts::EMPTY,
        racks,
        opened,
        pool,
        current: 0,
        passes: 0,
        opening: CLASSIC,
        play_after_draw: false,
        has_drawn: false,
    }
}
