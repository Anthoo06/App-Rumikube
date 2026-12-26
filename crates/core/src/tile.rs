use serde::{Deserialize, Serialize};

pub const TILE_COUNT: u8 = 106;
pub const JOKER_KIND: TileKind = TileKind(52);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Color {
    Black,
    Red,
    Blue,
    Orange,
}

impl Color {
    pub const ALL: [Color; 4] = [Color::Black, Color::Red, Color::Blue, Color::Orange];
}

/// Une tuile physique, de 0 à 105. Les jokers sont 104 et 105.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub struct TileId(u8);

/// Une sorte de tuile, de 0 à 52. Les deux exemplaires partagent la même sorte.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub struct TileKind(u8);

impl TileId {
    /// Les 106 tuiles, dans l'ordre.
    pub fn all() -> impl Iterator<Item = TileId> {
        (0..TILE_COUNT).map(TileId)
    }

    pub fn kind(self) -> TileKind {
        TileKind(self.0 >> 1)
    }

    pub fn is_joker(self) -> bool {
        self.kind() == JOKER_KIND
    }
}

impl TileKind {
    /// `number` va de 1 à 13.
    pub fn new(color: Color, number: u8) -> Self {
        assert!((1..=13).contains(&number), "nombre hors limites : {number}");
        TileKind(color as u8 * 13 + number - 1)
    }

    /// Couleur et nombre, ou `None` pour un joker.
    pub fn face(self) -> Option<(Color, u8)> {
        (self != JOKER_KIND).then(|| (Color::ALL[(self.0 / 13) as usize], self.0 % 13 + 1))
    }

    /// Les deux tuiles physiques de cette sorte.
    pub fn tiles(self) -> [TileId; 2] {
        [TileId(self.0 * 2), TileId(self.0 * 2 + 1)]
    }
}

impl TryFrom<u8> for TileId {
    type Error = String;
    fn try_from(id: u8) -> Result<Self, String> {
        if id < TILE_COUNT { Ok(TileId(id)) } else { Err(format!("tuile inconnue : {id}")) }
    }
}

impl TryFrom<u8> for TileKind {
    type Error = String;
    fn try_from(kind: u8) -> Result<Self, String> {
        if kind <= JOKER_KIND.0 { Ok(TileKind(kind)) } else { Err(format!("sorte inconnue : {kind}")) }
    }
}

impl From<TileId> for u8 {
    fn from(id: TileId) -> u8 {
        id.0
    }
}

impl From<TileKind> for u8 {
    fn from(kind: TileKind) -> u8 {
        kind.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbering_matches_the_contract() {
        assert_eq!(u8::from(TileKind::new(Color::Black, 1)), 0);
        assert_eq!(u8::from(TileKind::new(Color::Red, 7)), 19);
        assert_eq!(u8::from(TileKind::new(Color::Orange, 13)), 51);
        assert_eq!(JOKER_KIND.tiles().map(u8::from), [104, 105]);
    }

    #[test]
    fn every_tile_belongs_to_its_kind() {
        for kind in (0..=52).map(|k| TileKind::try_from(k).unwrap()) {
            for tile in kind.tiles() {
                assert_eq!(tile.kind(), kind);
                assert_eq!(tile.is_joker(), kind.face().is_none());
            }
            if let Some((color, number)) = kind.face() {
                assert_eq!(TileKind::new(color, number), kind);
            }
        }
    }

    #[test]
    fn out_of_range_values_are_rejected() {
        assert!(TileId::try_from(106).is_err());
        assert!(TileKind::try_from(53).is_err());
    }
}
