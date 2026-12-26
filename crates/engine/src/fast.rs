//! Quelles tuiles poser ? Le même calcul que `solver.rs`, bien plus vite, mais sans dire comment les ranger
//! et sans minimum de points. Sert aux parties simulées et à la recherche des bons coups.
//!
//! Même programmation dynamique, mais un nombre à la fois au lieu d'une tuile à la fois.
//! Pour un nombre, on choisit combien de tuiles de chaque couleur vont dans des suites ; le reste forme
//! des groupes. Les choix possibles et l'effet de chacun sur les suites sont lus dans des tables.
//!
//! Au plus trois suites passent par une même tuile. Une quatrième demanderait les deux exemplaires et les
//! deux jokers : deux de ces suites se rejoignent alors en une, et le joker libéré va à un bout.

use crate::{Counts, Weights};
use rumikube_core::{Color, TileKind};

/// Au-delà de trois exemplaires d'une tuile (jokers figés), `solver.rs` prend le relais.
const MOST: u8 = 3;
/// Effet impossible dans `EFFECTS`.
const NO: u8 = 0x80;

/// Suites en cours d'une couleur : combien ont une longueur de 1, 2, et 3 ou plus, sur 2 bits chacune.
/// `EFFECTS[tuiles au nombre suivant][et au suivant][suites]` donne, pour 0 à 3 tuiles ajoutées, les
/// nouvelles suites.
static EFFECTS: [[[[u8; 4]; 64]; 4]; 4] = effects();

const fn effects() -> [[[[u8; 4]; 64]; 4]; 4] {
    let mut table = [[[[NO; 4]; 64]; 4]; 4];
    let mut i = 0;
    while i < 4 * 4 * 64 * 4 {
        let (next, after, runs, tiles) = (i >> 10, i >> 8 & 3, i >> 2 & 63, i & 3);
        let (one, two, long) = (runs & 3, runs >> 2 & 3, runs >> 4);
        // Les suites de 1 et 2 doivent continuer ; celles de 3 ou plus continuent si possible.
        if tiles >= one + two {
            let spare = tiles - one - two;
            let extended = if long < spare { long } else { spare };
            let new = spare - extended;
            if new + one <= next && new <= after {
                // Une suite longue que rien ne peut prolonger est terminée.
                let long = if two + extended < next { two + extended } else { next };
                table[next][after][runs][tiles] = (new | one << 2 | long << 4) as u8;
            }
        }
        i += 1;
    }
    table
}

/// Un choix pour un nombre.
#[derive(Clone, Copy)]
struct Choice {
    /// Jetons de chaque couleur qui vont dans des suites. Un jeton est une tuile ou un joker.
    runs: [u8; 4],
    /// Tuiles de la main posées, par couleur, puis en tout.
    played: [u8; 4],
    total: u8,
    /// Jokers tenant la place de chaque couleur.
    jokers: [u8; 4],
}

#[derive(Clone, Copy)]
struct Node {
    /// Les suites en cours, 8 bits par couleur. Les jokers déjà placés occupent les bits 6 et 14.
    runs: u32,
    score: i32,
    previous: u32,
    choice: u32,
}

fn joker_bits(jokers: usize) -> u32 {
    (jokers as u32 & 1) << 6 | (jokers as u32 >> 1) << 14
}

fn jokers_in(runs: u32) -> usize {
    (runs >> 6 & 1 | runs >> 13 & 2) as usize
}

/// Couples « tuiles de la table, avec la main » d'une couleur : 10 en tout, de (0, 0) à (3, 3).
const PAIRS: usize = 10;
const COUNTS: usize = PAIRS * PAIRS * PAIRS * PAIRS;

/// Les choix de chaque nombre, calculés à la première demande.
#[derive(Default)]
struct Book {
    /// Début et fin dans `choices`, plus un. `(0, 0)` : pas encore demandé.
    known: Vec<(u32, u32)>,
    choices: Vec<Choice>,
}

impl Book {
    /// Les choix plaçant exactement `jokers` jokers à ce nombre. `keep_all` : toutes les façons de poser ;
    /// sinon, avec les mêmes suites, seulement celle qui pose le plus de tuiles.
    fn look_up(&mut self, need: [u8; 4], have: [u8; 4], jokers: usize, keep_all: bool) -> (usize, usize) {
        if self.known.is_empty() {
            self.known = vec![(0, 0); 3 * COUNTS];
        }
        let pair = |c: usize| usize::from(have[c] * (have[c] + 1) / 2 + need[c]);
        let at = (0..4).fold(jokers, |all, c| all * PAIRS + pair(c));
        if self.known[at] == (0, 0) {
            let from = self.choices.len();
            let empty = Choice { runs: [0; 4], played: [0; 4], total: 0, jokers: [0; 4] };
            self.fill(0, empty, [0; 4], (need, have), jokers as u8, from, keep_all);
            self.known[at] = (from as u32 + 1, self.choices.len() as u32 + 1);
        }
        let (from, to) = self.known[at];
        (from as usize - 1, to as usize - 1)
    }

    /// Choisit pour `color`, puis pour les couleurs suivantes.
    #[allow(clippy::too_many_arguments)]
    fn fill(
        &mut self,
        color: usize,
        mut choice: Choice,
        mut groups: [u8; 4],
        (need, have): ([u8; 4], [u8; 4]),
        jokers: u8,
        from: usize,
        keep_all: bool,
    ) {
        if color == 4 {
            let (most, sum) = (*groups.iter().max().expect("quatre couleurs"), groups.iter().sum::<u8>());
            if jokers > 0 || 3 * most.max(sum.div_ceil(4)) > sum {
                return;
            }
            choice.total = choice.played.iter().sum();
            let same = |c: &Choice| c.runs == choice.runs && (!keep_all || c.played == choice.played);
            match self.choices[from..].iter_mut().find(|c| same(c)) {
                Some(known) if choice.total > known.total => *known = choice,
                Some(_) => {}
                None => self.choices.push(choice),
            }
            return;
        }
        for real in need[color]..=have[color] {
            for held in 0..=jokers {
                let tokens = real + held;
                for group in tokens.saturating_sub(MOST)..=tokens.min(MOST) {
                    choice.runs[color] = tokens - group;
                    choice.played[color] = real - need[color];
                    choice.jokers[color] = held;
                    groups[color] = group;
                    self.fill(color + 1, choice, groups, (need, have), jokers - held, from, keep_all);
                }
            }
        }
    }
}

#[derive(Default)]
pub(crate) struct Fast {
    /// Quand poser ne coûte rien et que les couleurs d'un nombre valent autant, puis dans le cas général.
    simple: Book,
    general: Book,
    /// Choix du nombre en cours : jetons des suites, score, indice dans le livre.
    options: Vec<([u8; 4], i32, u32)>,
    nodes: Vec<Node>,
    /// Table de hachage d'une couche : numéro de couche et indice du nœud.
    slots: Vec<(u32, u32)>,
    stamp: u32,
}

/// En dessous, comparer un par un va plus vite que hacher.
const FEW: usize = 8;

pub(crate) enum Found {
    /// Tuiles posées, et tuiles que représentent les jokers placés.
    Best(Counts, Vec<TileKind>),
    Impossible,
    /// Ce cas dépasse ce solveur.
    TooHard,
}

impl Fast {
    /// Le meilleur ensemble de tuiles de `hand` à poser en gardant une table valide.
    pub fn best(&mut self, table: &Counts, hand: &[u8; 53], weights: &Weights) -> Found {
        let have: [u8; 52] = std::array::from_fn(|kind| table.0[kind] + hand[kind]);
        let jokers = usize::from(table.jokers() + hand[52]);
        if jokers > 2 || have.iter().any(|n| *n > MOST) {
            return Found::TooHard;
        }
        if self.slots.is_empty() {
            self.slots = vec![(0, 0); 1 << 10];
        }
        let is_simple = (0..13).all(|n| weights[n] >= 0 && (1..4).all(|c| weights[n] == weights[n + 13 * c]));
        self.nodes.clear();
        self.nodes.push(Node { runs: 0, score: 0, previous: 0, choice: 0 });
        let mut layer = 0;
        let mut numbers = [0u8; 13];
        let mut layers = 0;
        for number in 0..13 {
            let kinds = [number, number + 13, number + 26, number + 39];
            let here = kinds.map(|kind| have[kind]);
            // Rien à ce nombre : aucune suite n'est en cours, sinon elle n'aurait pas pu arriver ici.
            if jokers == 0 && here == [0; 4] {
                continue;
            }
            let need = kinds.map(|kind| table.0[kind]);
            // `ends[j]` : fin des choix qui placent au plus `j` jokers.
            let mut ends = [0; 3];
            self.options.clear();
            for (placed, end) in ends.iter_mut().enumerate().take(jokers + 1) {
                self.list_options(need, here, placed, is_simple, kinds.map(|kind| weights[kind]));
                *end = self.options.len();
            }
            // Un joker libre peut prolonger n'importe quelle suite.
            let ahead = |c: usize, by: usize, spare: usize| {
                if number + by < 13 { (usize::from(have[kinds[c] + by]) + spare).min(3) } else { 0 }
            };
            let effects: [[&[[u8; 4]; 64]; 4]; 3] = std::array::from_fn(|spare| {
                std::array::from_fn(|c| &EFFECTS[ahead(c, 1, spare)][ahead(c, 2, spare)])
            });

            let start = self.nodes.len();
            self.next_stamp();
            for previous in layer..start {
                let Node { runs, score, .. } = self.nodes[previous];
                let used = jokers_in(runs);
                let mut from = 0;
                for placed in 0..=jokers - used {
                    let effects = &effects[jokers - used - placed];
                    let rows: [[u8; 4]; 4] =
                        std::array::from_fn(|c| effects[c][(runs >> (8 * c) & 63) as usize]);
                    let bits = joker_bits(used + placed);
                    for i in from..ends[placed] {
                        let (tokens, gain, choice) = self.options[i];
                        let new =
                            u32::from_le_bytes(std::array::from_fn(|c| rows[c][usize::from(tokens[c] & 3)]));
                        if new & 0x8080_8080 != 0 {
                            continue;
                        }
                        let node =
                            Node { runs: new | bits, score: score + gain, previous: previous as u32, choice };
                        self.insert(start, node);
                    }
                    from = ends[placed];
                }
            }
            if self.nodes.len() == start {
                return Found::Impossible;
            }
            layer = start;
            numbers[layers] = number as u8;
            layers += 1;
        }
        // Après le 13, toutes les suites sont finies : reste à choisir combien de jokers sont posés.
        let table_jokers = usize::from(table.jokers());
        let last = (layer..self.nodes.len())
            .filter(|i| jokers_in(self.nodes[*i].runs) >= table_jokers)
            .max_by_key(|i| {
                let Node { runs, score, .. } = self.nodes[*i];
                score + weights[52] * (jokers_in(runs) - table_jokers) as i32
            });
        let Some(mut at) = last else { return Found::Impossible };
        let mut played = Counts::EMPTY;
        played.0[52] = (jokers_in(self.nodes[at].runs) - table_jokers) as u8;
        let mut stands_for = vec![];
        let book = if is_simple { &self.simple } else { &self.general };
        for number in numbers[..layers].iter().rev() {
            let Node { choice, previous, .. } = self.nodes[at];
            let choice = &book.choices[choice as usize];
            for color in 0..4 {
                played.0[13 * color + usize::from(*number)] = choice.played[color];
                for _ in 0..choice.jokers[color] {
                    stands_for.push(TileKind::new(Color::ALL[color], number + 1));
                }
            }
            at = previous as usize;
        }
        Found::Best(played, stands_for)
    }

    /// États explorés par le dernier appel.
    pub fn work(&self) -> u32 {
        self.nodes.len() as u32
    }

    /// Ajoute à `options` les choix qui placent `placed` jokers. Avec les mêmes suites, le meilleur seul.
    fn list_options(
        &mut self,
        need: [u8; 4],
        have: [u8; 4],
        placed: usize,
        is_simple: bool,
        weights: [i32; 4],
    ) {
        let first = self.options.len();
        let book = if is_simple { &mut self.simple } else { &mut self.general };
        let (from, to) = book.look_up(need, have, placed, !is_simple);
        for (i, choice) in (from as u32..).zip(&book.choices[from..to]) {
            if is_simple {
                self.options.push((choice.runs, i32::from(choice.total) * weights[0], i));
                continue;
            }
            let gain = (0..4).map(|c| i32::from(choice.played[c]) * weights[c]).sum();
            match self.options[first..].iter_mut().find(|known| known.0 == choice.runs) {
                Some(known) if gain > known.1 => *known = (choice.runs, gain, i),
                Some(_) => {}
                None => self.options.push((choice.runs, gain, i)),
            }
        }
    }

    fn next_stamp(&mut self) {
        self.stamp = self.stamp.wrapping_add(1);
        if self.stamp == 0 {
            self.slots.fill((0, 0));
            self.stamp = 1;
        }
    }

    /// Garde le meilleur nœud pour chaque état de la couche, qui commence à `start`.
    #[inline]
    fn insert(&mut self, start: usize, node: Node) {
        let layer = &mut self.nodes[start..];
        if layer.len() < FEW {
            match layer.iter_mut().find(|known| known.runs == node.runs) {
                Some(known) if node.score > known.score => *known = node,
                Some(_) => {}
                None => {
                    self.nodes.push(node);
                    if self.nodes.len() - start == FEW {
                        (start..self.nodes.len()).for_each(|i| self.index(i));
                    }
                }
            }
            return;
        }
        let mask = self.slots.len() - 1;
        let mut slot = slot_of(node.runs) & mask;
        loop {
            let (stamp, at) = self.slots[slot];
            if stamp != self.stamp {
                break;
            }
            let known = &mut self.nodes[at as usize];
            if known.runs == node.runs {
                if node.score > known.score {
                    *known = node;
                }
                return;
            }
            slot = (slot + 1) & mask;
        }
        self.slots[slot] = (self.stamp, self.nodes.len() as u32);
        self.nodes.push(node);
        if (self.nodes.len() - start) * 2 > self.slots.len() {
            self.slots = vec![(0, 0); self.slots.len() * 4];
            self.stamp = 1;
            (start..self.nodes.len()).for_each(|i| self.index(i));
        }
    }

    /// Ajoute à la table de hachage un nœud qui n'y est pas.
    fn index(&mut self, at: usize) {
        let mask = self.slots.len() - 1;
        let mut slot = slot_of(self.nodes[at].runs) & mask;
        while self.slots[slot].0 == self.stamp {
            slot = (slot + 1) & mask;
        }
        self.slots[slot] = (self.stamp, at as u32);
    }
}

fn slot_of(runs: u32) -> usize {
    (runs.wrapping_mul(0x9e37_79b1) >> 16) as usize
}
