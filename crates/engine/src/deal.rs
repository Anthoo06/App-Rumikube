//! Ce que l'on sait d'une position, et des distributions possibles pour ce que l'on ne sait pas.

use crate::sim::Sim;
use crate::{AnalysisInput, Counts, Solver};
use rumikube_core::*;

/// Une position vue par le joueur au trait.
#[derive(Clone, Debug)]
pub struct Spot {
    pub table: Vec<TableSet>,
    pub rack: Vec<TileId>,
    pub me: usize,
    /// Mains connues des autres joueurs ; `None` pour une main cachée.
    pub known: Vec<Option<Counts>>,
    /// Les mêmes mains, tuile par tuile ; vide pour une main cachée.
    pub known_tiles: Vec<Vec<TileId>>,
    pub rack_counts: Vec<u8>,
    pub opened: Vec<bool>,
    /// Tuiles dont on ignore la place, pioche comprise.
    pub hidden: Vec<TileKind>,
    pub passes: usize,
    pub opening: Opening,
    pub play_after_draw: bool,
    /// Le joueur au trait a déjà pioché.
    pub has_drawn: bool,
    clues: Vec<Clue>,
}

/// Un adversaire a pioché devant cette table : il n'avait sans doute rien à poser.
#[derive(Clone, Debug)]
struct Clue {
    player: usize,
    table: Counts,
    drawn: usize,
}

/// Part des mains contredisant un indice que l'on écarte. Pas 1 : on peut piocher par choix ou par erreur.
const TRUST: f64 = 0.85;
const RETRIES: usize = 6;

impl Spot {
    pub fn new(input: &AnalysisInput) -> Result<Spot, String> {
        let spot = match input {
            AnalysisInput::Player { view } => {
                if view.current != view.me {
                    return Err("ce n'est pas à ce joueur de jouer".into());
                }
                Spot::build(
                    &view.table,
                    view.rack_counts
                        .iter()
                        .enumerate()
                        .map(|(p, n)| if p == usize::from(view.me) { Ok(view.rack.clone()) } else { Err(*n) })
                        .collect(),
                    usize::from(view.me),
                    &view.opened,
                    view.pool_count,
                    usize::from(view.consecutive_passes),
                    &view.config,
                )?
            }
            AnalysisInput::Open { state } => {
                state.validate()?;
                if state.result.is_some() {
                    return Err("la partie est finie".into());
                }
                Spot::build(
                    &state.table,
                    state.racks.iter().cloned().map(Ok).collect(),
                    usize::from(state.current),
                    &state.opened,
                    state.pool.len() as u8,
                    usize::from(state.consecutive_passes),
                    &state.config,
                )?
            }
            AnalysisInput::Position { position, config } => {
                let racks = position.racks.iter().map(|r| match r {
                    Rack::Known(tiles) => Ok(tiles.clone()),
                    Rack::Unknown { unknown } => Err(*unknown),
                });
                Spot::build(
                    &position.table,
                    racks.collect(),
                    usize::from(position.current),
                    &position.opened,
                    position.pool_count,
                    0,
                    config,
                )?
            }
        };
        Ok(match input {
            AnalysisInput::Player { view } => {
                Spot { has_drawn: view.has_drawn, ..spot }.with_clues(&view.history)
            }
            AnalysisInput::Open { state } => Spot { has_drawn: state.has_drawn, ..spot },
            AnalysisInput::Position { .. } => spot,
        })
    }

    /// Une main est `Ok(tuiles)` si elle est connue, `Err(nombre)` sinon.
    fn build(
        table: &[TableSet],
        racks: Vec<Result<Vec<TileId>, u8>>,
        me: usize,
        opened: &[bool],
        pool: u8,
        passes: usize,
        config: &GameConfig,
    ) -> Result<Spot, String> {
        if !(2..=4).contains(&racks.len()) || opened.len() != racks.len() || me >= racks.len() {
            return Err("nombre de joueurs incohérent".into());
        }
        if let Some(set) = table.iter().find(|s| check_set(&s.tiles).is_err()) {
            return Err(format!("la combinaison {} est invalide", set.id));
        }
        let rack = racks[me].clone().map_err(|_| "la main du joueur au trait est inconnue")?;
        let mut seen: Vec<TileId> = table.iter().flat_map(|s| s.tiles.iter().copied()).collect();
        seen.extend(racks.iter().flatten().flatten());
        let total = seen.len();
        seen.sort();
        seen.dedup();
        if seen.len() != total {
            return Err("une tuile est présente deux fois".into());
        }
        let mut hidden: Vec<TileKind> =
            TileId::all().filter(|t| !seen.contains(t)).map(|t| t.kind()).collect();
        let secret: usize = racks.iter().filter_map(|r| r.as_ref().err()).map(|n| usize::from(*n)).sum();
        // Finale composée : tout est visible, le reste est hors jeu.
        if pool == 0 && racks.iter().all(|r| r.is_ok()) {
            hidden.clear();
        }
        if secret + usize::from(pool) != hidden.len() {
            return Err(format!(
                "{} tuiles manquent à l'appel, {} annoncées",
                hidden.len(),
                secret + usize::from(pool)
            ));
        }
        let rack_counts: Vec<u8> =
            racks.iter().map(|r| r.as_ref().map_or_else(|n| *n, |tiles| tiles.len() as u8)).collect();
        if rack_counts.contains(&0) {
            return Err("une main est vide : la partie est finie".into());
        }
        Ok(Spot {
            table: table.to_vec(),
            rack,
            me,
            known: racks.iter().map(|r| r.as_ref().ok().map(Counts::of)).collect(),
            known_tiles: racks.into_iter().map(|r| r.unwrap_or_default()).collect(),
            rack_counts,
            opened: opened.iter().map(|o| *o || config.opening().is_none()).collect(),
            hidden,
            passes,
            opening: config.opening(),
            play_after_draw: config.play_after_draw,
            has_drawn: false,
            clues: vec![],
        })
    }

    /// Le dernier geste de chaque adversaire, s'il a pioché.
    fn with_clues(mut self, history: &[PublicEvent]) -> Self {
        let players = self.rack_counts.len();
        let me = self.me as PlayerIndex;
        // Ce tour-ci peut déjà avoir commencé, si j'ai pioché.
        let end = history.iter().rposition(|e| player_of(e) != me).map_or(0, |i| i + 1);
        let start = history[..end].iter().rposition(|e| player_of(e) == me).map_or(0, |i| i + 1);
        let start = start.max(end.saturating_sub(2 * (players - 1)));
        for (i, event) in history[..end].iter().enumerate().skip(start) {
            let PublicEvent::Drew { player, count } = event else { continue };
            // A-t-il pu poser après avoir pioché ? S'il a fini son tour, même la tuile piochée ne sert à rien.
            let count = match history.get(i + 1) {
                Some(PublicEvent::Played { player: same, .. }) if same == player => continue,
                Some(PublicEvent::Passed { player: same }) if same == player => &0,
                _ => count,
            };
            let table = history[..i].iter().rev().find_map(|e| match e {
                PublicEvent::Played { table, .. } => Some(Counts::of(table.iter().flat_map(|s| &s.tiles))),
                _ => None,
            });
            let (player, drawn) = (usize::from(*player), usize::from(*count));
            if player != self.me && player < players && drawn < usize::from(self.rack_counts[player]) {
                self.clues.push(Clue { player, table: table.unwrap_or(Counts::EMPTY), drawn });
            }
        }
        self
    }

    /// Ce que doit remplir le joueur au trait.
    pub fn my_opening(&self) -> Opening {
        if self.opened[self.me] { Opening::NONE } else { self.opening }
    }

    pub fn table_counts(&self) -> Counts {
        Counts::of(self.table.iter().flat_map(|s| &s.tiles))
    }

    /// Une distribution au hasard, compatible avec ce que l'on sait.
    pub fn deal(&self, solver: &mut Solver, rng: &mut Rng) -> Sim {
        let mut pool = self.hidden.clone();
        rng.shuffle(&mut pool);
        let mut hands: Vec<Vec<TileKind>> = vec![vec![]; self.rack_counts.len()];
        for (p, hand) in hands.iter_mut().enumerate() {
            if self.known[p].is_none() {
                *hand = pool.split_off(pool.len() - usize::from(self.rack_counts[p]));
            }
        }
        for clue in &self.clues {
            for _ in 0..RETRIES {
                let mut before = Counts::EMPTY;
                hands[clue.player][clue.drawn..].iter().for_each(|k| before.add(*k));
                let sim = Sim {
                    table: clue.table,
                    racks: vec![before],
                    opened: vec![self.opened[clue.player]],
                    pool: vec![],
                    current: 0,
                    passes: 0,
                    opening: self.opening,
                    play_after_draw: false,
                    has_drawn: false,
                };
                if rng.unit() > TRUST || sim.greedy(solver).total() == 0 {
                    break;
                }
                let count = hands[clue.player].len();
                pool.append(&mut hands[clue.player]);
                rng.shuffle(&mut pool);
                hands[clue.player] = pool.split_off(pool.len() - count);
            }
        }
        let racks = hands.into_iter().zip(&self.known).map(|(hand, known)| {
            known.unwrap_or_else(|| {
                let mut counts = Counts::EMPTY;
                hand.iter().for_each(|k| counts.add(*k));
                counts
            })
        });
        Sim {
            table: self.table_counts(),
            racks: racks.collect(),
            opened: self.opened.clone(),
            pool,
            current: self.me,
            passes: self.passes,
            opening: self.opening,
            play_after_draw: self.play_after_draw,
            has_drawn: self.has_drawn,
        }
    }
}

fn player_of(event: &PublicEvent) -> PlayerIndex {
    match event {
        PublicEvent::Played { player, .. }
        | PublicEvent::Drew { player, .. }
        | PublicEvent::Passed { player }
        | PublicEvent::Resigned { player } => *player,
    }
}
