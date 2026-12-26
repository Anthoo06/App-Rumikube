//! Duels automatiques entre bots.
//!
//! `cargo run --release -p rumikube-arena -- duel 14 12 1000`
//! `cargo run --release -p rumikube-arena -- ladder 1000` : chaque niveau N+2 contre N.
//! `cargo run --release -p rumikube-arena -- taste 200` : le niveau 19 contre lui-même sans chaque préférence.
//! `cargo run --release -p rumikube-arena -- soak 10000` : parties variées, tout coup illégal arrête le programme.
//!
//! Chaque donne est jouée deux fois en échangeant les places, pour réduire la chance.

use rumikube_core::*;
use rumikube_engine::*;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

/// Rend les points du premier bot (1 victoire, 0,5 égalité) et le nombre de tours.
fn play(solver: &mut Solver, seed: &str, skills: [Skill; 2]) -> (f64, u32) {
    // Les règles par défaut de l'application.
    let config = GameConfig { opening_run: OpeningRun::Pure, ..GameConfig::CLASSIC };
    let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
    let mut state = create_game(seed, seats, config, Some(0)).expect("2 joueurs");
    while state.result.is_none() {
        let view = view_for(&state, state.current, vec![]).expect("joueur courant");
        let mv = play_with(solver, &view, skills[usize::from(state.current)], Persona::Balanced, seed);
        let action = match mv {
            EngineMove::Play { table, .. } => Action::Play { table },
            EngineMove::Draw => Action::Draw,
            EngineMove::Pass => Action::Pass,
        };
        state = apply_action(&state, &action).expect("coup légal").0;
    }
    let ranks = &state.result.as_ref().expect("partie finie").ranks;
    let score = if ranks[0] == ranks[1] { 0.5 } else { f64::from(u8::from(ranks[0] == 1)) };
    (score, state.turn)
}

struct Duel {
    score: f64,
    margin: f64,
    turns: f64,
    ms_per_game: f64,
}

/// `deals` donnes, deux parties par donne.
fn duel(a: Skill, b: Skill, deals: u64) -> Duel {
    let next = AtomicU64::new(0);
    let start = Instant::now();
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let results: Vec<(f64, u32)> = std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                scope.spawn(|| {
                    let mut solver = Solver::new();
                    let mut results = vec![];
                    loop {
                        let deal = next.fetch_add(1, Ordering::Relaxed);
                        if deal >= deals {
                            return results;
                        }
                        let seed = format!("arena{deal}");
                        let (first, t1) = play(&mut solver, &seed, [a, b]);
                        let (second, t2) = play(&mut solver, &seed, [b, a]);
                        results.push(((first + 1.0 - second) / 2.0, t1 + t2));
                    }
                })
            })
            .collect();
        workers.into_iter().flat_map(|w| w.join().expect("partie interrompue")).collect()
    });
    let n = results.len() as f64;
    let score = results.iter().map(|r| r.0).sum::<f64>() / n;
    let variance = results.iter().map(|r| (r.0 - score).powi(2)).sum::<f64>() / (n - 1.0);
    Duel {
        score,
        margin: 1.96 * (variance / n).sqrt(),
        turns: results.iter().map(|r| f64::from(r.1)).sum::<f64>() / (2.0 * n),
        ms_per_game: start.elapsed().as_secs_f64() * 1000.0 * threads as f64 / (2.0 * n),
    }
}

/// Parties à 2, 3 et 4, tous niveaux, tous caractères, toutes les règles.
fn soak(games: u64) {
    const PERSONAS: [Persona; 5] =
        [Persona::Balanced, Persona::Rusher, Persona::Hoarder, Persona::Architect, Persona::Careful];
    let next = AtomicU64::new(0);
    let longest = AtomicU64::new(0);
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                let mut solver = Solver::new();
                loop {
                    let game = next.fetch_add(1, Ordering::Relaxed);
                    if game >= games {
                        return;
                    }
                    let mut rng = Rng::new(game);
                    let seats: Vec<Seat> = (0..2 + rng.below(3))
                        .map(|i| Seat::Bot {
                            name: i.to_string(),
                            level: rng.below(21) as u8,
                            persona: PERSONAS[rng.below(5)],
                        })
                        .collect();
                    let config = GameConfig {
                        opening_points: [0, 30, 50][rng.below(3)],
                        turn_seconds: None,
                        timeout_draw: 1,
                        opening_run: [OpeningRun::Pure, OpeningRun::Any, OpeningRun::None][rng.below(3)],
                        play_after_draw: rng.below(2) == 0,
                    };
                    let seed = format!("soak{game}");
                    let mut state = create_game(&seed, seats, config, None).expect("2 à 4 joueurs");
                    while state.result.is_none() {
                        let Seat::Bot { level, persona, .. } = state.seats[usize::from(state.current)] else {
                            unreachable!()
                        };
                        let view = view_for(&state, state.current, vec![]).expect("joueur courant");
                        let action = match bot_move(&mut solver, &view, level, persona, &seed) {
                            EngineMove::Play { table, .. } => Action::Play { table },
                            EngineMove::Draw => Action::Draw,
                            EngineMove::Pass => Action::Pass,
                        };
                        state = match apply_action(&state, &action) {
                            Ok((next, _)) => next,
                            Err(e) => panic!("partie {game}, tour {}, niveau {level} : {e:?}", state.turn),
                        };
                        assert!(state.turn < 2_000, "partie {game} sans fin");
                    }
                    longest.fetch_max(u64::from(state.turn), Ordering::Relaxed);
                }
            });
        }
    });
    println!("{games} parties finies, aucun coup illégal, {} tours au plus", longest.into_inner());
}

fn report(name: &str, d: Duel) {
    println!(
        "{name} : {:.1} % ± {:.1}   ({:.0} tours, {:.0} ms par partie et par cœur)",
        100.0 * d.score,
        100.0 * d.margin,
        d.turns,
        d.ms_per_game
    );
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let number = |i: usize| args.get(i).and_then(|a| a.parse::<u64>().ok());
    match (args.first().map(String::as_str), number(1), number(2), number(3)) {
        (Some("duel"), Some(a), Some(b), deals) => {
            let (sa, sb) = (Skill::of_level(a as u8), Skill::of_level(b as u8));
            report(&format!("{a} contre {b}"), duel(sa, sb, deals.unwrap_or(500)));
        }
        (Some("ladder"), deals, _, _) => {
            for level in 0..=17 {
                let (low, high) = (Skill::of_level(level), Skill::of_level(level + 2));
                report(&format!("{:2} contre {level:2}", level + 2), duel(high, low, deals.unwrap_or(500)));
            }
        }
        // Chaque niveau contre le précédent.
        (Some("steps"), low, high, deals) => {
            for level in low.unwrap_or(1).max(1)..=high.unwrap_or(19) {
                let (a, b) = (Skill::of_level(level as u8), Skill::of_level(level as u8 - 1));
                report(&format!("{level:2} contre {:2}", level - 1), duel(a, b, deals.unwrap_or(400)));
            }
        }
        // Une échelle fine de réglages, chacun contre le précédent : sert à placer les niveaux.
        (Some("scale"), deals, _, _) => {
            use Vision::*;
            let mut previous: Option<Skill> = None;
            let mut elo = 0.0;
            for (vision, misses) in [
                (RackOnly, &[0.95, 0.85, 0.6, 0.0][..]),
                (Ends, &[0.97, 0.9, 0.8, 0.6, 0.3, 0.0]),
                (Sets(1), &[0.95, 0.85, 0.7, 0.4, 0.0]),
                (Sets(2), &[0.8, 0.5, 0.0]),
                (Sets(3), &[0.0]),
                (Sets(5), &[0.0]),
                (Everything, &[0.6, 0.3, 0.0]),
            ] {
                for miss in misses {
                    let skill = Skill { vision, miss: *miss, ..Skill::of_level(19) };
                    if let Some(previous) = previous {
                        let duel = duel(skill, previous, deals.unwrap_or(200));
                        let score = duel.score.clamp(0.01, 0.99);
                        elo += 400.0 * (score / (1.0 - score)).log10();
                        report(&format!("{elo:5.0}  {vision:?} raté {miss}"), duel);
                    }
                    previous = Some(skill);
                }
            }
        }
        (Some("taste"), deals, _, _) => {
            let deals = deals.unwrap_or(200);
            for plan_ahead in [false, true] {
                let mut full = Skill::of_level(19);
                full.taste.plan_ahead = plan_ahead;
                let without = |change: fn(&mut Taste)| {
                    let mut skill = full;
                    change(&mut skill.taste);
                    skill
                };
                println!("plan_ahead = {plan_ahead}");
                report("  sans grosses tuiles d'abord", duel(full, without(|t| t.big_first = false), deals));
                report("  sans garder le joker", duel(full, without(|t| t.hold_joker = false), deals));
                report("  plan_ahead inversé", duel(full, without(|t| t.plan_ahead ^= true), deals));
            }
        }
        // Simulations contre le niveau 19 : `sim <distributions> [donnes]`.
        (Some("sim"), Some(n), deals, _) => {
            let base = Skill::of_level(19);
            report(
                &format!("{n} distributions contre niveau 19"),
                duel(Skill { deals: n as u32, ..base }, base, deals.unwrap_or(20)),
            );
        }
        (Some("soak"), games, _, _) => soak(games.unwrap_or(1000)),
        _ => eprintln!(
            "usage : duel <niveau> <niveau> [donnes] | ladder [donnes] | steps [bas] [haut] [donnes] | scale [donnes] | sim <distributions> [donnes] | taste [donnes] | soak [parties]"
        ),
    }
}
