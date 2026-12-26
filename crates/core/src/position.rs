//! Notation texte des positions, décrite dans `docs/CONTRATS.md`, section 1.

use crate::*;

const COLOR_LETTERS: &str = "KRBO";

impl TileKind {
    fn text(self) -> String {
        match self.face() {
            Some((color, number)) => format!("{}{number}", &COLOR_LETTERS[color as usize..=color as usize]),
            None => "J".into(),
        }
    }

    fn parse(text: &str) -> Option<Self> {
        if text == "J" {
            return Some(JOKER_KIND);
        }
        let color = COLOR_LETTERS.find(text.chars().next()?)?;
        let digits = &text[1..];
        let number: u8 = digits.parse().ok()?;
        ((1..=13).contains(&number) && number.to_string() == digits)
            .then(|| TileKind::new(Color::ALL[color], number))
    }
}

fn join(tiles: &[TileId]) -> String {
    tiles.iter().map(|t| t.kind().text()).collect::<Vec<_>>().join(".")
}

fn or_dash(text: String) -> String {
    if text.is_empty() { "-".into() } else { text }
}

pub fn format_position(position: &Position) -> String {
    let table = position.table.iter().map(|s| join(&s.tiles)).collect::<Vec<_>>().join(",");
    let racks = position.racks.iter().map(|rack| match rack {
        Rack::Known(tiles) => or_dash(join(tiles)),
        Rack::Unknown { unknown } => format!("?{unknown}"),
    });
    let racks = racks.collect::<Vec<_>>().join(";");
    let opened: String = position.opened.iter().map(|o| if *o { '1' } else { '0' }).collect();
    format!("v1/{}/{racks}/{}/{}/{opened}", or_dash(table), position.pool_count, position.current)
}

/// Accepte les combinaisons invalides. Refuse les tuiles inconnues ou en trop.
pub fn parse_position(text: &str) -> Result<Position, String> {
    let fields: Vec<&str> = text.trim().split('/').collect();
    let [version, table, racks, pool, current, opened] = fields[..] else {
        return Err(format!("6 champs attendus, {} reçus", fields.len()));
    };
    if version != "v1" {
        return Err(format!("version inconnue : {version}"));
    }
    let mut used = [0usize; 53];
    let mut tiles = |text: &str| -> Result<Vec<TileId>, String> {
        let parse = |word: &str| {
            let kind = TileKind::parse(word).ok_or(format!("tuile inconnue : {word}"))?;
            let copy = &mut used[usize::from(u8::from(kind))];
            let tile = *kind.tiles().get(*copy).ok_or(format!("tuile en trop : {word}"))?;
            *copy += 1;
            Ok(tile)
        };
        text.split('.').map(parse).collect()
    };
    let mut sets = vec![];
    if table != "-" {
        for (i, set) in table.split(',').enumerate() {
            sets.push(TableSet { id: format!("s{i}"), tiles: tiles(set)? });
        }
    }
    let mut hands = vec![];
    for rack in racks.split(';') {
        hands.push(match rack.strip_prefix('?') {
            Some(count) => Rack::Unknown { unknown: number(count)? },
            None if rack == "-" => Rack::Known(vec![]),
            None => Rack::Known(tiles(rack)?),
        });
    }
    let opened = opened.chars().map(|c| match c {
        '0' => Ok(false),
        '1' => Ok(true),
        _ => Err(format!("ouverture inconnue : {c}")),
    });
    let position = Position {
        table: sets,
        racks: hands,
        pool_count: number(pool)?,
        current: number(current)?,
        opened: opened.collect::<Result<_, _>>()?,
    };
    position.check_players()?;
    Ok(position)
}

fn number(text: &str) -> Result<u8, String> {
    text.parse().ok().filter(|n| *n <= TILE_COUNT).ok_or(format!("nombre inconnu : {text}"))
}

impl Position {
    fn check_players(&self) -> Result<(), String> {
        let players = self.racks.len();
        if !(2..=4).contains(&players) {
            return Err(format!("2 à 4 joueurs attendus, {players} reçus"));
        }
        if self.opened.len() != players || usize::from(self.current) >= players {
            return Err("nombre de joueurs incohérent".into());
        }
        Ok(())
    }
}

/// Ce que voit un joueur, sous forme de position à partager.
pub fn position_of(view: &PlayerView) -> Position {
    let rack = |(player, count): (usize, &u8)| {
        if player == usize::from(view.me) {
            Rack::Known(view.rack.clone())
        } else {
            Rack::Unknown { unknown: *count }
        }
    };
    Position {
        table: view.table.clone(),
        racks: view.rack_counts.iter().enumerate().map(rack).collect(),
        pool_count: view.pool_count,
        current: view.current,
        opened: view.opened.clone(),
    }
}

/// Commence une partie depuis une position : les tuiles inconnues sont distribuées au hasard.
pub fn game_from_position(
    position: &Position,
    seats: Vec<Seat>,
    config: GameConfig,
    seed: &str,
) -> Result<GameState, String> {
    position.check_players()?;
    if seats.len() != position.racks.len() {
        return Err("autant de joueurs que de mains attendus".into());
    }
    for set in &position.table {
        check_set(&set.tiles).map_err(|e| format!("combinaison {} invalide : {e:?}", set.id))?;
    }
    if position
        .racks
        .iter()
        .any(|r| matches!(r, Rack::Known(t) if t.is_empty()) || *r == Rack::Unknown { unknown: 0 })
    {
        return Err("une main est vide : la partie est déjà finie".into());
    }
    let known = position.racks.iter().filter_map(|r| match r {
        Rack::Known(tiles) => Some(tiles),
        Rack::Unknown { .. } => None,
    });
    let known: Vec<TileId> =
        known.chain(position.table.iter().map(|s| &s.tiles)).flatten().copied().collect();
    let mut hidden: Vec<TileId> = TileId::all().filter(|t| !known.contains(t)).collect();
    Rng::from_text(seed).shuffle(&mut hidden);

    let mut racks = vec![];
    for rack in &position.racks {
        racks.push(match rack {
            Rack::Known(tiles) => tiles.clone(),
            Rack::Unknown { unknown } => {
                let rest = hidden.len().checked_sub(usize::from(*unknown));
                hidden.split_off(rest.ok_or("trop de tuiles en main")?)
            }
        });
    }
    // Pioche vide et mains toutes visibles : une finale. Les tuiles absentes sont hors jeu.
    if position.pool_count == 0 && position.racks.iter().all(|r| matches!(r, Rack::Known(_))) {
        hidden.clear();
    }
    if hidden.len() != usize::from(position.pool_count) {
        return Err(format!("la pioche devrait contenir {} tuiles", hidden.len()));
    }
    let state = GameState {
        version: 1,
        seed: seed.into(),
        opened: position.opened.iter().map(|o| *o || config.opening().is_none()).collect(),
        config,
        seats,
        racks,
        table: position.table.clone(),
        pool: hidden,
        current: position.current,
        turn: 0,
        consecutive_passes: 0,
        has_drawn: false,
        result: None,
    };
    state.validate()?;
    Ok(state)
}
