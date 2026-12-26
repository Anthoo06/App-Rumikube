//! Bots 0 à 14. Chacun ne reçoit qu'une `PlayerView` : il ne peut pas tricher.
//!
//! La force vient de deux choses : ce que le bot sait voir (`Vision`, avec une chance de rater),
//! et ce qu'il préfère garder ou poser (`Taste`).

use crate::{
    Analysis, AnalysisInput, Counts, EngineMove, LevelInfo, Problem, Solver, Weights, most_tiles, plan_move,
};
use rumikube_core::{Action, Opening, Persona, PlayerView, Rng, TableSet, TileId, arrange_set};

pub const LEVELS: u8 = 21;

/// Ce qu'un bot sait faire avec la table, du plus simple au plus fort.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Vision {
    /// Poser des combinaisons complètes de sa main.
    RackOnly,
    /// Et compléter une combinaison sans la casser.
    Ends,
    /// Et réorganiser jusqu'à ce nombre de combinaisons.
    Sets(u8),
    Everything,
}

impl Vision {
    /// Ce que l'on voit quand on rate le coup le plus difficile.
    fn weaker(self) -> Option<Self> {
        match self {
            Vision::RackOnly => None,
            Vision::Ends => Some(Vision::RackOnly),
            Vision::Sets(1) => Some(Vision::Ends),
            Vision::Sets(n) => Some(Vision::Sets(n - 1)),
            Vision::Everything => Some(Vision::Sets(5)),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Taste {
    /// Préfère se débarrasser des grosses tuiles.
    pub big_first: bool,
    /// Garde le joker tant que personne n'est près de finir.
    pub hold_joker: bool,
    /// Tient compte de ce qui reste en main : couples utiles, tuiles chères en fin de partie.
    pub plan_ahead: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Skill {
    pub vision: Vision,
    pub miss: f64,
    pub taste: Taste,
    /// Distributions simulées par coup ; 0 pour jouer sans simulation.
    pub deals: u32,
}

impl Skill {
    /// Niveaux à écarts réguliers, environ 90 points d'Elo chacun, placés d'après `arena scale`
    /// et vérifiés par `arena steps`.
    pub fn of_level(level: u8) -> Self {
        use Vision::*;
        let (vision, miss) = match level {
            0 => (RackOnly, 0.95),
            1 => (RackOnly, 0.885),
            2 => (RackOnly, 0.68),
            3 => (Ends, 0.855),
            4 => (Ends, 0.805),
            5 => (Ends, 0.74),
            6 => (Ends, 0.65),
            7 => (Ends, 0.52),
            8 => (Ends, 0.30),
            9 => (Ends, 0.0),
            10 => (Sets(1), 0.70),
            11 => (Sets(1), 0.62),
            12 => (Sets(1), 0.44),
            13 => (Sets(2), 0.78),
            14 => (Sets(2), 0.66),
            15 => (Sets(2), 0.42),
            16 => (Sets(2), 0.06),
            17 => (Sets(4), 0.0),
            18 => (Everything, 0.68),
            _ => (Everything, 0.0),
        };
        let taste = Taste { big_first: level >= 5, hold_joker: level >= 7, plan_ahead: level >= 12 };
        // Voir tous les coups ne suffit plus : le dernier niveau les simule.
        let deals = if level >= 20 { 100 } else { 0 };
        Skill { vision, miss, taste, deals }
    }
}

/// Chances de victoire qu'un bot fort sacrifie à son caractère.
const STYLE_COST: f64 = 0.015;

pub fn levels() -> Vec<LevelInfo> {
    let info = |level| LevelInfo {
        level,
        name_key: format!("level.{level}"),
        elo: 400.0 + 90.0 * f64::from(level),
        calibrated: true,
    };
    (0..LEVELS).map(info).collect()
}

/// Coup qui pose le plus de tuiles, ou `None` si rien n'est jouable.
pub fn best_play(solver: &mut Solver, view: &PlayerView) -> Option<EngineMove> {
    let hand = Hand::new(view);
    let played = hand.see(solver, Vision::Everything, &most_tiles())?;
    hand.build(solver, played)
}

/// Même vue, même niveau, même caractère et même graine : même coup.
pub fn bot_move(
    solver: &mut Solver,
    view: &PlayerView,
    level: u8,
    persona: Persona,
    seed: &str,
) -> EngineMove {
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    think(solver, view, Skill::of_level(level), persona, seed, cores)
}

/// Comme `bot_move`, avec des réglages libres et sur un seul cœur, pour les tournois.
pub fn play_with(
    solver: &mut Solver,
    view: &PlayerView,
    skill: Skill,
    persona: Persona,
    seed: &str,
) -> EngineMove {
    think(solver, view, skill, persona, seed, 1)
}

fn think(
    solver: &mut Solver,
    view: &PlayerView,
    skill: Skill,
    persona: Persona,
    seed: &str,
    threads: usize,
) -> EngineMove {
    let after_draw = if view.has_drawn { "/pioche" } else { "" };
    let mut rng = Rng::from_text(&format!("{seed}/{}/{}{after_draw}", view.me, view.turn));
    let styled = choose(solver, view, skill, persona, &mut rng)
        .unwrap_or(if view.pool_count > 0 && !view.has_drawn { EngineMove::Draw } else { EngineMove::Pass });
    if skill.deals == 0 {
        return styled;
    }
    let input = AnalysisInput::Player { view: view.clone() };
    // Le coup de son caractère est simulé avec les autres, et joué s'il ne coûte presque rien.
    let include = match &styled {
        _ if persona == Persona::Balanced => vec![],
        EngineMove::Play { table, .. } => vec![Action::Play { table: table.clone() }],
        EngineMove::Draw => vec![Action::Draw],
        EngineMove::Pass => vec![Action::Pass],
    };
    let Ok(mut analysis) = Analysis::new(&input, 1, &include, rng.next_u64()) else { return styled };
    analysis.decide(skill.deals, threads);
    if include.is_empty() || analysis.requested_gap().0 > STYLE_COST { analysis.best() } else { styled }
}

fn choose(
    solver: &mut Solver,
    view: &PlayerView,
    skill: Skill,
    persona: Persona,
    rng: &mut Rng,
) -> Option<EngineMove> {
    let hand = Hand::new(view);
    // Avant l'ouverture, seule la main compte : rater veut dire ne rien voir.
    let mut vision = if hand.opened { skill.vision } else { Vision::RackOnly };
    while rng.unit() < skill.miss {
        vision = vision.weaker()?;
    }

    // Finir passe avant toute préférence.
    let everything = hand.see(solver, vision, &most_tiles())?;
    if everything.total() == hand.counts.total() {
        return hand.build(solver, everything);
    }

    let rivals = view.rack_counts.iter().enumerate().filter(|(p, _)| *p != usize::from(view.me));
    let threat = rivals.map(|(_, count)| *count).min().unwrap_or(0);
    let late = threat <= 4 || view.pool_count == 0;
    let taste = skill.taste;

    let mut weights: Weights = std::array::from_fn(|kind| {
        let number = kind as i32 % 13 + 1;
        1000 + if taste.big_first { 10 * number } else { rng.below(14) as i32 }
    });
    weights[52] = if taste.big_first { 1200 } else { 1000 };
    match persona {
        Persona::Careful => (0..52).for_each(|k| weights[k] += 120 * (k as i32 % 13 + 1)),
        Persona::Rusher | Persona::Architect | Persona::Balanced | Persona::Hoarder => {}
    }
    let holds_joker = (taste.hold_joker || persona == Persona::Hoarder) && persona != Persona::Rusher;
    if holds_joker && !late {
        weights[52] = -1500;
    }
    // L'écureuil garde ses combinaisons complètes tant que personne n'est près de finir,
    // s'il peut faire autre chose de son tour.
    if persona == Persona::Hoarder && hand.opened && threat > 6 && view.pool_count > 0 {
        let complete = solver.place(&hand.problem(Counts::EMPTY, &most_tiles()));
        if let Some((complete, _)) = complete.filter(|(played, _)| played.total() > 0) {
            let mut others = hand.clone();
            others.counts -= &complete;
            if let Some(played) = others.see(solver, vision, &weights) {
                return hand.build(solver, played);
            }
        }
    }

    let played = if taste.plan_ahead {
        hand.best_leftover(solver, vision, &weights, late)?
    } else {
        hand.see(solver, vision, &weights)?
    };
    hand.build(solver, played)
}

#[derive(Clone)]
pub(crate) struct Hand<'a> {
    table: &'a [TableSet],
    rack: &'a [TileId],
    counts: Counts,
    opened: bool,
    opening: Opening,
}

impl<'a> Hand<'a> {
    pub(crate) fn new(view: &'a PlayerView) -> Self {
        let opened = view.opened[usize::from(view.me)];
        Hand {
            table: &view.table,
            rack: &view.rack,
            counts: Counts::of(&view.rack),
            opened,
            opening: if opened { Opening::NONE } else { view.config.opening() },
        }
    }

    fn problem<'w>(&self, required: Counts, weights: &'w Weights) -> Problem<'w> {
        Problem { required, optional: self.counts, weights, opening: self.opening, habits: None }
    }

    pub(crate) fn build(&self, solver: &mut Solver, played: Counts) -> Option<EngineMove> {
        let tiles = played.pick(self.rack);
        plan_move(solver, self.table, &tiles, self.opening)
    }

    /// Meilleures tuiles à poser selon ces poids, avec ce que le bot sait voir. `None` si rien ne vaut le coup.
    pub(crate) fn see(&self, solver: &mut Solver, vision: Vision, weights: &Weights) -> Option<Counts> {
        let (played, _) = if !self.opened {
            solver.place(&self.problem(Counts::EMPTY, weights))
        } else {
            match vision {
                Vision::Everything => {
                    let table = Counts::of(self.table.iter().flat_map(|s| &s.tiles));
                    solver.place(&self.problem(table, weights))
                }
                Vision::RackOnly => solver.place(&self.problem(Counts::EMPTY, weights)),
                Vision::Ends => return self.see_ends(solver, weights),
                Vision::Sets(limit) => {
                    let released = self.useful_sets(solver, limit, weights);
                    solver.place(&self.problem(released, weights))
                }
            }
        }?;
        (played.total() > 0).then_some(played)
    }

    /// Une combinaison complétée sans la casser, plus les combinaisons complètes de la main.
    fn see_ends(&self, solver: &mut Solver, weights: &Weights) -> Option<Counts> {
        let value = |played: &Counts| (0..53).map(|k| weights[k] * i32::from(played.0[k])).sum::<i32>();
        let (alone, _) = solver.place(&self.problem(Counts::EMPTY, weights))?;
        let mut best = (value(&alone), alone);
        for set in self.table {
            for tile in self.rack {
                let longer: Vec<TileId> = set.tiles.iter().copied().chain([*tile]).collect();
                let kind = usize::from(u8::from(tile.kind()));
                // `counts` peut être plus petit que la main : l'écureuil en met de côté.
                if self.counts.0[kind] == 0 || arrange_set(&longer).is_none() {
                    continue;
                }
                let mut rest = self.clone();
                rest.counts.0[kind] -= 1;
                let (mut played, _) = solver.place(&rest.problem(Counts::EMPTY, weights))?;
                played.0[kind] += 1;
                if value(&played) > best.0 {
                    best = (value(&played), played);
                }
            }
        }
        (best.1.total() > 0).then_some(best.1)
    }

    /// Les combinaisons à libérer, `limit` au plus, pour le meilleur score.
    /// Toutes les paires sont essayées ; au-delà, on agrandit les plus prometteuses.
    fn useful_sets(&self, solver: &mut Solver, limit: u8, weights: &Weights) -> Counts {
        const BEAM: usize = 6;
        let sets: Vec<Counts> = self.table.iter().map(|s| Counts::of(&s.tiles)).collect();
        let score = |solver: &mut Solver, required: Counts| {
            solver.best_score(&self.problem(required, weights)).unwrap_or(i32::MIN)
        };
        let mut best = (score(solver, Counts::EMPTY), Counts::EMPTY);
        let mut beam: Vec<(i32, Vec<usize>, Counts)> = vec![(best.0, vec![], Counts::EMPTY)];
        for size in 1..=limit {
            let mut next = vec![];
            for (_, chosen, required) in &beam {
                let start = if size <= 2 { chosen.last().map_or(0, |l| l + 1) } else { 0 };
                for (i, set) in sets.iter().enumerate().skip(start) {
                    if chosen.contains(&i) {
                        continue;
                    }
                    let mut required = *required;
                    required += set;
                    let score = score(solver, required);
                    if score > best.0 {
                        best = (score, required);
                    }
                    let mut chosen = chosen.clone();
                    chosen.push(i);
                    next.push((score, chosen, required));
                }
            }
            if size >= 2 {
                next.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
                next.truncate(BEAM);
            }
            beam = next;
        }
        best.1
    }

    /// Compare plusieurs poses selon ce qu'elles laissent en main.
    fn best_leftover(
        &self,
        solver: &mut Solver,
        vision: Vision,
        weights: &Weights,
        late: bool,
    ) -> Option<Counts> {
        let mut candidates: Vec<Counts> = vec![];
        let mut add = |found: Option<Counts>| {
            if let Some(found) = found.filter(|f| !candidates.contains(f)) {
                candidates.push(found);
            }
        };
        let first = self.see(solver, vision, weights);
        add(first);
        add(self.see(solver, vision, &most_tiles()));
        // Et si l'on gardait une des tuiles posées ?
        for kind in 0..52 {
            if first.is_some_and(|f| f.0[kind] > 0) {
                let mut keep = *weights;
                keep[kind] = -300;
                add(self.see(solver, vision, &keep));
            }
        }
        let mut seen = Counts::of(self.table.iter().flat_map(|s| &s.tiles));
        seen += &self.counts;
        let value = |played: &Counts| {
            let mut left = self.counts;
            left -= played;
            leftover_value(&left, &seen, late)
        };
        candidates.into_iter().rev().max_by(|a, b| value(a).total_cmp(&value(b)))
    }
}

/// Valeur d'une main restante : moins de tuiles d'abord, puis des tuiles qui vont ensemble.
fn leftover_value(left: &Counts, seen: &Counts, late: bool) -> f64 {
    let unseen = |kind: usize| f64::from(2 - seen.0[kind].min(2));
    let mut value = 0.0;
    for kind in 0..52 {
        if left.0[kind] == 0 {
            continue;
        }
        let (color, number) = (kind / 13, kind % 13);
        value -= 100.0 * f64::from(left.0[kind]);
        value -= if late { 3.0 } else { 0.5 } * (number + 1) as f64;
        // Couples : une tuile encore cachée les complète.
        let mut outs = 0.0;
        for other in color + 1..4 {
            if left.0[other * 13 + number] > 0 {
                outs += (0..4)
                    .filter(|c| *c != color && *c != other)
                    .map(|c| unseen(c * 13 + number))
                    .sum::<f64>();
            }
        }
        if number < 12 && left.0[kind + 1] > 0 {
            outs += if number > 0 { unseen(kind - 1) } else { 0.0 };
            outs += if number < 11 { unseen(kind + 2) } else { 0.0 };
        }
        if number < 11 && left.0[kind + 2] > 0 {
            outs += unseen(kind + 1);
        }
        value += if late { 2.0 } else { 6.0 } * outs.min(6.0);
    }
    // Un joker en main vaut presque une tuile posée, sauf quand la fin approche.
    value - f64::from(left.0[52]) * if late { 160.0 } else { -50.0 }
}
