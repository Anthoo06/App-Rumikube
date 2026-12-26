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

/// Met des tuiles en vrac dans l'ordre valide qui vaut le plus, ou `None` s'il n'y en a pas.
pub fn arrange_set(tiles: &[TileId]) -> Option<Vec<TileId>> {
    // L'ordre reçu suffit pour un groupe.
    [Some(tiles.to_vec()), arrange_run(tiles)]
        .into_iter()
        .flatten()
        .filter_map(|order| check_set(&order).ok().map(|set| (set.points, order)))
        .max_by_key(|(points, _)| *points)
        .map(|(_, order)| order)
}

/// Trie les nombres et bouche les trous avec les jokers. Le résultat reste à contrôler.
fn arrange_run(tiles: &[TileId]) -> Option<Vec<TileId>> {
    let (mut jokers, mut plain): (Vec<_>, Vec<_>) = tiles.iter().copied().partition(|t| t.is_joker());
    plain.sort();
    let number = |t: TileId| t.kind().face().map(|(_, n)| n);
    let mut order: Vec<TileId> = Vec::with_capacity(tiles.len());
    let mut last = None;
    for tile in plain {
        let n = number(tile)?;
        for _ in last.map_or(n, |l| l + 1)..n {
            order.push(jokers.pop()?);
        }
        order.push(tile);
        last = Some(n);
    }
    // Les jokers restants valent plus à la fin, sauf s'il n'y a plus de place après 13.
    let mut end = last?;
    for joker in jokers {
        if end < 13 {
            order.push(joker);
            end += 1;
        } else {
            order.insert(0, joker);
        }
    }
    Some(order)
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

    fn arranged(text: &str) -> Option<u32> {
        let input = tiles(text);
        let order = arrange_set(&input)?;
        let sorted = |mut t: Vec<TileId>| {
            t.sort();
            t
        };
        assert_eq!(sorted(order.clone()), sorted(input), "{text}");
        Some(check_set(&order).unwrap().points)
    }

    #[test]
    fn arranges_loose_tiles() {
        assert_eq!(arranged("R7 R5 R6"), Some(18));
        assert_eq!(arranged("J R8 R5 R6"), Some(26));
        assert_eq!(arranged("J R5 R6"), Some(18));
        assert_eq!(arranged("J R13 R12"), Some(36));
        assert_eq!(arranged("R12 J R13 J"), Some(46));
        assert_eq!(arranged("R9 J J R5"), None);
        assert_eq!(arranged("J J K5"), Some(18));
        assert_eq!(arranged("J J K13"), Some(39));
        assert_eq!(arranged("O9 J K9"), Some(27));
        assert_eq!(arranged("R5 R5' R6"), None);
        assert_eq!(arranged("R5 B6 R7"), None);
        assert_eq!(arranged("J J"), None);
    }

    /// Sur tous les triplets, et sur des quadruplets : ranger trouve le même maximum qu'essayer tous les ordres.
    #[test]
    fn arranging_matches_brute_force() {
        fn best(rest: &mut Vec<TileId>, order: &mut Vec<TileId>) -> Option<u32> {
            if rest.is_empty() {
                return check_set(order).ok().map(|set| set.points);
            }
            let mut found = None;
            for i in 0..rest.len() {
                order.push(rest.remove(i));
                found = found.max(best(rest, order));
                rest.insert(i, order.pop().unwrap());
            }
            found
        }
        // Deux couleurs, les bords (1, 2, 12, 13) et le milieu, et les deux jokers.
        let mut pool: Vec<TileId> = [Color::Black, Color::Red]
            .into_iter()
            .flat_map(|c| [1, 2, 3, 6, 7, 8, 11, 12, 13].map(|n| TileKind::new(c, n).tiles()[0]))
            .collect();
        pool.push(TileKind::new(Color::Black, 7).tiles()[1]);
        pool.push(TileKind::new(Color::Blue, 7).tiles()[0]);
        pool.extend(crate::JOKER_KIND.tiles());
        let n = pool.len();
        for a in 0..n {
            for b in a + 1..n {
                for c in b + 1..n {
                    for d in c + 1..=n {
                        let mut set = vec![pool[c], pool[a], pool[b]];
                        set.extend(pool.get(d)); // d == n : triplet
                        let points = arrange_set(&set).map(|order| check_set(&order).unwrap().points);
                        assert_eq!(points, best(&mut set.clone(), &mut vec![]), "{set:?}");
                    }
                }
            }
        }
    }

    #[test]
    fn only_jokers_is_an_error_and_not_a_panic() {
        let joker = TileId::try_from(104).unwrap();
        assert_eq!(check_set(&[joker; 3]), Err(SetError::Mixed));
        assert_eq!(check_set(&[]), Err(SetError::TooShort));
    }
}
