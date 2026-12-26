//! Estimation des chances de victoire de chaque coup, par simulation.
//!
//! Tous les coups sont joués sur les mêmes distributions : la chance de la donne se compense,
//! et l'on compare les coups par la différence, bien plus précise que chaque estimation seule.
//! Un coup nettement battu est abandonné.

use crate::deal::Spot;
use crate::endgame::{EndState, Endgame, Verdict, better};
use crate::plan::steps;
use crate::sim::{Outcome, points_of, settled};
use crate::solver::nothing_fits;
use crate::*;
use rumikube_core::*;
use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::{AtomicU32, Ordering};

/// Distributions entre deux tris des coups.
pub const CHUNK: u32 = 20;
const MAX_CANDIDATES: usize = 14;
/// Au-delà, l'estimation ne bougerait plus à l'écran.
const MAX_DEALS: u32 = 20_000;
const Z95: f64 = 1.96;
/// Travail accepté pour résoudre une fin de partie, soit une fraction de seconde.
const ENDGAME_BUDGET: u32 = 1_500_000;
/// Travail accepté pour trouver les coups à comparer (`Solver::work`).
const CANDIDATE_BUDGET: u32 = 1_500_000;
/// Coups montrés après un coup résolu.
const ENDGAME_LINE: usize = 7;

struct Candidate {
    played: Counts,
    /// Table choisie par le joueur, pour un coup demandé.
    layout: Option<Vec<TableSet>>,
    requested: bool,
    active: bool,
    wins: Vec<f64>,
    totals: Outcome,
    replies: BTreeMap<[u8; 53], u32>,
    /// Résultat certain, en fin de partie.
    solved: Option<Verdict>,
    /// Coup et explications, calculés une seule fois.
    described: Option<(EngineMove, Vec<Reason>)>,
}

pub struct Analysis {
    spot: Spot,
    candidates: Vec<Candidate>,
    lines: usize,
    deals: u32,
    seed: u64,
    solver: Solver,
    /// Un par fil d'exécution en plus, gardés d'un paquet à l'autre pour leurs tables déjà remplies.
    helpers: Vec<Solver>,
    /// La position, si elle a pu être résolue.
    endgame: Option<(EndState, Endgame)>,
}

impl Analysis {
    /// `lines` coups au plus, et toujours ceux de `include`.
    pub fn new(input: &AnalysisInput, lines: usize, include: &[Action], seed: u64) -> Result<Self, String> {
        let spot = Spot::new(input)?;
        let mut solver = Solver::new();
        let mut candidates: Vec<Candidate> =
            candidates(&mut solver, &spot).into_iter().map(Candidate::new).collect();
        for action in include {
            let (played, layout) = requested(&spot, action)?;
            match candidates.iter_mut().find(|c| c.played == played) {
                Some(known) => (known.requested, known.layout) = (true, layout),
                None => candidates.push(Candidate { requested: true, layout, ..Candidate::new(played) }),
            }
        }
        let endgame = solve_endgame(&spot, &mut candidates);
        Ok(Analysis {
            spot,
            candidates,
            lines: lines.max(1),
            deals: 0,
            seed,
            solver,
            helpers: vec![],
            endgame,
        })
    }

    /// Un seul coup, sans comparaison : donne les chances de victoire après lui.
    pub fn only(input: &AnalysisInput, action: &Action, seed: u64) -> Result<Self, String> {
        let spot = Spot::new(input)?;
        let (played, layout) = requested(&spot, action)?;
        let mut candidates = vec![Candidate { requested: true, layout, ..Candidate::new(played) }];
        let endgame = solve_endgame(&spot, &mut candidates);
        if endgame.is_some() {
            candidates.retain(|c| c.requested);
        }
        Ok(Analysis {
            spot,
            candidates,
            lines: 1,
            deals: 0,
            seed,
            solver: Solver::new(),
            helpers: vec![],
            endgame,
        })
    }

    /// Le meilleur coup et le coup demandé, seuls, sur des distributions neuves.
    /// Le meilleur d'une dizaine de coups est souvent un peu surestimé : cette mesure ne l'est pas.
    pub fn rematch(&self, seed: u64) -> Self {
        let fresh = |c: &Candidate, requested| Candidate {
            layout: c.layout.clone(),
            requested,
            ..Candidate::new(c.played)
        };
        let candidates =
            vec![fresh(self.leader(), false), fresh(&self.candidates[self.requested_index()], true)];
        Analysis {
            spot: self.spot.clone(),
            candidates,
            lines: 2,
            deals: 0,
            seed,
            solver: Solver::new(),
            helpers: vec![],
            endgame: None,
        }
    }

    fn requested_index(&self) -> usize {
        self.candidates.iter().position(|c| c.requested).expect("un coup demandé")
    }

    /// De combien le meilleur coup dépasse le coup demandé, et l'erreur type de cet écart.
    pub fn requested_gap(&self) -> (f64, f64) {
        let c = &self.candidates[self.requested_index()];
        let leader = self.leader();
        if std::ptr::eq(c, leader) {
            return (0.0, 0.0);
        }
        let (gap, error) = self.gap(c, leader);
        (-gap, error)
    }

    /// Avance du premier coup sur le deuxième, s'il y en a un.
    pub fn lead(&self) -> Option<(f64, f64)> {
        let leader = self.leader();
        let others = self.candidates.iter().filter(|c| !std::ptr::eq(*c, leader));
        others
            .map(|c| self.gap(c, leader))
            .max_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(gap, error)| (-gap, error))
    }

    pub fn best_line(&mut self) -> Line {
        let (win, _, i) = self.ranking()[0];
        self.line(i, win.clamp(0.0, 1.0))
    }

    pub fn requested_line(&mut self) -> Line {
        let wanted = self.requested_index();
        let (win, _, i) = self.ranking().into_iter().find(|r| r.2 == wanted).expect("dans le classement");
        self.line(i, win.clamp(0.0, 1.0))
    }

    pub fn deals(&self) -> u32 {
        self.deals
    }

    pub fn done(&self) -> bool {
        self.endgame.is_some()
            || self.deals >= MAX_DEALS
            || (self.deals > 0 && self.candidates.iter().all(|c| self.wins_now(c)))
    }

    /// Ajoute `chunks` paquets de distributions. Le nombre de cœurs ne change pas le résultat.
    pub fn run(&mut self, chunks: u32, threads: usize) {
        for _ in 0..chunks {
            if self.done() {
                return;
            }
            let results = self.simulate(self.deals..self.deals + CHUNK, threads);
            for (c, deals) in self.candidates.iter_mut().filter(|c| c.active).zip(results) {
                for (outcome, reply) in deals {
                    c.wins.push(outcome.wins[self.spot.me]);
                    for p in 0..4 {
                        c.totals.wins[p] += outcome.wins[p];
                        c.totals.points[p] += outcome.points[p];
                    }
                    if let Some(reply) = reply {
                        *c.replies.entry(reply.0).or_default() += 1;
                    }
                }
            }
            self.deals += CHUNK;
            self.prune();
        }
    }

    /// Pour chaque coup encore en lice, dans l'ordre, ses résultats dans l'ordre des distributions.
    fn simulate(
        &mut self,
        deals: std::ops::Range<u32>,
        threads: usize,
    ) -> Vec<Vec<(Outcome, Option<Counts>)>> {
        // Chaque coup avec la table qu'il laisse, jokers figés : calculé une fois pour toutes les parties.
        let moves: Vec<(Counts, Counts)> = self
            .candidates
            .iter()
            .filter(|c| c.active)
            .map(|c| {
                let mut table = self.spot.table_counts();
                table += &c.played;
                (c.played, settled(&mut self.solver, table))
            })
            .collect();
        let (spot, seed) = (&self.spot, self.seed);
        let one = |solver: &mut Solver, deal: u32| {
            let mut rng = Rng::new(seed ^ u64::from(deal).wrapping_mul(0x9e37_79b9_7f4a_7c15));
            let start = spot.deal(solver, &mut rng);
            let play = |(played, table): &(Counts, Counts)| {
                let mut sim = start.clone();
                if let Some(outcome) = sim.play(played) {
                    return (outcome, None);
                }
                sim.table = *table;
                // La règle permet de poser après avoir pioché : je finis d'abord mon tour.
                if sim.has_drawn
                    && sim.current == spot.me
                    && let (_, Some(outcome)) = sim.step(solver)
                {
                    return (outcome, None);
                }
                let (reply, end) = sim.step(solver);
                (end.unwrap_or_else(|| sim.finish(solver)), Some(reply))
            };
            moves.iter().map(play).collect::<Vec<_>>()
        };
        // Un Worker WebAssembly n'a qu'un cœur.
        let threads = if cfg!(target_family = "wasm") { 1 } else { threads.clamp(1, deals.len()) };
        let by_deal: Vec<Vec<(Outcome, Option<Counts>)>> = if threads == 1 {
            deals.map(|deal| one(&mut self.solver, deal)).collect()
        } else {
            // Chacun prend la distribution suivante dès qu'il a fini : les parties n'ont pas la même longueur.
            let next = AtomicU32::new(deals.start);
            let work = |solver: &mut Solver| {
                let mut results = vec![];
                loop {
                    let deal = next.fetch_add(1, Ordering::Relaxed);
                    if deal >= deals.end {
                        return results;
                    }
                    results.push((deal, one(solver, deal)));
                }
            };
            let work = &work;
            self.helpers.resize_with(threads - 1, Solver::new);
            let (mine, helpers) = (&mut self.solver, &mut self.helpers);
            let mut results = std::thread::scope(|scope| {
                let workers: Vec<_> =
                    helpers.iter_mut().map(|solver| scope.spawn(move || work(solver))).collect();
                let mut results = work(mine);
                results.extend(workers.into_iter().flat_map(|w| w.join().expect("simulation interrompue")));
                results
            });
            results.sort_by_key(|(deal, _)| *deal);
            results.into_iter().map(|(_, result)| result).collect()
        };
        let mut by_move: Vec<Vec<_>> = moves.iter().map(|_| vec![]).collect();
        for deal in by_deal {
            by_move.iter_mut().zip(deal).for_each(|(results, result)| results.push(result));
        }
        by_move
    }

    /// Écart de `c` au meilleur coup sur leurs distributions communes, et son erreur type.
    fn gap(&self, c: &Candidate, leader: &Candidate) -> (f64, f64) {
        if let (Some(a), Some(b)) = (&c.solved, &leader.solved) {
            return (a.win - b.win, 0.0);
        }
        let gaps: Vec<f64> = c.wins.iter().zip(&leader.wins).map(|(a, b)| a - b).collect();
        mean_and_error(&gaps)
    }

    /// Le meilleur coup parmi ceux qui ont vu toutes les distributions.
    fn leader(&self) -> &Candidate {
        if self.endgame.is_some() {
            let verdict = |c: &Candidate| c.solved.expect("tout est résolu");
            let order = |a: &&Candidate, b: &&Candidate| better(&verdict(a), &verdict(b), 0);
            // `max_by` garderait le dernier à égalité ; le premier est le plus simple.
            return self.candidates.iter().rev().max_by(order).expect("au moins un coup");
        }
        let value = |c: &&Candidate| (c.totals.wins[self.spot.me], c.totals.points[self.spot.me]);
        self.candidates
            .iter()
            .filter(|c| c.active)
            .max_by(|a, b| value(a).partial_cmp(&value(b)).expect("nombres finis"))
            .expect("un coup reste toujours en lice")
    }

    fn prune(&mut self) {
        if self.deals < 2 * CHUNK {
            return;
        }
        let leader = self.leader();
        // Les coups affichés restent en lice plus longtemps, pour une marge correcte.
        let mut order: Vec<(f64, f64, usize)> = self
            .candidates
            .iter()
            .enumerate()
            .filter(|(_, c)| c.active && !std::ptr::eq(*c, leader))
            .map(|(i, c)| (self.gap(c, leader), i))
            .map(|((gap, error), i)| (gap, error, i))
            .collect();
        order.sort_by(|a, b| b.0.total_cmp(&a.0));
        let shown = self.lines - 1;
        let beaten: Vec<usize> = order
            .iter()
            .enumerate()
            .filter(|(rank, (gap, error, _))| {
                let enough = *rank >= shown || self.deals >= 400;
                enough && gap + 3.0 * error < -0.01
            })
            .map(|(_, (_, _, i))| *i)
            .collect();
        for i in beaten {
            if !self.candidates[i].requested || self.deals >= 400 {
                self.candidates[i].active = false;
            }
        }
    }

    fn wins_now(&self, c: &Candidate) -> bool {
        c.played.total() as usize == self.spot.rack.len()
    }

    /// Pour un bot : jusqu'à `deals` distributions, en gardant la meilleure moitié des coups à chaque
    /// paquet. L'effort va aux coups qui comptent. Le nombre de cœurs ne change pas le choix.
    pub fn decide(&mut self, deals: u32, threads: usize) {
        while self.deals < deals && !self.done() {
            let active = self.candidates.iter().filter(|c| c.active).count();
            if active == 1 || self.wins_now(&self.candidates[0]) {
                return;
            }
            self.run(1, threads);
            let keep = active.div_ceil(2).max(2);
            let better: Vec<usize> = self
                .ranking()
                .into_iter()
                .map(|(_, _, i)| i)
                .filter(|i| self.candidates[*i].active)
                .collect();
            for i in better.into_iter().skip(keep) {
                self.candidates[i].active = self.candidates[i].requested;
            }
        }
    }

    /// Le meilleur coup à ce stade.
    pub fn best(&mut self) -> EngineMove {
        let best = self.ranking()[0].2;
        self.describe(best).0
    }

    /// Chances de victoire estimées, erreur type de l'écart au premier, indice. Du meilleur au moins bon.
    fn ranking(&self) -> Vec<(f64, f64, usize)> {
        if self.endgame.is_some() {
            let verdict = |i: usize| self.candidates[i].solved.expect("tout est résolu");
            let mut order: Vec<usize> = (0..self.candidates.len()).collect();
            order.sort_by(|a, b| better(&verdict(*b), &verdict(*a), 0));
            return order.into_iter().map(|i| (verdict(i).win, 0.0, i)).collect();
        }
        let leader = self.leader();
        let top = leader.totals.wins[self.spot.me] / leader.wins.len().max(1) as f64;
        let mut ranking: Vec<(f64, f64, usize)> = self
            .candidates
            .iter()
            .enumerate()
            .map(|(i, c)| {
                let (gap, error) = if std::ptr::eq(c, leader) { (0.0, 0.0) } else { self.gap(c, leader) };
                (top + gap, error, i)
            })
            .collect();
        let points = |i: usize| {
            let c = &self.candidates[i];
            c.totals.points[self.spot.me] / c.wins.len().max(1) as f64
        };
        ranking.sort_by(|a, b| b.0.total_cmp(&a.0).then_with(|| points(b.2).total_cmp(&points(a.2))));
        ranking
    }

    pub fn update(&mut self) -> AnalysisUpdate {
        let ranking = self.ranking();
        let mut lines = vec![];
        for (rank, (win, _, i)) in ranking.into_iter().enumerate() {
            if rank < self.lines || self.candidates[i].requested {
                lines.push(self.line(i, win.clamp(0.0, 1.0)));
            }
        }
        AnalysisUpdate { lines, simulations: self.deals, done: self.done() }
    }

    fn line(&mut self, i: usize, win: f64) -> Line {
        let (mv, reasons) = self.describe(i);
        if let Some(verdict) = self.candidates[i].solved {
            let me = self.spot.me;
            let both = |mine: f64, other: f64| if me == 0 { vec![mine, other] } else { vec![other, mine] };
            let evaluation = Evaluation {
                win_rate: both(verdict.win, 1.0 - verdict.win),
                points: both(verdict.points, 0.0 - verdict.points),
                margin: 0.0,
                exact: true,
                turns_to_end: Some(verdict.turns),
            };
            let continuation = self.solved_line(i, &mv);
            return Line { mv, evaluation, reasons, continuation };
        }
        let continuation = self.reply(i, &mv).into_iter().collect();
        let c = &self.candidates[i];
        let n = c.wins.len().max(1) as f64;
        let players = self.spot.rack_counts.len();
        let exact = self.wins_now(c);
        // Les autres joueurs se partagent le reste dans les proportions observées.
        let others: f64 = (0..players).filter(|p| *p != self.spot.me).map(|p| c.totals.wins[p]).sum();
        let win_rate = (0..players).map(|p| {
            if p == self.spot.me {
                win
            } else if others > 0.0 {
                (1.0 - win) * c.totals.wins[p] / others
            } else {
                (1.0 - win) / (players - 1) as f64
            }
        });
        // Deux parties fictives évitent d'annoncer une certitude après quelques simulations.
        let cautious = (c.wins.iter().sum::<f64>() + 1.0) / (n + 2.0);
        let evaluation = Evaluation {
            win_rate: win_rate.collect(),
            points: (0..players).map(|p| c.totals.points[p] / n).collect(),
            margin: if exact { 0.0 } else { Z95 * (cautious * (1.0 - cautious) / n).sqrt() },
            exact,
            turns_to_end: exact.then_some(1),
        };
        Line { mv, evaluation, reasons, continuation }
    }

    fn describe(&mut self, i: usize) -> (EngineMove, Vec<Reason>) {
        if self.candidates[i].described.is_none() {
            let mv = self.engine_move(i);
            let reasons = self.reasons(i, &mv);
            self.candidates[i].described = Some((mv, reasons));
        }
        self.candidates[i].described.clone().expect("calculé ci-dessus")
    }

    fn engine_move(&mut self, i: usize) -> EngineMove {
        let Candidate { played, layout, .. } = &self.candidates[i];
        if played.total() == 0 {
            return if self.pool_count() > 0 && !self.spot.has_drawn {
                EngineMove::Draw
            } else {
                EngineMove::Pass
            };
        }
        match layout {
            Some(table) => {
                let mine: HashSet<TileId> = self.spot.rack.iter().copied().collect();
                let tiles =
                    table.iter().flat_map(|s| &s.tiles).copied().filter(|t| mine.contains(t)).collect();
                EngineMove::Play { tiles, table: table.clone(), steps: steps(&self.spot.table, table) }
            }
            None => {
                let tiles = played.pick(&self.spot.rack);
                plan_move(&mut self.solver, &self.spot.table, &tiles, self.spot.my_opening())
                    .expect("un candidat est toujours jouable")
            }
        }
    }

    fn pool_count(&self) -> usize {
        let held: usize = (0..self.spot.known.len())
            .filter(|p| self.spot.known[*p].is_none())
            .map(|p| usize::from(self.spot.rack_counts[p]))
            .sum();
        self.spot.hidden.len() - held
    }

    fn reasons(&mut self, i: usize, mv: &EngineMove) -> Vec<Reason> {
        let played = self.candidates[i].played;
        let rack = Counts::of(&self.spot.rack);
        let mut reasons = vec![];
        if self.wins_now(&self.candidates[i]) {
            return vec![Reason::WinsNow];
        }
        if let EngineMove::Play { table, tiles, .. } = mv {
            if !self.spot.opened[self.spot.me] {
                let new = table.iter().filter(|s| s.tiles.iter().any(|t| tiles.contains(t)));
                let points = new.filter_map(|s| check_set(&s.tiles).ok()).map(|s| s.points).sum();
                reasons.push(Reason::Opens { points });
            }
            reasons.push(Reason::ShedsPoints { points: points_of(&played) });
            if played.jokers() > 0 {
                reasons.push(Reason::UsesJoker);
            }
        }
        if rack.jokers() > played.jokers() {
            reasons.push(Reason::KeepsJoker);
        }
        // Tuiles à piocher qui permettraient de poser, si l'on ne peut plus rien poser après ce coup.
        let mut left = rack;
        left -= &played;
        let mut table = self.spot.table_counts();
        table += &played;
        let opened = self.spot.opened[self.spot.me] || played.total() > 0;
        if self.pool_count() > 0 && most(&mut self.solver, &table, &left, opened, self.spot.opening) == 0 {
            let mut useful = (vec![], 0);
            for kind in 0..53 {
                let copies = self.spot.hidden.iter().filter(|k| usize::from(u8::from(**k)) == kind).count();
                let mut with = left;
                with.0[kind] += 1;
                if copies > 0 && most(&mut self.solver, &table, &with, opened, self.spot.opening) > 0 {
                    useful.0.push(TileKind::try_from(kind as u8).expect("0 à 52"));
                    useful.1 += copies as u32;
                }
            }
            if useful.1 > 0 {
                reasons.push(Reason::UsefulDraws { kinds: useful.0, count: useful.1 });
            }
        }
        reasons
    }

    /// La fin de la partie si chacun joue au mieux.
    fn solved_line(&mut self, i: usize, mv: &EngineMove) -> Vec<EngineMove> {
        let Some((state, endgame)) = &mut self.endgame else { return vec![] };
        let Ok(next) = state.play(&self.candidates[i].played) else { return vec![] };
        let Some(line) = endgame.best_line(&next, ENDGAME_LINE) else { return vec![] };
        let opening = state.opening;
        let mut opened = next.opened;
        let mut table = match mv {
            EngineMove::Play { table, .. } => table.clone(),
            _ => self.spot.table.clone(),
        };
        // Joueur 0 : moi. Une main cachée est ici tout ce que l'on ne voit pas.
        let on_table: HashSet<TileId> =
            self.spot.table.iter().flat_map(|s| s.tiles.iter().copied()).collect();
        let theirs = match &self.spot.known_tiles[1 - self.spot.me] {
            hidden if hidden.is_empty() => {
                TileId::all().filter(|t| !on_table.contains(t) && !self.spot.rack.contains(t)).collect()
            }
            tiles => tiles.clone(),
        };
        let racks: [Vec<TileId>; 2] = [self.spot.rack.clone(), theirs];
        let mut moves = vec![];
        for (turn, played) in line.into_iter().enumerate() {
            let player = (next.current + turn) % 2;
            if played.total() == 0 {
                moves.push(EngineMove::Pass);
                continue;
            }
            let placed: HashSet<TileId> = table.iter().flat_map(|s| s.tiles.iter().copied()).collect();
            let free: Vec<TileId> = racks[player].iter().copied().filter(|t| !placed.contains(t)).collect();
            let wanted = if opened[player] { Opening::NONE } else { opening };
            let Some(mv) = plan_move(&mut self.solver, &table, &played.pick(&free), wanted) else {
                break;
            };
            opened[player] = true;
            if let EngineMove::Play { table: after, .. } = &mv {
                table = after.clone();
            }
            moves.push(mv);
        }
        moves
    }

    /// La réponse la plus fréquente du joueur suivant dans les simulations.
    fn reply(&mut self, i: usize, mv: &EngineMove) -> Option<EngineMove> {
        let replies = &self.candidates[i].replies;
        let (reply, _) = replies.iter().max_by_key(|(reply, count)| (**count, std::cmp::Reverse(**reply)))?;
        let reply = Counts(*reply);
        if reply.total() == 0 {
            let drew = matches!(mv, EngineMove::Draw);
            let empty = self.pool_count() <= usize::from(drew);
            return Some(if empty { EngineMove::Pass } else { EngineMove::Draw });
        }
        let table = match mv {
            EngineMove::Play { table, .. } => table,
            _ => &self.spot.table,
        };
        // On ignore quel exemplaire il tient : n'importe lequel qui n'est ni sur la table ni chez moi.
        let seen: HashSet<TileId> = table
            .iter()
            .flat_map(|s| s.tiles.iter().copied())
            .chain(self.spot.rack.iter().copied())
            .collect();
        let free: Vec<TileId> = TileId::all().filter(|t| !seen.contains(t)).collect();
        let next = (self.spot.me + 1) % self.spot.rack_counts.len();
        let opening = if self.spot.opened[next] { Opening::NONE } else { self.spot.opening };
        plan_move(&mut self.solver, table, &reply.pick(&free), opening)
    }
}

impl Candidate {
    fn new(played: Counts) -> Self {
        Candidate {
            played,
            layout: None,
            requested: false,
            active: true,
            wins: vec![],
            totals: Outcome { wins: [0.0; 4], points: [0.0; 4] },
            replies: BTreeMap::new(),
            solved: None,
            described: None,
        }
    }
}

/// À 2 joueurs, pioche vide : remplace les candidats par tous les coups possibles, avec leur résultat certain.
fn solve_endgame(spot: &Spot, candidates: &mut Vec<Candidate>) -> Option<(EndState, Endgame)> {
    let other = 1 - spot.me.min(1);
    if spot.rack_counts.len() != 2 {
        return None;
    }
    let theirs = match spot.known[other] {
        Some(rack) if spot.hidden.is_empty() => rack,
        None if spot.hidden.len() == usize::from(spot.rack_counts[other]) => {
            let mut rack = Counts::EMPTY;
            spot.hidden.iter().for_each(|k| rack.add(*k));
            rack
        }
        _ => return None,
    };
    // Le joueur 0 de la recherche est celui au trait.
    let state = EndState {
        table: spot.table_counts(),
        racks: [Counts::of(&spot.rack), theirs],
        opened: [spot.opened[spot.me], spot.opened[other]],
        current: 0,
        passes: spot.passes as u8,
        opening: spot.opening,
    };
    let mut endgame = Endgame::new(ENDGAME_BUDGET);
    for (played, verdict) in endgame.moves(&state)? {
        match candidates.iter_mut().find(|c| c.played == played) {
            Some(known) => known.solved = Some(verdict),
            None => candidates.push(Candidate { solved: Some(verdict), ..Candidate::new(played) }),
        }
    }
    Some((state, endgame))
}

fn mean_and_error(values: &[f64]) -> (f64, f64) {
    let n = values.len() as f64;
    if n < 2.0 {
        return (values.iter().sum::<f64>() / n.max(1.0), 1.0);
    }
    let mean = values.iter().sum::<f64>() / n;
    let variance = values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / (n - 1.0);
    (mean, (variance / n).sqrt())
}

/// Nombre de tuiles que l'on peut poser.
fn most(solver: &mut Solver, table: &Counts, rack: &Counts, opened: bool, opening: Opening) -> u32 {
    let (required, opening) = if opened { (*table, Opening::NONE) } else { (Counts::EMPTY, opening) };
    if nothing_fits(&required, rack) {
        return 0;
    }
    let weights = most_tiles();
    let problem = Problem { required, optional: *rack, weights: &weights, opening, habits: None };
    solver.place(&problem).map_or(0, |(played, _)| played.total())
}

/// Coups à comparer : le plus long, des variantes qui gardent une tuile, et piocher.
fn candidates(solver: &mut Solver, spot: &Spot) -> Vec<Counts> {
    let opening = spot.my_opening();
    let required = if spot.opened[spot.me] { spot.table_counts() } else { Counts::EMPTY };
    let optional = Counts::of(&spot.rack);
    let mut found: Vec<Counts> = vec![];
    if !nothing_fits(&required, &optional) {
        let mut work = 0;
        let mut try_weights = |weights: &Weights, found: &mut Vec<Counts>| {
            // Sur une table immense, quelques bons coups tout de suite valent mieux que tous plus tard.
            if work > CANDIDATE_BUDGET {
                return;
            }
            let problem = Problem { required, optional, weights, opening, habits: None };
            let solution = solver.place(&problem);
            work += solver.work();
            if let Some((played, _)) = solution.filter(|(p, _)| p.total() > 0 && !found.contains(p)) {
                found.push(played);
            }
        };
        try_weights(&most_tiles(), &mut found);
        if let Some(best) = found.first().copied() {
            // Garder un joker, garder une des tuiles, garder tout un nombre ou une couleur.
            let keep = |test: &dyn Fn(usize) -> bool| -> Weights {
                let base = most_tiles();
                std::array::from_fn(|k| if test(k) { -100 } else { base[k] })
            };
            try_weights(&keep(&|k| k == 52), &mut found);
            for kind in (0..52).filter(|k| best.0[*k] > 0) {
                try_weights(&keep(&|k| k == kind), &mut found);
                try_weights(&keep(&|k| k == kind || k == 52), &mut found);
            }
            for group in 0..17 {
                let inside =
                    |k: usize| k < 52 && if group < 13 { k % 13 == group } else { k / 13 == group - 13 };
                try_weights(&keep(&inside), &mut found);
            }
            // Juste assez pour ne pas piocher.
            let small: Weights =
                std::array::from_fn(|k| if k == 52 { -1_000 } else { -100 - (k as i32 % 13) });
            for kind in (0..52).filter(|k| optional.0[*k] > 0) {
                let mut weights = small;
                weights[kind] = 2_000;
                try_weights(&weights, &mut found);
            }
        }
    }
    // Les plus longs d'abord ; on garde aussi quelques petits coups.
    found.sort_by_key(|c| std::cmp::Reverse(c.total()));
    if found.len() > MAX_CANDIDATES {
        let small = found.split_off(found.len() - 3);
        found.truncate(MAX_CANDIDATES - 3);
        found.extend(small);
    }
    found.push(Counts::EMPTY);
    found
}

/// Coup demandé par le joueur : ses tuiles et sa table.
fn requested(spot: &Spot, action: &Action) -> Result<(Counts, Option<Vec<TableSet>>), String> {
    let Action::Play { table } = action else {
        return match action {
            Action::Draw | Action::Pass | Action::Timeout => Ok((Counts::EMPTY, None)),
            _ => Err("un abandon ne s'analyse pas".into()),
        };
    };
    let rack: HashSet<TileId> = spot.rack.iter().copied().collect();
    let mut before: Vec<TileId> = spot.table.iter().flat_map(|s| s.tiles.iter().copied()).collect();
    let (mine, mut others): (Vec<TileId>, Vec<TileId>) =
        table.iter().flat_map(|s| s.tiles.iter().copied()).partition(|t| rack.contains(t));
    before.sort();
    others.sort();
    let unique: HashSet<&TileId> = mine.iter().collect();
    if before != others || unique.len() != mine.len() || mine.is_empty() {
        return Err("le coup demandé n'utilise pas les bonnes tuiles".into());
    }
    if table.iter().any(|s| check_set(&s.tiles).is_err()) {
        return Err("le coup demandé laisse une combinaison invalide".into());
    }
    if !spot.opened[spot.me] {
        let new = table.iter().filter(|s| s.tiles.iter().any(|t| rack.contains(t)));
        let (mut points, mut has_run) = (0, spot.opening.run == OpeningRun::None);
        for set in new {
            let Ok(info) = check_set(&set.tiles) else { continue };
            points += info.points;
            has_run |= info.kind == SetKind::Run
                && (spot.opening.run == OpeningRun::Any || !set.tiles.iter().any(|t| t.is_joker()));
        }
        if points < u32::from(spot.opening.points) || !has_run {
            return Err("le coup demandé n'ouvre pas".into());
        }
    }
    Ok((Counts::of(&mine), Some(table.clone())))
}

/// Une pioche a-t-elle permis de poser plus (1 ou 0), et la chance que cela arrive avant de piocher.
pub fn draw_luck(solver: &mut Solver, view: &PlayerView, drawn: TileKind) -> Result<(f64, f64), String> {
    let odds = tile_odds(solver, view)?;
    let mut copies = [2.0; 53];
    for tile in view.rack.iter().chain(view.table.iter().flat_map(|s| &s.tiles)) {
        copies[usize::from(u8::from(tile.kind()))] -= 1.0;
    }
    let useful: f64 = odds.iter().zip(copies).filter(|(o, _)| o.unlocks).map(|(_, n)| n).sum();
    let actual = odds[usize::from(u8::from(drawn))].unlocks;
    Ok((f64::from(u8::from(actual)), useful / copies.iter().sum::<f64>()))
}

/// Où peut être chaque tuile, d'après les seules tuiles visibles.
pub fn tile_odds(solver: &mut Solver, view: &PlayerView) -> Result<Vec<TileOdds>, String> {
    // Ces chances ne dépendent pas du joueur au trait.
    let view = PlayerView { current: view.me, history: vec![], ..view.clone() };
    let spot = Spot::new(&AnalysisInput::Player { view })?;
    let rack = Counts::of(&spot.rack);
    let table = spot.table_counts();
    let hidden = spot.hidden.len();
    // Chance qu'au moins un des `copies` exemplaires soit parmi `places` tuiles cachées.
    let at_least_one = |copies: usize, places: usize| {
        let none: f64 =
            (0..copies).map(|i| (hidden - places).saturating_sub(i) as f64 / (hidden - i) as f64).product();
        if copies == 0 { 0.0 } else { 1.0 - none }
    };
    let held: usize =
        (0..spot.known.len()).filter(|p| *p != spot.me).map(|p| usize::from(spot.rack_counts[p])).sum();
    let mine = spot.opened[spot.me];
    let base = most(solver, &table, &rack, mine, spot.opening);
    Ok((0..53)
        .map(|kind| {
            let copies = spot.hidden.iter().filter(|k| usize::from(u8::from(**k)) == kind).count();
            let players = spot.rack_counts.iter().enumerate().map(|(p, count)| {
                if p == spot.me {
                    f64::from(u8::from(rack.0[kind] > 0))
                } else {
                    at_least_one(copies, usize::from(*count))
                }
            });
            let mut with = rack;
            with.0[kind] += u8::from(copies > 0);
            TileOdds {
                kind: TileKind::try_from(kind as u8).expect("0 à 52"),
                pool: at_least_one(copies, hidden - held),
                players: players.collect(),
                unlocks: copies > 0 && most(solver, &table, &with, mine, spot.opening) > base,
            }
        })
        .collect())
}
