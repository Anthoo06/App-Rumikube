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

use crate::fast::{Fast, Found};
use rumikube_core::{Color, JOKER_KIND, Opening, OpeningRun, TileId, TileKind};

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
pub const fn most_tiles() -> Weights {
    let mut weights = [1030; 53];
    let mut kind = 0;
    while kind < 52 {
        weights[kind] = 1001 + kind as i32 % 13;
        kind += 1;
    }
    weights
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
    /// Ce que doit remplir l'ensemble, jokers comptés à la valeur représentée. `NONE` hors ouverture.
    pub opening: Opening,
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
    fast: Fast,
    work: u32,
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
        if problem.opening.run != OpeningRun::None {
            return self.solve_with_run(problem);
        }
        let last = self.search(problem)?;
        Some(self.rebuild(problem, last))
    }

    /// Essaie chaque suite qui remplit la condition d'ouverture, puis place le reste au mieux.
    /// Une suite de 6 tuiles ou plus se coupe en deux : celles de 3 à 5 suffisent.
    fn solve_with_run(&mut self, problem: &Problem) -> Option<Solution> {
        let mut best: Option<Solution> = None;
        let mut work = 0;
        for run in opening_runs(problem) {
            let rest = self.solve(&run.rest_of(problem));
            work += self.work;
            let Some(mut found) = rest else { continue };
            found.score += run.score(problem.weights);
            if best.as_ref().is_none_or(|b| found.score > b.score) {
                found.played += &run.optional;
                found.sets.push(run.tiles);
                found.jokers.extend(run.jokers);
                best = Some(found);
            }
        }
        self.work = work;
        best
    }

    fn place_with_run(&mut self, problem: &Problem) -> Option<(Counts, Vec<TileKind>)> {
        let mut best: Option<(i32, Counts, Vec<TileKind>)> = None;
        let mut work = 0;
        for run in opening_runs(problem) {
            let rest = self.place(&run.rest_of(problem));
            work += self.work;
            let Some((mut played, mut jokers)) = rest else { continue };
            played += &run.optional;
            let score = value_of(&played, problem.weights);
            if best.as_ref().is_none_or(|b| score > b.0) {
                jokers.extend(run.jokers);
                best = Some((score, played, jokers));
            }
        }
        self.work = work;
        best.map(|(_, played, jokers)| (played, jokers))
    }

    /// Comme `solve`, sans former les combinaisons : tuiles posées, et tuiles que représentent les jokers.
    /// Bien plus rapide hors ouverture et sans habitudes.
    pub fn place(&mut self, problem: &Problem) -> Option<(Counts, Vec<TileKind>)> {
        if problem.opening.run != OpeningRun::None {
            return self.place_with_run(problem);
        }
        if problem.opening.is_none() && problem.habits.is_none() {
            let hand = usable(&problem.required, &problem.optional);
            let found = self.fast.best(&problem.required, &hand, problem.weights);
            self.work = self.fast.work();
            match found {
                Found::Best(played, jokers) => return Some((played, jokers)),
                Found::Impossible => return None,
                Found::TooHard => {}
            }
        }
        let (mut node, _) = self.search(problem)?;
        let mut played = Counts::EMPTY;
        let mut jokers = vec![];
        for step in (0..52).rev() {
            let Node { choice, previous, .. } = self.nodes[node as usize];
            let kind = step % 4 * 13 + step / 4;
            played.0[kind] = choice.runs + choice.group - choice.jokers - problem.required.0[kind];
            for _ in 0..choice.jokers {
                jokers.push(TileKind::new(Color::ALL[step % 4], step as u8 / 4 + 1));
            }
            node = previous;
        }
        played.0[52] = jokers.len() as u8 - problem.required.jokers();
        Some((played, jokers))
    }

    /// États explorés par le dernier appel : une mesure du travail qui ne dépend pas de la machine.
    pub fn work(&self) -> u32 {
        self.work
    }

    /// Peut-on former des combinaisons avec exactement ces tuiles ?
    pub fn is_feasible(&mut self, tiles: &Counts) -> bool {
        self.exists(&Problem {
            required: *tiles,
            optional: Counts::EMPTY,
            weights: &[0; 53],
            opening: Opening::NONE,
            habits: None,
        })
    }

    /// Y a-t-il au moins une solution ? Cherche en profondeur et s'arrête à la première :
    /// bien plus rapide que `best_score` sur une grande table.
    pub fn exists(&mut self, problem: &Problem) -> bool {
        if problem.opening.run != OpeningRun::None {
            let mut work = 0;
            let found = opening_runs(problem).iter().any(|run| {
                let found = self.exists(&run.rest_of(problem));
                work += self.work;
                found
            });
            self.work = work;
            return found;
        }
        let found = self.search_deep(problem);
        self.work = self.nodes.len() as u32;
        found
    }

    fn search_deep(&mut self, problem: &Problem) -> bool {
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
        self.place(problem).map(|(played, _)| value_of(&played, problem.weights))
    }

    /// Rend l'indice du dernier nœud et le score.
    fn search(&mut self, problem: &Problem) -> Option<(u32, i32)> {
        assert!(problem.opening.points < 64);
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
            self.work = self.nodes.len() as u32;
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

fn value_of(played: &Counts, weights: &Weights) -> i32 {
    (0..53).map(|k| weights[k] * i32::from(played.0[k])).sum()
}

/// Une suite qui remplit la condition d'ouverture, et d'où viennent ses tuiles.
struct OpeningSet {
    required: Counts,
    optional: Counts,
    points: u8,
    tiles: Vec<TileKind>,
    jokers: Vec<TileKind>,
}

impl OpeningSet {
    fn rest_of<'a>(&self, problem: &Problem<'a>) -> Problem<'a> {
        let (mut required, mut optional) = (problem.required, problem.optional);
        required -= &self.required;
        optional -= &self.optional;
        let points = problem.opening.points.saturating_sub(self.points);
        Problem { required, optional, opening: Opening { points, run: OpeningRun::None }, ..*problem }
    }

    fn score(&self, weights: &Weights) -> i32 {
        value_of(&self.optional, weights)
    }
}

/// Toutes les suites de 3 à 5 tuiles possibles, jokers compris si la règle les accepte.
fn opening_runs(problem: &Problem) -> Vec<OpeningSet> {
    let jokers = if problem.opening.run == OpeningRun::Any {
        u32::from(problem.required.jokers() + problem.optional.jokers())
    } else {
        0
    };
    let has = |kind: usize| problem.required.0[kind] + problem.optional.0[kind] > 0;
    let mut found = vec![];
    for color in 0..4 {
        for length in 3..=5 {
            for start in 0..=13 - length {
                let kinds: Vec<usize> = (start..start + length).map(|n| color * 13 + n).collect();
                // Un bit par place tenue par un joker.
                for held in 0u32..1 << length {
                    if held.count_ones() > jokers
                        || kinds.iter().enumerate().any(|(i, k)| held >> i & 1 == 0 && !has(*k))
                    {
                        continue;
                    }
                    let mut set = OpeningSet {
                        required: Counts::EMPTY,
                        optional: Counts::EMPTY,
                        points: kinds.iter().map(|k| (k % 13) as u8 + 1).sum(),
                        tiles: vec![],
                        jokers: vec![],
                    };
                    for (i, kind) in kinds.iter().enumerate() {
                        let stands_for = TileKind::new(Color::ALL[color], (kind % 13) as u8 + 1);
                        let kind = if held >> i & 1 == 1 {
                            set.jokers.push(stands_for);
                            JOKER_KIND
                        } else {
                            stands_for
                        };
                        // D'abord les tuiles à placer de toute façon.
                        let from = index(kind);
                        if set.required.0[from] < problem.required.0[from] {
                            set.required.add(kind);
                        } else {
                            set.optional.add(kind);
                        }
                        set.tiles.push(kind);
                    }
                    found.push(set);
                }
            }
        }
    }
    found
}

/// Les 52 étapes : pour chaque nombre, chaque couleur.
fn steps<'a>(problem: &Problem<'a>) -> [Step<'a>; 52] {
    assert!(problem.opening.points < 64);
    let optional = usable(&problem.required, &problem.optional);
    let available = |kind: usize| problem.required.0[kind] + optional[kind];
    let all_jokers = problem.required.jokers() + problem.optional.jokers();
    let is_plain = all_jokers == 0 && problem.opening.is_none() && problem.habits.is_none();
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
            later: std::array::from_fn(|g| {
                (color + 1..4).map(|c| available(c * 13 + number).min(g as u8)).sum()
            }),
            weight: problem.weights[kind],
            is_plain,
            min_points: problem.opening.points,
            kind,
            habits: problem.habits,
        }
    })
}

/// Après la dernière étape : aucune suite trop courte, jokers de la table placés, assez de points.
fn is_complete(key: Key, problem: &Problem) -> bool {
    let unfinished = (0..4).any(|c| key >> (9 * c) & 0o77 != 0);
    let points = (key >> POINTS & 63) as u8;
    !unfinished && (key >> JOKERS & 3) as u8 >= problem.required.jokers() && points >= problem.opening.points
}

/// Émet tous les états suivants. `from` est l'indice de `node`.
fn expand(from: u32, node: Node, step: &Step<'_>, mut emit: impl FnMut(Node)) {
    if step.is_plain {
        return expand_plain(from, node, step, emit);
    }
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
            if !step.can_group(max, sum, spare) {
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

/// `expand` sans joker, ni minimum de points, ni habitudes. Mêmes états, dans le même ordre.
#[inline]
fn expand_plain(from: u32, node: Node, step: &Step<'_>, mut emit: impl FnMut(Node)) {
    let Node { key, score, .. } = node;
    let shift = 9 * step.color;
    let runs = key >> shift & 0o777;
    let [one, two, long] = [runs & 7, runs >> 3 & 7, runs >> 6 & 7].map(|n| n as u8);
    let (group_max, group_sum) = ((key >> GROUP_MAX & 3) as u8, (key >> GROUP_SUM) as u8);
    let [next, after] = step.after.map(|n| n.unwrap_or(0));
    let must = one + two;
    if one > next {
        return;
    }
    let others = key & RUNS_MASK & !(0o777 << shift);
    for run in must..=step.available {
        let extended = long.min(run - must);
        let new = run - must - extended;
        if new + one > next || new > after {
            return;
        }
        let runs = u64::from(new) | u64::from(one) << 3 | u64::from((two + extended).min(next)) << 6;
        let base = others | runs << shift;
        for group in step.required.saturating_sub(run)..=(step.available - run).min(3) {
            let (max, sum) = (group_max.max(group), group_sum + group);
            if !step.can_group(max, sum, 0) {
                continue;
            }
            let (max, sum) = if step.color == 3 { (0, 0) } else { (max, sum) };
            let key = base | u64::from(max) << GROUP_MAX | u64::from(sum) << GROUP_SUM;
            let score = score + i32::from(run + group - step.required) * step.weight;
            emit(Node { key, score, previous: from, choice: Choice { runs: run, group, jokers: 0 } });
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
    /// Jetons de groupe que les couleurs suivantes peuvent encore donner à `g` groupes de ce nombre.
    later: [u8; 4],
    /// Ni joker, ni minimum de points, ni habitudes : le cas de presque toutes les parties simulées.
    is_plain: bool,
}

impl Step<'_> {
    /// Les jetons de groupe déjà choisis pour ce nombre peuvent-ils encore former des groupes ?
    #[inline]
    fn can_group(&self, max: u8, sum: u8, jokers: u8) -> bool {
        if self.color == 3 {
            return groups_fit(max, sum);
        }
        sum == 0 || (max..4).any(|g| sum + self.later[usize::from(g)] + jokers >= 3 * g)
    }
}

/// Retire les tuiles facultatives qui n'entrent dans aucune combinaison, même avec toutes les autres.
pub(crate) fn usable(required: &Counts, optional: &Counts) -> [u8; 53] {
    if required.jokers() + optional.jokers() == 0 {
        return usable_plain(required, optional);
    }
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

/// `usable` sans joker, en opérations sur des bits : un bit par sorte de tuile.
fn usable_plain(required: &Counts, optional: &Counts) -> [u8; 53] {
    const ROW: u64 = (1 << 13) - 1;
    /// Les nombres 1 à 11 de chaque couleur : là où une suite de trois peut commencer.
    const STARTS: u64 = 0x7ff * (1 | 1 << 13 | 1 << 26 | 1 << 39);
    let bits = |counts: &Counts| {
        counts.0[..52].iter().enumerate().fold(0u64, |all, (kind, n)| all | u64::from(*n > 0) << kind)
    };
    let (fixed, mut left) = (bits(required), bits(optional));
    loop {
        let here = fixed | left;
        let starts = here & here >> 1 & here >> 2 & STARTS;
        let runs = starts | starts << 1 | starts << 2;
        let [a, b, c, d] = [0, 13, 26, 39].map(|at| here >> at & ROW);
        let three = a & b & (c | d) | c & d & (a | b);
        let groups = three | three << 13 | three << 26 | three << 39;
        let kept = left & (runs | groups);
        if kept == left {
            break;
        }
        left = kept;
    }
    std::array::from_fn(|kind| if kind < 52 && left >> kind & 1 == 1 { optional.0[kind] } else { 0 })
}

/// Vrai si cette tuile facultative ne peut entrer dans aucune combinaison.
pub(crate) fn is_useless(required: &Counts, optional: &Counts, kind: TileKind) -> bool {
    kind != JOKER_KIND && usable(required, optional)[index(kind)] == 0
}

/// Des jetons de groupe forment `g` groupes de 3 ou 4 si aucune couleur n'en a plus de `g`.
fn groups_fit(max: u8, sum: u8) -> bool {
    let groups = max.max(sum.div_ceil(4));
    3 * groups <= sum
}

fn slot_of(key: Key) -> usize {
    (key.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> 32) as usize
}
