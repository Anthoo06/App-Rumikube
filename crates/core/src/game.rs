//! Arbitre : distribution, tours, fin de partie et score.

use crate::*;
use std::collections::HashSet;

pub const HAND_SIZE: usize = 14;
pub const JOKER_POINTS: u32 = 30;

pub fn rack_points(tiles: &[TileId]) -> u32 {
    tiles.iter().map(|t| t.kind().face().map_or(JOKER_POINTS, |(_, n)| u32::from(n))).sum()
}

/// `first_player` : tiré au sort si absent. La donne ne dépend que de la graine.
pub fn create_game(
    seed: &str,
    seats: Vec<Seat>,
    config: GameConfig,
    first_player: Option<PlayerIndex>,
) -> Result<GameState, String> {
    let players = seats.len();
    if !(2..=4).contains(&players) {
        return Err(format!("2 à 4 joueurs attendus, {players} reçus"));
    }
    if first_player.is_some_and(|p| usize::from(p) >= players) {
        return Err("premier joueur inconnu".into());
    }
    let mut rng = Rng::from_text(seed);
    let mut pool: Vec<TileId> = TileId::all().collect();
    rng.shuffle(&mut pool);
    let racks = (0..players).map(|_| pool.split_off(pool.len() - HAND_SIZE)).collect();
    let drawn = rng.below(players) as PlayerIndex;
    Ok(GameState {
        version: 1,
        seed: seed.into(),
        opened: vec![config.opening().is_none(); players],
        config,
        seats,
        racks,
        table: vec![],
        pool,
        current: first_player.unwrap_or(drawn),
        turn: 0,
        consecutive_passes: 0,
        has_drawn: false,
        result: None,
    })
}

impl GameState {
    /// Contrôle un état venu de l'extérieur (sauvegarde, interface) avant de l'utiliser.
    pub fn validate(&self) -> Result<(), String> {
        let players = self.seats.len();
        if self.version != 1 {
            return Err(format!("version d'état inconnue : {}", self.version));
        }
        if !(2..=4).contains(&players) || self.racks.len() != players || self.opened.len() != players {
            return Err("nombre de joueurs incohérent".into());
        }
        if usize::from(self.current) >= players {
            return Err("joueur courant inconnu".into());
        }
        let table = self.table.iter().flat_map(|s| &s.tiles);
        let tiles: Vec<_> = self.racks.iter().flatten().chain(&self.pool).chain(table).collect();
        // Une finale composée peut laisser des tuiles hors jeu, mais seulement si la pioche est vide.
        let complete = tiles.len() == usize::from(TILE_COUNT) || self.pool.is_empty();
        if !complete || tiles.iter().collect::<HashSet<_>>().len() != tiles.len() {
            return Err("l'état ne contient pas les 106 tuiles, une fois chacune".into());
        }
        Ok(())
    }

    fn advance(&mut self) {
        self.current = (self.current + 1) % self.seats.len() as PlayerIndex;
        self.turn += 1;
        self.has_drawn = false;
    }

    fn finish(&mut self, reason: EndReason, resigned: Option<PlayerIndex>) {
        let hands: Vec<u32> = self.racks.iter().map(|r| rack_points(r)).collect();
        let heaviest = *hands.iter().max().expect("au moins 2 joueurs");
        // Un abandon compte au moins comme la main la plus lourde, et passe après tout le monde.
        let key = |p: usize| match resigned {
            Some(r) if usize::from(r) == p => (true, heaviest),
            _ => (false, hands[p]),
        };
        let keys: Vec<_> = (0..hands.len()).map(key).collect();
        let ranks: Vec<u8> =
            keys.iter().map(|k| 1 + keys.iter().filter(|other| *other < k).count() as u8).collect();
        let best = keys.iter().min().expect("au moins 2 joueurs").1;
        let losses: Vec<f64> = keys.iter().map(|k| f64::from(k.1 - best)).collect();
        let winners = ranks.iter().filter(|r| **r == 1).count() as f64;
        let gain = losses.iter().sum::<f64>() / winners;
        // `0.0 - x` évite d'écrire « -0 ».
        let points = ranks.iter().zip(&losses).map(|(r, l)| if *r == 1 { gain } else { 0.0 - l }).collect();
        self.result = Some(GameResult { reason, ranks, points, rack_points: hands });
    }
}

/// Joue une action. L'état reçu n'est jamais modifié.
pub fn apply_action(state: &GameState, action: &Action) -> Result<(GameState, Vec<PublicEvent>), RuleError> {
    if state.result.is_some() {
        return Err(RuleError::GameOver);
    }
    let player = state.current;
    let mut next = state.clone();
    let event = match action {
        Action::Play { table } => {
            let tiles = check_play(state, table)?;
            next.racks[usize::from(player)].retain(|t| !tiles.contains(t));
            next.table = table.clone();
            next.opened[usize::from(player)] = true;
            next.consecutive_passes = 0;
            if next.racks[usize::from(player)].is_empty() {
                next.finish(EndReason::EmptyRack, None);
            }
            PublicEvent::Played { player, tiles, table: table.clone() }
        }
        Action::Draw if state.has_drawn => return Err(RuleError::AlreadyDrawn),
        Action::Draw if state.pool.is_empty() => return Err(RuleError::PoolEmpty),
        Action::Draw => {
            let event = next.draw(1);
            if state.config.play_after_draw {
                next.has_drawn = true;
                return Ok((next, vec![event]));
            }
            event
        }
        Action::Pass if !state.pool.is_empty() && !state.has_drawn => return Err(RuleError::PassNotAllowed),
        Action::Timeout if !state.pool.is_empty() && !state.has_drawn => next.draw(state.config.timeout_draw),
        Action::Pass | Action::Timeout => {
            // Finir son tour après avoir pioché n'est pas une vraie passe, tant qu'il reste des tuiles.
            if state.pool.is_empty() {
                next.consecutive_passes += 1;
            }
            if usize::from(next.consecutive_passes) == next.seats.len() {
                next.finish(EndReason::Blocked, None);
            }
            PublicEvent::Passed { player }
        }
        Action::Resign { player } => {
            if usize::from(*player) >= state.seats.len() {
                return Err(RuleError::UnknownPlayer);
            }
            next.finish(EndReason::Resign, Some(*player));
            return Ok((next, vec![PublicEvent::Resigned { player: *player }]));
        }
    };
    if next.result.is_none() {
        next.advance();
    }
    Ok((next, vec![event]))
}

impl GameState {
    fn draw(&mut self, wanted: u8) -> PublicEvent {
        let count = usize::from(wanted).min(self.pool.len());
        let drawn = self.pool.split_off(self.pool.len() - count);
        self.racks[usize::from(self.current)].extend(drawn);
        self.consecutive_passes = 0;
        PublicEvent::Drew { player: self.current, count: count as u8 }
    }
}

/// Contrôle une table proposée et rend les tuiles posées depuis la main.
fn check_play(state: &GameState, table: &[TableSet]) -> Result<Vec<TileId>, RuleError> {
    let player = usize::from(state.current);
    let rack: HashSet<TileId> = state.racks[player].iter().copied().collect();
    let before: HashSet<TileId> = state.table.iter().flat_map(|s| s.tiles.iter().copied()).collect();

    let mut ids = HashSet::new();
    if let Some(set) = table.iter().find(|s| !ids.insert(&s.id)) {
        return Err(RuleError::DuplicateSetId { set_id: set.id.clone() });
    }
    let proposed: Vec<TileId> = table.iter().flat_map(|s| s.tiles.iter().copied()).collect();
    let mut seen = HashSet::new();
    let duplicates: Vec<_> = proposed.iter().copied().filter(|t| !seen.insert(*t)).collect();
    if !duplicates.is_empty() {
        return Err(RuleError::DuplicateTile { tiles: duplicates });
    }
    let unknown: Vec<_> =
        proposed.iter().copied().filter(|t| !rack.contains(t) && !before.contains(t)).collect();
    if !unknown.is_empty() {
        return Err(RuleError::UnknownTile { tiles: unknown });
    }
    let missing: Vec<_> =
        state.table.iter().flat_map(|s| s.tiles.iter().copied()).filter(|t| !seen.contains(t)).collect();
    if !missing.is_empty() {
        return Err(RuleError::TableTileMissing { tiles: missing });
    }
    let played: Vec<_> = proposed.iter().copied().filter(|t| rack.contains(t)).collect();
    if played.is_empty() {
        return Err(RuleError::NothingPlayed);
    }

    let opening = !state.opened[player];
    // Toutes les tuiles de la table sont présentes : il suffit que rien ne soit mélangé ni redécoupé.
    if opening {
        let sorted = |tiles: &[TileId]| {
            let mut tiles = tiles.to_vec();
            tiles.sort();
            tiles
        };
        let kept: HashSet<_> = state.table.iter().map(|s| sorted(&s.tiles)).collect();
        let touched = |s: &TableSet| s.tiles.iter().any(|t| before.contains(t));
        if table.iter().any(|s| touched(s) && !kept.contains(&sorted(&s.tiles))) {
            return Err(RuleError::OpeningTouchesTable);
        }
    }
    let mut points = 0;
    for set in table {
        match check_set(&set.tiles) {
            Err(reason) => return Err(RuleError::InvalidSet { set_id: set.id.clone(), reason }),
            Ok(info) if set.tiles.iter().any(|t| rack.contains(t)) => points += info.points,
            Ok(_) => {}
        }
    }
    let required = u32::from(state.config.opening_points);
    if opening && points < required {
        return Err(RuleError::OpeningTooLow { points, required });
    }
    let pure = state.config.opening_run == OpeningRun::Pure;
    let is_run = |set: &TableSet| {
        set.tiles.iter().all(|t| rack.contains(t))
            && check_set(&set.tiles).is_ok_and(|info| info.kind == SetKind::Run)
            && !(pure && set.tiles.iter().any(|t| t.is_joker()))
    };
    if opening && state.config.opening_run != OpeningRun::None && !table.iter().any(is_run) {
        return Err(RuleError::OpeningNeedsRun { pure });
    }
    Ok(played)
}

pub fn view_for(
    state: &GameState,
    player: PlayerIndex,
    history: Vec<PublicEvent>,
) -> Result<PlayerView, String> {
    Ok(PlayerView {
        config: state.config.clone(),
        me: player,
        current: state.current,
        rack: state.racks.get(usize::from(player)).ok_or("joueur inconnu")?.clone(),
        table: state.table.clone(),
        rack_counts: state.racks.iter().map(|r| r.len() as u8).collect(),
        opened: state.opened.clone(),
        pool_count: state.pool.len() as u8,
        turn: state.turn,
        consecutive_passes: state.consecutive_passes,
        has_drawn: state.has_drawn,
        history,
    })
}

/// Rejoue les `up_to` premières actions, ou toutes.
pub fn replay(record: &GameRecord, up_to: Option<usize>) -> Result<(GameState, Vec<PublicEvent>), String> {
    if record.version != 1 {
        return Err(format!("version de partie inconnue : {}", record.version));
    }
    record.initial.validate()?;
    let count = up_to.unwrap_or(record.actions.len()).min(record.actions.len());
    let mut state = record.initial.clone();
    let mut history = vec![];
    for (i, action) in record.actions[..count].iter().enumerate() {
        let (next, events) =
            apply_action(&state, action).map_err(|e| format!("action {i} impossible : {e:?}"))?;
        state = next;
        history.extend(events);
    }
    Ok((state, history))
}
