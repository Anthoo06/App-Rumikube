//! Solveur exact : quelles tuiles peut-on poser en laissant une table valide ?
//!
//! Programmation dynamique sur les nombres 1 à 13 et, pour chacun, sur les quatre couleurs.
//! L'état retient, par couleur, combien de suites en cours ont une longueur de 1, 2, ou 3 et plus.
//!
//! Vocabulaire : un « jeton » est une place dans une combinaison, tenue par une vraie tuile ou un joker.
//! À une couleur et un nombre donnés, `runs` jetons vont dans des suites et `group` dans des groupes.
//! Avec les jokers, il peut y avoir plus de deux jetons, donc plus de deux suites en parallèle.
//!
//! Une suite de 3 ou plus qui peut continuer continue : elle peut toujours s'arrêter plus tard,
//! donc la prolonger n'est jamais pire que de commencer une nouvelle suite avec la même tuile.

use rumikube_core::{Color, JOKER_KIND, TileId, TileKind};

/// Nombre d'exemplaires de chaque sorte, de 0 à 2.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Counts(pub [u8; 53]);

impl std::ops::AddAssign<&Counts> for Counts {
    fn add_assign(&mut self, other: &Counts) {
        self.0.iter_mut().zip(other.0).for_each(|(a, b)| *a += b);
    }
}

impl std::ops::SubAssign<&Counts> for Counts {
    fn sub_assign(&mut self, other: &Counts) {
        self.0.iter_mut().zip(other.0).for_each(|(a, b)| *a -= b);
    }
}

impl Counts {
    pub fn add(&mut self, kind: TileKind) {
        self.0[index(kind)] += 1;
    }

    /// Prend dans `tiles` les tuiles correspondant à ce compte.
    pub fn pick(mut self, tiles: &[TileId]) -> Vec<TileId> {
        let take = |tile: &&TileId| {
            let count = &mut self.0[index(tile.kind())];
            let taken = *count > 0;
            *count -= u8::from(taken);
            taken
        };
        tiles.iter().filter(take).copied().collect()
    }

    pub const EMPTY: Counts = Counts([0; 53]);

    pub fn of<'a>(tiles: impl IntoIterator<Item = &'a TileId>) -> Self {
        let mut counts = Self::EMPTY;
        for tile in tiles {
            counts.0[index(tile.kind())] += 1;
        }
        counts
    }

    pub fn total(&self) -> u32 {
        self.0.iter().map(|c| u32::from(*c)).sum()
    }

    pub fn jokers(&self) -> u8 {
        self.0[index(JOKER_KIND)]
    }
}

fn index(kind: TileKind) -> usize {
    usize::from(u8::from(kind))
}

/// Gain à poser une tuile de chaque sorte.
pub type Weights = [i32; 53];

/// Poser le plus de tuiles possible, puis le plus de points.
pub fn most_tiles() -> Weights {
    std::array::from_fn(|kind| 1000 + if kind == 52 { 30 } else { kind as i32 % 13 + 1 })
}

/// Rôle des tuiles dans la table actuelle, pour la changer le moins possible.
/// Chaque jeton qui garde son rôle ajoute 2 au score, chaque lien de suite conservé ajoute 3.
#[derive(Clone, Debug)]
pub struct Habits {
    pub runs: [u8; 52],
    pub groups: [u8; 52],
    /// Jokers représentant cette tuile.
    pub jokers: [u8; 52],
    /// Suites où cette tuile est précédée de celle d'avant.
    pub links: [u8; 52],
}

impl Habits {
    fn bonus(&self, kind: usize, choice: Choice, links: u8) -> i32 {
        let kept = choice.runs.min(self.runs[kind])
            + choice.group.min(self.groups[kind])
            + choice.jokers.min(self.jokers[kind]);
        2 * i32::from(kept) + 3 * i32::from(links.min(self.links[kind]))
    }
}

pub struct Problem<'a> {
    /// Tuiles à placer absolument (la table).
    pub required: Counts,
    /// Tuiles que l'on peut placer (la main).
    pub optional: Counts,
    pub weights: &'a Weights,
    /// Points minimum de l'ensemble, jokers comptés à la valeur représentée. 0 hors ouverture.
    pub min_points: u8,
    pub habits: Option<&'a Habits>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Solution {
    pub score: i32,
    /// Tuiles facultatives placées.
    pub played: Counts,
    /// Combinaisons, suites dans l'ordre. Un joker est `JOKER_KIND`.
    pub sets: Vec<Vec<TileKind>>,
    /// Tuiles que représentent les jokers placés.
    pub jokers: Vec<TileKind>,
}

/// État compacté : 9 bits par couleur (nombre de suites de longueur 1, 2, 3+), puis le reste.
type Key = u64;
const JOKERS: u32 = 36;
const POINTS: u32 = 38;
const GROUP_MAX: u32 = 44;
const GROUP_SUM: u32 = 46;
const RUNS_MASK: u64 = (1 << 36) - 1;

#[derive(Clone, Copy)]
struct Node {
    key: Key,
    score: i32,
    previous: u32,
    choice: Choice,
}

impl Node {
    const START: Node =
        Node { key: 0, score: 0, previous: 0, choice: Choice { runs: 0, group: 0, jokers: 0 } };
}

#[derive(Clone, Copy, Default)]
struct Choice {
    runs: u8,
    group: u8,
    jokers: u8,
}

/// Garde ses tampons d'un appel à l'autre : à réutiliser dans les boucles.
#[derive(Default)]
pub struct Solver {
    nodes: Vec<Node>,
    slots: Vec<(u32, u32)>,
    stamp: u32,
    layer_start: usize,
}

/// Vrai si aucune tuile facultative ne peut servir. Très rapide, mais « faux » ne garantit rien.
pub fn nothing_fits(required: &Counts, optional: &Counts) -> bool {
    usable(required, optional).iter().all(|c| *c == 0)
}

impl Solver {
    pub fn new() -> Self {
        Self::default()
    }

    /// Meilleure façon de placer toutes les tuiles obligatoires, ou `None` si c'est impossible.
    pub fn solve(&mut self, problem: &Problem) -> Option<Solution> {
        let last = self.search(problem)?;
        Some(self.rebuild(problem, last))
    }

    /// États explorés par le dernier appel : une mesure du travail qui ne dépend pas de la machine.
    pub fn work(&self) -> u32 {
        self.nodes.len() as u32
    }

    /// Peut-on former des combinaisons avec exactement ces tuiles ?
    pub fn is_feasible(&mut self, tiles: &Counts) -> bool {
        self.exists(&Problem {
            required: *tiles,
            optional: Counts::EMPTY,
            weights: &[0; 53],
            min_points: 0,
            habits: None,
        })
    }

    /// Y a-t-il au moins une solution ? Cherche en profondeur et s'arrête à la première :
    /// bien plus rapide que `best_score` sur une grande table.
    pub fn exists(&mut self, problem: &Problem) -> bool {
        const LAYER: u32 = 56;
        let steps = steps(problem);
        self.nodes.clear();
        self.begin_layer();
        // Tous les états vus restent dans `nodes`, avec leur couche dans la clé : un état revu a déjà échoué.
        self.insert(Node::START);
        let mut stack = vec![0u32];
        while let Some(at) = stack.pop() {
            let mut node = self.nodes[at as usize];
            let layer = (node.key >> LAYER) as usize;
            node.key &= (1 << LAYER) - 1;
            if layer == steps.len() {
                if is_complete(node.key, problem) {
                    return true;
                }
                continue;
            }
            expand(at, node, &steps[layer], |next| {
                let known = self.nodes.len();
                self.insert(Node { key: next.key | (layer as u64 + 1) << LAYER, score: 0, ..next });
                if self.nodes.len() > known {
                    stack.push(known as u32);
                }
            });
        }
        false
    }

    /// Score de la meilleure solution, sans la reconstruire.
    pub fn best_score(&mut self, problem: &Problem) -> Option<i32> {
        self.search(problem).map(|(_, score)| score)
    }

    /// Rend l'indice du dernier nœud et le score.
    fn search(&mut self, problem: &Problem) -> Option<(u32, i32)> {
        assert!(problem.min_points < 64);
        let steps = steps(problem);
        self.nodes.clear();
        self.nodes.push(Node::START);
        let mut layer = 0..1;
        for step in &steps {
            let start = self.nodes.len();
            self.begin_layer();
            for i in layer {
                expand(i as u32, self.nodes[i], step, |node| self.insert(node));
            }
            layer = start..self.nodes.len();
            if layer.is_empty() {
                return None;
            }
        }
        let table_jokers = problem.required.jokers();
        let joker_weight = problem.weights[52];
        layer
            .filter_map(|i| {
                let Node { key, score, .. } = self.nodes[i];
                let jokers = (key >> JOKERS & 3) as u8;
                is_complete(key, problem)
                    .then(|| (i as u32, score + joker_weight * i32::from(jokers - table_jokers)))
            })
            .max_by_key(|(i, score)| (*score, std::cmp::Reverse(*i)))
    }

    fn begin_layer(&mut self) {
        if self.slots.is_empty() {
            self.slots = vec![(0, 0); 1 << 10];
        }
        self.stamp = self.stamp.wrapping_add(1);
        if self.stamp == 0 {
            self.slots.fill((0, 0));
            self.stamp = 1;
        }
        self.layer_start = self.nodes.len();
    }

    /// Garde le meilleur nœud pour chaque état de la couche.
    fn insert(&mut self, node: Node) {
        if (self.nodes.len() - self.layer_start) * 2 >= self.slots.len() {
            self.grow();
        }
        let mask = self.slots.len() - 1;
        let mut slot = slot_of(node.key) & mask;
        loop {
            let (stamp, at) = self.slots[slot];
            if stamp != self.stamp {
                self.slots[slot] = (self.stamp, self.nodes.len() as u32);
                self.nodes.push(node);
                return;
            }
            let known = &mut self.nodes[at as usize];
            if known.key == node.key {
                if node.score > known.score {
                    *known = node;
                }
                return;
            }
            slot = (slot + 1) & mask;
        }
    }

    fn grow(&mut self) {
        let size = self.slots.len() * 4;
        self.slots = vec![(0, 0); size];
        self.stamp = 1;
        for i in self.layer_start..self.nodes.len() {
            let mut slot = slot_of(self.nodes[i].key) & (size - 1);
            while self.slots[slot].0 == self.stamp {
                slot = (slot + 1) & (size - 1);
            }
            self.slots[slot] = (self.stamp, i as u32);
        }
    }

    fn rebuild(&self, problem: &Problem, (last, score): (u32, i32)) -> Solution {
        let mut choices = [[Choice::default(); 4]; 13];
        let mut node = last;
        for number in (0..13).rev() {
            for color in (0..4).rev() {
                choices[number][color] = self.nodes[node as usize].choice;
                node = self.nodes[node as usize].previous;
            }
        }
        let mut played = Counts::EMPTY;
        let mut sets = vec![];
        let mut open: [Vec<Vec<TileKind>>; 4] = Default::default();
        let mut jokers = vec![];
        for (number, choices) in choices.iter().enumerate() {
            let mut group_tokens: Vec<TileKind> = vec![];
            let mut widest = 0;
            for (color, choice) in choices.iter().enumerate() {
                let kind = TileKind::new(Color::ALL[color], number as u8 + 1);
                let real = choice.runs + choice.group - choice.jokers;
                played.0[index(kind)] = real - problem.required.0[index(kind)];
                jokers.resize(jokers.len() + usize::from(choice.jokers), kind);
                let mut tokens = vec![kind; usize::from(real)];
                tokens.resize(usize::from(choice.runs + choice.group), JOKER_KIND);
                let in_groups = tokens.split_off(usize::from(choice.runs));
                widest = widest.max(in_groups.len());
                group_tokens.extend(in_groups);

                // Suites courtes d'abord : elles doivent continuer.
                let runs = &mut open[color];
                runs.sort_by_key(|run| run.len().min(3));
                let rest = runs.split_off(runs.len().min(tokens.len()));
                sets.extend(rest);
                for (i, token) in tokens.into_iter().enumerate() {
                    match runs.get_mut(i) {
                        Some(run) => run.push(token),
                        None => runs.push(vec![token]),
                    }
                }
            }
            // Les jetons sont rangés par couleur : les distribuer à tour de rôle entre assez de
            // groupes ne met jamais deux fois la même couleur dans un groupe.
            let groups = widest.max(group_tokens.len().div_ceil(4));
            let first = sets.len();
            sets.resize(first + groups, vec![]);
            for (i, token) in group_tokens.into_iter().enumerate() {
                sets[first + i % groups].push(token);
            }
        }
        sets.extend(open.into_iter().flatten());
        played.0[52] = jokers.len() as u8 - problem.required.jokers();
        Solution { score, played, sets, jokers }
    }
}

/// Les 52 étapes : pour chaque nombre, chaque couleur.
fn steps<'a>(problem: &Problem<'a>) -> [Step<'a>; 52] {
    assert!(problem.min_points < 64);
    let optional = usable(&problem.required, &problem.optional);
    let available = |kind: usize| problem.required.0[kind] + optional[kind];
    let all_jokers = problem.required.jokers() + problem.optional.jokers();
    std::array::from_fn(|i| {
        let (number, color) = (i / 4, i % 4);
        let kind = color * 13 + number;
        Step {
            color: color as u32,
            number: number as u8 + 1,
            required: problem.required.0[kind],
            available: available(kind),
            after: [1, 2].map(|d| if number + d < 13 { Some(available(kind + d)) } else { None }),
            all_jokers,
            weight: problem.weights[kind],
            min_points: problem.min_points,
            kind,
            habits: problem.habits,
        }
    })
}

/// Après la dernière étape : aucune suite trop courte, jokers de la table placés, assez de points.
fn is_complete(key: Key, problem: &Problem) -> bool {
    let unfinished = (0..4).any(|c| key >> (9 * c) & 0o77 != 0);
    let points = (key >> POINTS & 63) as u8;
    !unfinished && (key >> JOKERS & 3) as u8 >= problem.required.jokers() && points >= problem.min_points
}

/// Émet tous les états suivants. `from` est l'indice de `node`.
fn expand(from: u32, node: Node, step: &Step<'_>, mut emit: impl FnMut(Node)) {
    let Node { key, score, .. } = node;
    let shift = 9 * step.color;
    let runs = key >> shift & 0o777;
    let [one, two, long] = [runs & 7, runs >> 3 & 7, runs >> 6 & 7].map(|n| n as u8);
    let used = (key >> JOKERS & 3) as u8;
    let points = (key >> POINTS & 63) as u8;
    let (group_max, group_sum) = ((key >> GROUP_MAX & 3) as u8, (key >> GROUP_SUM) as u8);

    // Les suites de longueur 1 et 2 doivent continuer.
    let must = one + two;
    let most = step.available + step.all_jokers - used;
    for run in must..=most {
        let extended = long.min(run - must);
        for group in 0..=(most - run).min(3) {
            let tokens = run + group;
            if tokens < step.required {
                continue;
            }
            // Les suites à prolonger doivent pouvoir l'être aux deux nombres suivants.
            let spare = step.all_jokers - used - tokens.saturating_sub(step.available);
            let room = |after: Option<u8>| after.map_or(0, |n| n + spare);
            let (new, second) = (run - must - extended, one);
            if new + second > room(step.after[0]) || new > room(step.after[1]) {
                continue;
            }
            let (max, sum) = (group_max.max(group), group_sum + group);
            if step.color == 3 && !groups_fit(max, sum) {
                continue;
            }
            let (max, sum) = if step.color == 3 { (0, 0) } else { (max, sum) };
            let fewest = tokens.saturating_sub(step.available);
            // Une suite longue que rien ne peut prolonger est terminée : inutile de la distinguer.
            let next_long = (two + extended).min(room(step.after[0]));
            let next_runs = u64::from(new) | u64::from(one) << 3 | u64::from(next_long) << 6;
            for jokers in fewest..=(tokens - step.required).min(step.all_jokers - used) {
                let played = i32::from(tokens - jokers - step.required);
                let points = if step.min_points > 0 {
                    (u32::from(points) + u32::from(tokens) * u32::from(step.number))
                        .min(u32::from(step.min_points))
                } else {
                    0
                };
                let key = (key & RUNS_MASK & !(0o777 << shift))
                    | next_runs << shift
                    | u64::from(used + jokers) << JOKERS
                    | u64::from(points) << POINTS
                    | u64::from(max) << GROUP_MAX
                    | u64::from(sum) << GROUP_SUM;
                let choice = Choice { runs: run, group, jokers };
                let bonus = step.habits.map_or(0, |h| h.bonus(step.kind, choice, must + extended));
                let score = score + played * step.weight + bonus;
                emit(Node { key, score, previous: from, choice });
            }
        }
    }
}

struct Step<'a> {
    kind: usize,
    habits: Option<&'a Habits>,
    color: u32,
    number: u8,
    required: u8,
    available: u8,
    /// Tuiles disponibles aux deux nombres suivants, `None` après 13.
    after: [Option<u8>; 2],
    all_jokers: u8,
    weight: i32,
    min_points: u8,
}

/// Retire les tuiles facultatives qui n'entrent dans aucune combinaison, même avec toutes les autres.
pub(crate) fn usable(required: &Counts, optional: &Counts) -> [u8; 53] {
    let jokers = i32::from(required.jokers() + optional.jokers());
    let mut left = optional.0;
    let here = |left: &[u8; 53], color: usize, number: i32| {
        (0..13).contains(&number) && {
            let kind = color * 13 + number as usize;
            required.0[kind] + left[kind] > 0
        }
    };
    loop {
        let mut changed = false;
        for kind in (0..52).filter(|k| optional.0[*k] > 0) {
            if left[kind] == 0 {
                continue;
            }
            let (color, number) = (kind / 13, (kind % 13) as i32);
            let group = (0..4).filter(|c| here(&left, *c, number)).count() as i32;
            let run = (number - 2..=number)
                .filter(|start| *start >= 0 && start + 2 < 13)
                .map(|start| (start..start + 3).filter(|n| here(&left, color, *n)).count() as i32)
                .max()
                .unwrap_or(0);
            if group.max(run) + jokers < 3 {
                left[kind] = 0;
                changed = true;
            }
        }
        if !changed {
            return left;
        }
    }
}

/// Des jetons de groupe forment `g` groupes de 3 ou 4 si aucune couleur n'en a plus de `g`.
fn groups_fit(max: u8, sum: u8) -> bool {
    let groups = max.max(sum.div_ceil(4));
    3 * groups <= sum
}

fn slot_of(key: Key) -> usize {
    (key.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> 32) as usize
}
