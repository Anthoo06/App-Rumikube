use crate::{Color, TileId, TileKind};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SetError {
    TooShort,
    TooLong,
    Mixed,
    DuplicateColor,
    Gap,
    OutOfRange,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SetKind {
    Group,
    Run,
}

/// Une combinaison valide. `represents` donne, dans l'ordre, la tuile que chacune représente.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SetInfo {
    pub kind: SetKind,
    pub points: u32,
    pub represents: Vec<TileKind>,
}

/// Contrôle une combinaison. L'ordre compte pour une suite, qui doit être croissante.
/// Si les jokers permettent un groupe et une suite, on retient la lecture qui vaut le plus.
pub fn check_set(tiles: &[TileId]) -> Result<SetInfo, SetError> {
    if tiles.len() < 3 {
        return Err(SetError::TooShort);
    }
    match (check_group(tiles), check_run(tiles)) {
        (Ok(group), Ok(run)) => Ok(if group.points >= run.points { group } else { run }),
        (Ok(set), Err(_)) | (Err(_), Ok(set)) => Ok(set),
        // Une erreur « mixte » veut dire que cette lecture n'a pas de sens : l'autre explique mieux.
        (Err(SetError::Mixed), Err(reason)) => Err(reason),
        (Err(reason), Err(_)) => Err(reason),
    }
}

fn faces(tiles: &[TileId]) -> impl Iterator<Item = (usize, Color, u8)> {
    tiles.iter().enumerate().filter_map(|(i, t)| t.kind().face().map(|(c, n)| (i, c, n)))
}

fn check_group(tiles: &[TileId]) -> Result<SetInfo, SetError> {
    let (_, _, number) = faces(tiles).next().ok_or(SetError::Mixed)?;
    let mut free = Color::ALL.to_vec();
    let mut duplicate = false;
    for (_, color, n) in faces(tiles) {
        if n != number {
            return Err(SetError::Mixed);
        }
        match free.iter().position(|&c| c == color) {
            Some(i) => _ = free.remove(i),
            None => duplicate = true,
        }
    }
    if duplicate {
        return Err(SetError::DuplicateColor);
    }
    if tiles.len() > 4 {
        return Err(SetError::TooLong);
    }
    let mut free = free.into_iter();
    let represents = tiles
        .iter()
        .map(|t| {
            if t.is_joker() {
                TileKind::new(free.next().expect("au plus 4 tuiles"), number)
            } else {
                t.kind()
            }
        })
        .collect();
    Ok(SetInfo { kind: SetKind::Group, points: u32::from(number) * tiles.len() as u32, represents })
}

fn check_run(tiles: &[TileId]) -> Result<SetInfo, SetError> {
    let (first, color, number) = faces(tiles).next().ok_or(SetError::Mixed)?;
    if faces(tiles).any(|(_, c, _)| c != color) {
        return Err(SetError::Mixed);
    }
    let start = i32::from(number) - first as i32;
    if faces(tiles).any(|(i, _, n)| i32::from(n) != start + i as i32) {
        return Err(SetError::Gap);
    }
    if start < 1 || start + tiles.len() as i32 - 1 > 13 {
        return Err(SetError::OutOfRange);
    }
    let numbers = (start as u8..).take(tiles.len());
    let represents: Vec<_> = numbers.clone().map(|n| TileKind::new(color, n)).collect();
    Ok(SetInfo { kind: SetKind::Run, points: numbers.map(u32::from).sum(), represents })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// "R5 R6 J" ; un second exemplaire s'écrit avec une apostrophe : "R5'".
    fn tiles(text: &str) -> Vec<TileId> {
        let mut jokers = 104..;
        text.split(' ')
            .map(|word| {
                if word == "J" {
                    return TileId::try_from(jokers.next().unwrap()).unwrap();
                }
                let color = Color::ALL["KRBO".find(&word[..1]).unwrap()];
                let copy = word.ends_with('\'') as usize;
                TileKind::new(color, word[1..].trim_end_matches('\'').parse().unwrap()).tiles()[copy]
            })
            .collect()
    }

    fn valid(text: &str) -> (SetKind, u32) {
        let set = check_set(&tiles(text)).unwrap_or_else(|e| panic!("{text} : {e:?}"));
        (set.kind, set.points)
    }

    #[test]
    fn accepts_groups() {
        assert_eq!(valid("K9 B9 O9"), (SetKind::Group, 27));
        assert_eq!(valid("K9 R9 B9 O9"), (SetKind::Group, 36));
        assert_eq!(valid("K9 J O9"), (SetKind::Group, 27));
    }

    #[test]
    fn accepts_runs() {
        assert_eq!(valid("R5 R6 R7"), (SetKind::Run, 18));
        assert_eq!(valid("R5 R6 J R8"), (SetKind::Run, 26));
        assert_eq!(valid("J B2 B3"), (SetKind::Run, 6));
        assert_eq!(valid("K1 K2 K3 K4 K5 K6 K7 K8 K9 K10 K11 K12 K13"), (SetKind::Run, 91));
    }

    #[test]
    fn joker_represents_the_missing_tile() {
        let set = check_set(&tiles("R5 J R7")).unwrap();
        assert_eq!(set.represents[1], TileKind::new(Color::Red, 6));
        let set = check_set(&tiles("J R9 O9")).unwrap();
        assert_eq!(set.represents[0], TileKind::new(Color::Black, 9));
    }

    #[test]
    fn two_jokers_take_the_most_valuable_reading() {
        assert_eq!(valid("J J K5"), (SetKind::Group, 15));
        assert_eq!(valid("K5 J J"), (SetKind::Run, 18));
        assert_eq!(valid("K13 J J"), (SetKind::Group, 39));
        assert_eq!(valid("J J K1"), (SetKind::Group, 3));
    }

    #[test]
    fn explains_why_a_set_is_invalid() {
        for (text, reason) in [
            ("R5 R6", SetError::TooShort),
            ("K9 R9 B9 O9 J", SetError::TooLong),
            ("R5 B6 K9", SetError::Mixed),
            ("K9 K9' B9", SetError::DuplicateColor),
            ("K9 K9' J", SetError::DuplicateColor),
            ("R5 R6 R8", SetError::Gap),
            ("R7 R6 R5", SetError::Gap),
            ("R12 R13 J", SetError::OutOfRange),
            ("J R1 R2", SetError::OutOfRange),
            ("R12 R13 R1", SetError::Gap),
        ] {
            assert_eq!(check_set(&tiles(text)), Err(reason), "{text}");
        }
    }

    #[test]
    fn only_jokers_is_an_error_and_not_a_panic() {
        let joker = TileId::try_from(104).unwrap();
        assert_eq!(check_set(&[joker; 3]), Err(SetError::Mixed));
        assert_eq!(check_set(&[]), Err(SetError::TooShort));
    }
}
