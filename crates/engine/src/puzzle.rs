//! Exercices : tirés de parties entre bots, vérifiés avant d'être proposés, corrigés selon le but.
//!
//! La cote de départ dit ce qu'il faut voir : la main seule, le bout des combinaisons, puis la table
//! cassée de plus en plus loin, comme les niveaux des bots.

use crate::bots::{Hand, Vision};
use crate::endgame::{EndState, Endgame};
use crate::plan::{quick_table, steps};
use crate::*;
use rumikube_core::*;
use std::collections::HashSet;

/// Écart de cote accepté avec la demande, puis ce que l'on ajoute à chaque partie sans succès.
const CLOSE: f64 = 60.0;
const PATIENCE: f64 = 40.0;
/// Ajout maximum pour le nombre d'étapes.
const MOST_STEPS: f64 = 420.0;
const RATINGS: std::ops::RangeInclusive<f64> = 300.0..=2400.0;
/// Ce qu'un joueur de cette cote voit.
const SIGHT: [(Vision, f64); 8] = [
    (Vision::RackOnly, 500.0),
    (Vision::Ends, 750.0),
    (Vision::Sets(1), 950.0),
    (Vision::Sets(2), 1150.0),
    (Vision::Sets(3), 1350.0),
    (Vision::Sets(4), 1500.0),
    (Vision::Sets(5), 1650.0),
    (Vision::Everything, 1850.0),
];

#[derive(Clone, Debug, serde::Deserialize)]
pub struct PuzzleRequest {
    pub kind: Option<PuzzleKind>,
    pub theme: Option<PuzzleTheme>,
    pub rating: f64,
    pub seed: String,
}

fn kinds_for(theme: PuzzleTheme) -> &'static [PuzzleKind] {
    use PuzzleKind::*;
    match theme {
        PuzzleTheme::Basics => &[ValidSet, Repair, MaxPlay],
        PuzzleTheme::Opening => &[Opening],
        PuzzleTheme::Extend => &[MaxPlay, PlaceTile],
        PuzzleTheme::SplitRun | PuzzleTheme::StealGroup | PuzzleTheme::Chain => &[MaxPlay, PlaceTile, Finish],
        PuzzleTheme::Joker => &[FreeJoker, MaxPlay],
        PuzzleTheme::Strategy => &[BestMove],
        PuzzleTheme::Counting => &[Odds, Memory],
        PuzzleTheme::Endgame => &[Endgame],
    }
}

/// Cotes que chaque type couvre bien.
pub fn puzzle_range(kind: PuzzleKind) -> (f64, f64) {
    match kind {
        PuzzleKind::ValidSet => (300.0, 800.0),
        PuzzleKind::Opening => (400.0, 1100.0),
        PuzzleKind::MaxPlay | PuzzleKind::PlaceTile | PuzzleKind::Finish => (500.0, 2200.0),
        PuzzleKind::FreeJoker => (800.0, 1800.0),
        PuzzleKind::Repair => (550.0, 1700.0),
        PuzzleKind::BestMove => (1000.0, 1700.0),
        PuzzleKind::Odds => (450.0, 1300.0),
        PuzzleKind::Memory => (450.0, 1700.0),
        PuzzleKind::Endgame => (950.0, 1900.0),
    }
}

/// Même demande, même exercice. Rend le plus proche de la cote voulue parmi ceux trouvés.
pub fn generate_puzzle(request: &PuzzleRequest) -> Result<Puzzle, String> {
    use PuzzleKind::*;
    let mut rng = Rng::from_text(&format!("exercice/{}", request.seed));
    let all =
        [ValidSet, Opening, MaxPlay, PlaceTile, FreeJoker, Finish, Repair, BestMove, Odds, Memory, Endgame];
    let kinds = request.kind.as_ref().map(std::slice::from_ref);
    let kinds = kinds.or(request.theme.map(kinds_for)).unwrap_or(&all);
    // De préférence un type qui couvre cette cote, sinon la cote la plus proche que le type permet.
    let covers = |k: &&PuzzleKind| (puzzle_range(**k).0..=puzzle_range(**k).1).contains(&request.rating);
    let suited: Vec<PuzzleKind> = kinds.iter().filter(covers).copied().collect();
    let kinds = if suited.is_empty() { kinds } else { &suited };
    let kind = kinds[rng.below(kinds.len())];
    let (low, high) = puzzle_range(kind);
    let request = &PuzzleRequest { rating: request.rating.clamp(low, high), ..request.clone() };
    // Un « meilleur choix » demande des secondes d'analyse : on est moins exigeant sur la cote.
    let close = if kind == BestMove { 400.0 } else { CLOSE };
    let mut maker = Maker { solver: Solver::new(), rng, best: None, request, kind, left: 25, close };
    for _ in 0..60 {
        match kind {
            ValidSet => {
                let puzzle = maker.valid_set();
                maker.offer(puzzle);
            }
            Opening => maker.deal_openings(),
            _ => maker.search_game(),
        }
        if maker.done() {
            break;
        }
        maker.close += PATIENCE;
    }
    let mut puzzle = maker.best.map(|(_, p)| p).ok_or("aucun exercice trouvé pour cette demande")?;
    puzzle.id = format!("{}-{}", format!("{kind:?}").to_lowercase(), request.seed);
    Ok(puzzle)
}

struct Maker<'a> {
    solver: Solver,
    rng: Rng,
    best: Option<(f64, Puzzle)>,
    request: &'a PuzzleRequest,
    kind: PuzzleKind,
    /// Analyses encore permises, pour les types qui coûtent cher.
    left: u32,
    close: f64,
}

impl Maker<'_> {
    fn done(&self) -> bool {
        self.left == 0 || self.best.as_ref().is_some_and(|(gap, _)| *gap <= self.close)
    }

    /// Garde l'exercice s'il est juste, sur le bon thème, et plus proche de la cote voulue.
    fn offer(&mut self, puzzle: Option<Puzzle>) {
        let Some(puzzle) = puzzle else { return };
        if self.request.theme.is_some_and(|t| !puzzle.themes.contains(&t)) {
            return;
        }
        let gap = (puzzle.rating - self.request.rating).abs();
        if self.best.as_ref().is_none_or(|(best, _)| gap < *best) && solution_is_right(&puzzle) {
            self.best = Some((gap, puzzle));
        }
    }

    /// Une cote entre `low` et `high` peut-elle faire mieux que l'exercice gardé ?
    fn promising(&self, low: f64, high: f64) -> bool {
        let wanted = self.request.rating;
        let gap = (low - wanted).max(wanted - high).max(0.0);
        self.best.as_ref().is_none_or(|(best, _)| gap < *best)
    }

    /// Des mains de 14 à 24 tuiles, comme après quelques pioches.
    fn deal_openings(&mut self) {
        for _ in 0..20 {
            let seats = (0..2).map(|i| Seat::Human { name: i.to_string() }).collect();
            let seed = self.rng.next_u64().to_string();
            let mut state = create_game(&seed, seats, puzzle_config(), None).expect("2 joueurs");
            let me = usize::from(state.current);
            let more = state.pool.len() - self.rng.below(11);
            let drawn = state.pool.split_off(more);
            state.racks[me].extend(drawn);
            let view = view_for(&state, state.current, vec![]).expect("joueur au trait");
            let puzzle = self.opening(&view);
            self.offer(puzzle);
            if self.done() {
                return;
            }
        }
    }

    /// Joue une partie entre bots et essaie d'en tirer des exercices.
    fn search_game(&mut self) {
        let players = 2 + self.rng.below(3);
        let seed = self.rng.next_u64().to_string();
        let seats = (0..players).map(|i| Seat::Human { name: i.to_string() }).collect();
        let mut state = create_game(&seed, seats, puzzle_config(), None).expect("2 à 4 joueurs");
        let vision = SIGHT[1 + self.rng.below(7)].0;
        let mut history: Vec<(Position, PublicEvent)> = vec![];
        while state.result.is_none() && !self.done() {
            let view = view_for(&state, state.current, vec![]).expect("joueur au trait");
            let puzzle = match self.kind {
                PuzzleKind::Memory => self.memory(&view, &history),
                PuzzleKind::Endgame => self.cut_endgame(&state),
                _ => self.try_view(&view),
            };
            self.offer(puzzle);
            let hand = Hand::new(&view);
            let opening =
                if view.opened[usize::from(view.me)] { Opening::NONE } else { view.config.opening() };
            let table = hand.see(&mut self.solver, vision, &most_tiles()).and_then(|played| {
                quick_table(&mut self.solver, &view.table, &played.pick(&view.rack), opening)
            });
            let action = match table {
                Some(table) => Action::Play { table },
                None if state.pool.is_empty() => Action::Pass,
                None => Action::Draw,
            };
            let hidden = Position {
                racks: view.rack_counts.iter().map(|n| Rack::Unknown { unknown: *n }).collect(),
                ..position_of(&view)
            };
            let (next, events) = apply_action(&state, &action).expect("coup légal");
            history.extend(events.into_iter().map(|e| (hidden.clone(), e)));
            state = next;
        }
    }

    /// Une finale tirée du milieu d'une partie : la table, quelques tuiles de chaque main, le reste hors jeu.
    /// Avec les 106 tuiles et une pioche vide, presque tout se pose et chacun finit en un tour.
    fn cut_endgame(&mut self, state: &GameState) -> Option<Puzzle> {
        let me = usize::from(state.current);
        let other = (me + 1) % state.racks.len();
        let table: Vec<TileId> = state.table.iter().flat_map(|s| s.tiles.clone()).collect();
        if table.len() < 9 {
            return None;
        }
        for _ in 0..4 {
            let racks = [me, other].map(|p| {
                let mut rack = state.racks[p].clone();
                self.rng.shuffle(&mut rack);
                rack.truncate(3 + self.rng.below(5));
                rack.sort();
                rack
            });
            let finishes = |solver: &mut Solver, rack: &[TileId]| {
                solver.is_feasible(&Counts::of(table.iter().chain(rack)))
            };
            if racks.iter().all(|r| !finishes(&mut self.solver, r))
                && let Some(puzzle) = self.endgame(&state.table, &racks)
            {
                return Some(puzzle);
            }
        }
        None
    }

    fn try_view(&mut self, view: &PlayerView) -> Option<Puzzle> {
        if self.kind != PuzzleKind::Repair
            && self.kind != PuzzleKind::Odds
            && !view.opened[usize::from(view.me)]
        {
            return None;
        }
        match self.kind {
            PuzzleKind::MaxPlay => self.max_play(view, 2),
            PuzzleKind::PlaceTile => {
                let tile = view.rack[self.rng.below(view.rack.len())];
                self.place_tile(view, tile)
            }
            PuzzleKind::FreeJoker => self.free_joker(view),
            PuzzleKind::Finish => {
                // Vider sa main d'un coup est rare : on n'y laisse que ce qui se pose, le reste va à la pioche.
                let played = Hand::new(view).see(&mut self.solver, Vision::Everything, &most_tiles())?;
                let mut view = view.clone();
                view.rack = played.pick(&view.rack);
                let count = &mut view.rack_counts[usize::from(view.me)];
                view.pool_count += *count - view.rack.len() as u8;
                *count = view.rack.len() as u8;
                self.finish(&view)
            }
            PuzzleKind::Repair => self.repair(view),
            PuzzleKind::BestMove if self.rng.below(3) == 0 => self.best_move(view),
            PuzzleKind::Odds => self.odds(view),
            _ => None,
        }
    }

    fn valid_set(&mut self) -> Option<Puzzle> {
        let rng = &mut self.rng;
        let kind = |c: usize, n: usize| TileKind::new(Color::ALL[c % 4], n as u8);
        let run = rng.below(2) == 0;
        let long = if run { 3 + rng.below(5) } else { 3 + rng.below(2) };
        let mut kinds: Vec<TileKind> = if run {
            let (color, first) = (rng.below(4), 1 + rng.below(14 - long));
            (0..long).map(|i| kind(color, first + i)).collect()
        } else {
            let (number, skip) = (1 + rng.below(13), rng.below(4));
            (0..long).map(|i| kind(skip + i, number)).collect()
        };
        let mut hard = 0.0;
        // Un piège : une tuile change un peu, ou la suite repart à 1 après 13.
        match rng.below(6) {
            0 | 1 => {
                let at = rng.below(kinds.len());
                let (color, number) = kinds[at].face()?;
                kinds[at] = if rng.below(2) == 0 {
                    kind(color as usize + 1 + rng.below(3), number as usize)
                } else {
                    kind(color as usize, 1 + number as usize % 13)
                };
                hard += 60.0;
            }
            2 if run => {
                let color = kinds[0].face()?.0 as usize;
                kinds = [12, 13, 1].map(|n| kind(color, n)).to_vec();
                hard += 150.0;
            }
            _ => {}
        }
        for _ in 0..rng.below(3) {
            let at = rng.below(kinds.len());
            kinds[at] = JOKER_KIND;
            hard += 120.0;
        }
        let mut used = HashSet::new();
        let tiles: Vec<TileId> =
            kinds.iter().map(|k| k.tiles().into_iter().find(|t| used.insert(*t))).collect::<Option<_>>()?;
        let info = check_set(&tiles);
        let count = tiles.len() as u8;
        let position = Position {
            table: vec![TableSet { id: "s0".into(), tiles }],
            racks: vec![Rack::Known(vec![]), Rack::Unknown { unknown: 0 }],
            pool_count: 106 - count,
            current: 0,
            opened: vec![true, true],
        };
        let choices = vec![PuzzleChoice::Boolean { value: true }, PuzzleChoice::Boolean { value: false }];
        let accepted = vec![u8::from(info.is_err())];
        let rating = 300.0 + hard + 40.0 * f64::from(count - 3) + if info.is_ok() { 0.0 } else { 40.0 };
        let goal = PuzzleGoal::Choice { choices, accepted };
        Some(new_puzzle(PuzzleKind::ValidSet, vec![PuzzleTheme::Basics], rating, position, goal, vec![]))
    }

    fn opening(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let hand = Hand::new(view);
        let played = hand.see(&mut self.solver, Vision::RackOnly, &most_tiles())?;
        // Le corrigé montre l'ouverture la plus courte.
        let short: Weights = std::array::from_fn(|k| if k == 52 { -1500 } else { -1000 - (k as i32 % 13) });
        let shortest = hand.see(&mut self.solver, Vision::RackOnly, &short).unwrap_or(played);
        let mv = hand.build(&mut self.solver, shortest)?;
        let EngineMove::Play { tiles, table, .. } = &mv else { return None };
        let new = &table[view.table.len()..];
        let points: u32 = new.iter().filter_map(|s| check_set(&s.tiles).ok()).map(|s| s.points).sum();
        let joker = tiles.iter().any(|t| t.is_joker());
        let mut themes = vec![PuzzleTheme::Opening];
        themes.extend(joker.then_some(PuzzleTheme::Joker));
        let rating = 400.0
            + 200.0 * (new.len() - 1) as f64
            + 250.0 * f64::from(u8::from(joker))
            + 15.0 * view.rack.len().saturating_sub(10) as f64
            + 5.0 * f64::from(40 - points.min(40));
        let required = u32::from(view.config.opening_points);
        let goal = PuzzleGoal::OpeningAtLeast { points: required };
        Some(new_puzzle(PuzzleKind::Opening, themes, rating, position_of(view), goal, vec![mv]))
    }

    fn max_play(&mut self, view: &PlayerView, least: usize) -> Option<Puzzle> {
        let hand = Hand::new(view);
        let most = hand.see(&mut self.solver, Vision::Everything, &most_tiles())?.total();
        if (most as usize) < least {
            return None;
        }
        let (base, played) = weakest_sight(&mut self.solver, view, &most_tiles(), |c| c.total() >= most)?;
        if !self.promising(base, base + MOST_STEPS) {
            return None;
        }
        let mv = hand.build(&mut self.solver, played)?;
        let (themes, rating) = (themes_of(view, &mv), base + step_bonus(&mv));
        let goal = PuzzleGoal::PlayAtLeast { tiles: most as u8 };
        Some(new_puzzle(PuzzleKind::MaxPlay, themes, rating, position_of(view), goal, vec![mv]))
    }

    fn finish(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let puzzle = self.max_play(view, view.rack.len().max(2))?;
        Some(Puzzle { kind: PuzzleKind::Finish, goal: PuzzleGoal::EmptyRack, ..puzzle })
    }

    fn place_tile(&mut self, view: &PlayerView, tile: TileId) -> Option<Puzzle> {
        let wanted = usize::from(u8::from(tile.kind()));
        // Poser cette tuile, et le moins possible avec.
        let weights: Weights = std::array::from_fn(|k| if k == wanted { 30_000 } else { -100 });
        let places = |c: &Counts| c.0[wanted] > 0;
        let (base, played) = weakest_sight(&mut self.solver, view, &weights, places)?;
        if !self.promising(base, base + MOST_STEPS) {
            return None;
        }
        // Une seule suffit : le poids pousse à poser les deux copies.
        let mut tiles = vec![tile];
        let mut rest = played;
        rest.0[wanted] -= 1;
        tiles.extend(rest.pick(&view.rack.iter().copied().filter(|t| *t != tile).collect::<Vec<_>>()));
        let mv = plan_move(&mut self.solver, &view.table, &tiles, Opening::NONE)?;
        let (themes, rating) = (themes_of(view, &mv), base + step_bonus(&mv));
        Some(new_puzzle(
            PuzzleKind::PlaceTile,
            themes,
            rating,
            position_of(view),
            PuzzleGoal::Place { tile },
            vec![mv],
        ))
    }

    /// Le joker doit quitter ses voisins et rejoindre une combinaison avec une tuile de la main.
    fn free_joker(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let set = view.table.iter().find(|s| s.tiles.iter().filter(|t| t.is_joker()).count() == 1)?;
        let joker = *set.tiles.iter().find(|t| t.is_joker())?;
        let others: Vec<TileId> = view
            .table
            .iter()
            .filter(|s| s.id != set.id)
            .flat_map(|s| s.tiles.iter().copied())
            .filter(|t| !t.is_joker())
            .collect();
        let mut best: Option<EngineMove> = None;
        for a in view.rack.iter().copied().filter(|t| !t.is_joker()) {
            for b in
                view.rack.iter().copied().filter(|b| *b > a && !b.is_joker()).chain(others.iter().copied())
            {
                let Some(new) = arrange_set(&[a, joker, b]) else { continue };
                let cost =
                    |mv: &EngineMove| if let EngineMove::Play { steps, .. } = mv { steps.len() } else { 0 };
                let Some(mv) = self.rebuild_without(view, &new) else { continue };
                if best.as_ref().is_none_or(|known| cost(&mv) < cost(known)) {
                    best = Some(mv);
                }
            }
        }
        let mv = best?;
        let mut themes = themes_of(view, &mv);
        if !themes.contains(&PuzzleTheme::Joker) {
            themes.push(PuzzleTheme::Joker);
        }
        let goal = PuzzleGoal::ReplayJoker { joker };
        let rating = 800.0 + 2.5 * step_bonus(&mv);
        Some(new_puzzle(PuzzleKind::FreeJoker, themes, rating, position_of(view), goal, vec![mv]))
    }

    /// Le coup qui forme `new` et répare le reste de la table, avec le moins de tuiles de la main.
    fn rebuild_without(&mut self, view: &PlayerView, new: &[TileId]) -> Option<EngineMove> {
        let touched = |s: &&TableSet| s.tiles.iter().any(|t| new.contains(t));
        let intact: Vec<TableSet> = view.table.iter().filter(|s| !touched(s)).cloned().collect();
        let mut loose: Vec<TileId> =
            view.table.iter().filter(touched).flat_map(|s| s.tiles.clone()).collect();
        loose.retain(|t| !new.contains(t));
        let rack: Vec<TileId> = view.rack.iter().copied().filter(|t| !new.contains(t)).collect();
        let all = intact.iter().flat_map(|s| &s.tiles).chain(&loose);
        let problem = Problem {
            required: Counts::of(all),
            optional: Counts::of(&rack),
            weights: &[-1; 53],
            opening: Opening::NONE,
            habits: None,
        };
        let help = self.solver.solve(&problem)?.played.pick(&rack);
        loose.extend(&help);
        let EngineMove::Play { mut table, .. } = plan_move(&mut self.solver, &intact, &loose, Opening::NONE)?
        else {
            return None;
        };
        table.push(TableSet { id: "joker".into(), tiles: new.to_vec() });
        let tiles = new.iter().copied().filter(|t| view.rack.contains(t)).chain(help).collect();
        let steps = steps(&view.table, &table);
        Some(EngineMove::Play { tiles, table: apply_steps(&view.table, &steps), steps })
    }

    /// Des combinaisons de la table, dont quelques tuiles ont changé de place.
    fn repair(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let count = 2 + self.rng.below(5);
        if view.table.len() < count {
            return None;
        }
        let mut order: Vec<usize> = (0..view.table.len()).collect();
        self.rng.shuffle(&mut order);
        let right: Vec<TableSet> = order[..count].iter().map(|i| view.table[*i].clone()).collect();
        let mut broken = right.clone();
        let moves = 1 + self.rng.below(count + 1);
        for _ in 0..moves {
            let (from, to) = (self.rng.below(count), self.rng.below(count));
            if from != to && broken[from].tiles.len() > 1 {
                let at = self.rng.below(broken[from].tiles.len());
                let tile = broken[from].tiles.remove(at);
                let at = self.rng.below(broken[to].tiles.len() + 1);
                broken[to].tiles.insert(at, tile);
            }
        }
        let wrong = broken.iter().filter(|s| check_set(&s.tiles).is_err()).count();
        if wrong < 2 {
            return None;
        }
        let steps = steps(&broken, &right);
        let tiles: usize = right.iter().map(|s| s.tiles.len()).sum();
        let rating = 350.0 + 130.0 * steps.len() as f64 + 12.0 * tiles as f64;
        let position = Position {
            table: broken,
            racks: vec![Rack::Known(vec![]), Rack::Unknown { unknown: 0 }],
            pool_count: 106 - tiles as u8,
            current: 0,
            opened: vec![true, true],
        };
        let themes = if steps.len() >= 3 {
            vec![PuzzleTheme::Basics, PuzzleTheme::Chain]
        } else {
            vec![PuzzleTheme::Basics]
        };
        let mv = EngineMove::Play { tiles: vec![], table: right, steps };
        Some(new_puzzle(PuzzleKind::Repair, themes, rating, position, PuzzleGoal::RepairTable, vec![mv]))
    }

    fn best_move(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let input = AnalysisInput::Player { view: view.clone() };
        let mut analysis = Analysis::new(&input, 4, &[], self.rng.next_u64()).ok()?;
        if analysis.done() {
            return None;
        }
        self.left -= 1;
        for _ in 0..3 {
            analysis.run(1, 1);
            if analysis.done() || analysis.lead()?.0 < 0.06 {
                return None;
            }
        }
        // Le meilleur doit l'être nettement, sinon la question serait injuste.
        analysis.run(12, 1);
        let (lead, error) = analysis.lead()?;
        if lead < 0.05 || lead < 2.6 * error {
            return None;
        }
        let lines = analysis.update().lines;
        let count = |mv: &EngineMove| if let EngineMove::Play { tiles, .. } = mv { tiles.len() } else { 0 };
        let best = lines[0].mv.clone();
        let greedy = lines.iter().all(|l| count(&l.mv) <= count(&best));
        let rating = 1000.0 + if greedy { 0.0 } else { 400.0 } + 1500.0 * (0.25 - lead).max(0.0);
        self.choose_move(view, best, lines.into_iter().map(|l| l.mv).collect(), rating)
    }

    fn choose_move(
        &mut self,
        view: &PlayerView,
        best: EngineMove,
        mut moves: Vec<EngineMove>,
        rating: f64,
    ) -> Option<Puzzle> {
        if moves.len() < 2 {
            return None;
        }
        self.rng.shuffle(&mut moves);
        let accepted = vec![moves.iter().position(|m| *m == best)? as u8];
        let choices = moves.into_iter().map(|mv| PuzzleChoice::Move { mv }).collect();
        let goal = PuzzleGoal::Choice { choices, accepted };
        let themes = vec![PuzzleTheme::Strategy];
        Some(new_puzzle(PuzzleKind::BestMove, themes, rating, position_of(view), goal, vec![best]))
    }

    /// Une seule des quatre tuiles a le plus d'exemplaires encore cachés.
    fn odds(&mut self, view: &PlayerView) -> Option<Puzzle> {
        let mut seen = Counts::of(&view.rack);
        seen += &Counts::of(view.table.iter().flat_map(|s| &s.tiles));
        let most = self.rng.below(2) as u8;
        let mut with = |copies: &dyn Fn(u8) -> bool| {
            let mut kinds: Vec<usize> = (0..52).filter(|k| copies(seen.0[*k])).collect();
            self.rng.shuffle(&mut kinds);
            kinds
        };
        let right = *with(&|n| n == most).first()?;
        let mut kinds = with(&|n| n > most);
        kinds.truncate(3);
        if kinds.len() < 3 {
            return None;
        }
        kinds.push(right);
        let visible = f64::from(seen.total());
        let rating = 350.0 + 9.0 * visible + 250.0 * f64::from(most);
        self.choose_tile(PuzzleKind::Odds, position_of(view), kinds, right, rating)
    }

    /// Des coups à regarder, puis une question : laquelle de ces tuiles est sortie ?
    /// La position est celle d'avant ces coups et ne montre aucune main, pour ne pas donner la réponse.
    fn memory(&mut self, view: &PlayerView, history: &[(Position, PublicEvent)]) -> Option<Puzzle> {
        let count = 2 + self.rng.below(6);
        let shown = &history[history.len().checked_sub(count)?..];
        let mut before = Counts::of(shown[0].0.table.iter().flat_map(|s| &s.tiles));
        let mut out = Counts::EMPTY;
        for (_, event) in shown {
            if let PublicEvent::Played { tiles, .. } = event {
                out += &Counts::of(tiles);
            }
        }
        let mut new: Vec<usize> = (0..52).filter(|k| out.0[*k] > 0 && before.0[*k] == 0).collect();
        before += &out;
        let mut never: Vec<usize> = (0..52).filter(|k| before.0[*k] == 0).collect();
        if new.is_empty() || never.len() < 3 {
            return None;
        }
        self.rng.shuffle(&mut new);
        self.rng.shuffle(&mut never);
        let kinds = vec![new[0], never[0], never[1], never[2]];
        let rating =
            350.0 + 45.0 * f64::from(out.total()) + 60.0 * count as f64 + 3.0 * view.table.len() as f64;
        let puzzle = self.choose_tile(PuzzleKind::Memory, shown[0].0.clone(), kinds, new[0], rating)?;
        Some(Puzzle { history: Some(shown.iter().map(|(_, e)| e.clone()).collect()), ..puzzle })
    }

    fn choose_tile(
        &mut self,
        kind: PuzzleKind,
        position: Position,
        mut kinds: Vec<usize>,
        right: usize,
        rating: f64,
    ) -> Option<Puzzle> {
        self.rng.shuffle(&mut kinds);
        let accepted = vec![kinds.iter().position(|k| *k == right)? as u8];
        let tile = |k: usize| TileKind::new(Color::ALL[k / 13], (k % 13) as u8 + 1);
        let choices = kinds.into_iter().map(|k| PuzzleChoice::Tile { kind: tile(k) }).collect();
        let goal = PuzzleGoal::Choice { choices, accepted };
        Some(new_puzzle(kind, vec![PuzzleTheme::Counting], rating, position, goal, vec![]))
    }

    /// Pioche vide, mains visibles, victoire certaine, mais pas avec n'importe quel coup.
    fn endgame(&mut self, table: &[TableSet], racks: &[Vec<TileId>; 2]) -> Option<Puzzle> {
        let end = EndState {
            table: Counts::of(table.iter().flat_map(|s| &s.tiles)),
            racks: [Counts::of(&racks[0]), Counts::of(&racks[1])],
            opened: [true; 2],
            current: 0,
            passes: 0,
            opening: puzzle_config().opening(),
        };
        let moves = Endgame::new(400_000).moves(&end)?;
        let winning: Vec<_> = moves.iter().filter(|(_, v)| v.win > 0.5).collect();
        let turns = winning.iter().map(|(_, v)| v.turns).min()?;
        let share = winning.len() as f64 / moves.len() as f64;
        if turns < 3 || share > 0.7 {
            return None;
        }
        let rating = 700.0 + 80.0 * f64::from(turns.min(8)) + 900.0 * (0.7 - share);
        if !self.promising(rating, rating) {
            return None;
        }
        let position = Position {
            table: table.to_vec(),
            racks: racks.iter().map(|r| Rack::Known(r.clone())).collect(),
            pool_count: 0,
            current: 0,
            opened: vec![true; 2],
        };
        let input = AnalysisInput::Position { position: position.clone(), config: puzzle_config() };
        let line = Analysis::new(&input, 1, &[], 1).ok()?.best_line();
        let solution = std::iter::once(line.mv).chain(line.continuation).collect();
        let (kind, themes) = (PuzzleKind::Endgame, vec![PuzzleTheme::Endgame]);
        Some(new_puzzle(kind, themes, rating, position, PuzzleGoal::WinEndgame, solution))
    }
}

fn new_puzzle(
    kind: PuzzleKind,
    themes: Vec<PuzzleTheme>,
    rating: f64,
    position: Position,
    goal: PuzzleGoal,
    solution: Vec<EngineMove>,
) -> Puzzle {
    let rating = rating.clamp(*RATINGS.start(), *RATINGS.end()).round();
    Puzzle { version: 1, id: String::new(), kind, themes, rating, position, goal, solution, history: None }
}

/// Les règles par défaut de l'application : 30 points avec une tierce franche.
fn puzzle_config() -> GameConfig {
    GameConfig { opening_run: OpeningRun::Pure, ..GameConfig::CLASSIC }
}

fn step_bonus(mv: &EngineMove) -> f64 {
    let EngineMove::Play { steps, .. } = mv else { return 0.0 };
    (35.0 * steps.len().saturating_sub(1) as f64).min(MOST_STEPS)
}

/// La vision la plus faible qui trouve un coup acceptable, et ce coup.
fn weakest_sight(
    solver: &mut Solver,
    view: &PlayerView,
    weights: &Weights,
    enough: impl Fn(&Counts) -> bool,
) -> Option<(f64, Counts)> {
    let hand = Hand::new(view);
    // Le plus fort d'abord : s'il ne trouve pas, personne ne trouve.
    let best = hand.see(solver, Vision::Everything, weights).filter(&enough)?;
    let weaker = SIGHT[..7]
        .iter()
        .find_map(|(vision, rating)| Some((*rating, hand.see(solver, *vision, weights).filter(&enough)?)));
    Some(weaker.unwrap_or((SIGHT[7].1, best)))
}

fn themes_of(view: &PlayerView, mv: &EngineMove) -> Vec<PuzzleTheme> {
    let EngineMove::Play { steps, .. } = mv else { return vec![] };
    let mut themes = vec![];
    let mut add = |theme| {
        if !themes.contains(&theme) {
            themes.push(theme);
        }
    };
    let mut table = view.table.clone();
    for step in steps {
        if let StepSource::Set { set_id } = &step.from {
            let set = table.iter().find(|s| s.id == *set_id).expect("étape valide");
            match check_set(&set.tiles).map(|s| s.kind) {
                Ok(SetKind::Group) => add(PuzzleTheme::StealGroup),
                Ok(SetKind::Run) => add(PuzzleTheme::SplitRun),
                Err(_) => {}
            }
        }
        if step.tiles.iter().any(|t| t.is_joker()) {
            add(PuzzleTheme::Joker);
        }
        table = apply_steps(&table, std::slice::from_ref(step));
    }
    let moved = steps.iter().filter(|s| s.from != StepSource::Rack).count();
    if moved >= 3 {
        add(PuzzleTheme::Chain);
    }
    if moved == 0 {
        let extends = steps.iter().any(|s| view.table.iter().any(|t| t.id == s.to.set_id));
        add(if extends { PuzzleTheme::Extend } else { PuzzleTheme::Basics });
    }
    themes
}

fn solution_is_right(puzzle: &Puzzle) -> bool {
    let answer = match (&puzzle.goal, puzzle.solution.first()) {
        (PuzzleGoal::Choice { accepted, .. }, _) => PuzzleAnswer::Choice { index: accepted[0] },
        // Le résultat vient d'une recherche exacte.
        (PuzzleGoal::WinEndgame, first) => return first.is_some(),
        (_, Some(EngineMove::Play { table, .. })) => PuzzleAnswer::Table { table: table.clone() },
        _ => return false,
    };
    check_puzzle(puzzle, &answer).is_ok_and(|v| v.correct)
}

/// Toute réponse qui atteint le but est acceptée, même différente du corrigé.
pub fn check_puzzle(puzzle: &Puzzle, answer: &PuzzleAnswer) -> Result<PuzzleVerdict, String> {
    let verdict = |correct| PuzzleVerdict { correct, error: None, achieved: None, required: None };
    let table = match (&puzzle.goal, answer) {
        (PuzzleGoal::Choice { accepted, .. }, PuzzleAnswer::Choice { index }) => {
            return Ok(verdict(accepted.contains(index)));
        }
        (PuzzleGoal::WinEndgame, _) => return Err("une finale se joue contre le moteur".into()),
        (PuzzleGoal::Choice { .. }, _) | (_, PuzzleAnswer::Choice { .. }) => {
            return Err("cette réponse ne convient pas à cet exercice".into());
        }
        (_, PuzzleAnswer::Table { table }) => table,
    };
    let score = |achieved: u32, required: u32| {
        if achieved >= required {
            verdict(true)
        } else {
            PuzzleVerdict { achieved: Some(achieved), required: Some(required), ..verdict(false) }
        }
    };
    let position = &puzzle.position;
    if puzzle.goal == PuzzleGoal::RepairTable {
        return Ok(match check_repair(&position.table, table) {
            Ok(()) => verdict(true),
            Err(error) => PuzzleVerdict { error: Some(error), ..verdict(false) },
        });
    }
    let seats = (0..position.racks.len()).map(|i| Seat::Human { name: i.to_string() }).collect();
    let mut config = puzzle_config();
    if let PuzzleGoal::OpeningAtLeast { points } = puzzle.goal {
        config.opening_points = points as u8;
    }
    let state = game_from_position(position, seats, config, "correction")?;
    let me = usize::from(position.current);
    let after = match apply_action(&state, &Action::Play { table: table.clone() }) {
        Ok((after, _)) => after,
        Err(error) => {
            let (achieved, required) = match error {
                RuleError::OpeningTooLow { points, required } => (Some(points), Some(required)),
                _ => (None, None),
            };
            return Ok(PuzzleVerdict { error: Some(error), achieved, required, ..verdict(false) });
        }
    };
    let rack = &state.racks[me];
    let played = (rack.len() - after.racks[me].len()) as u32;
    Ok(match &puzzle.goal {
        PuzzleGoal::PlayAtLeast { tiles } => score(played, u32::from(*tiles)),
        PuzzleGoal::EmptyRack => score(played, rack.len() as u32),
        PuzzleGoal::Place { tile } => verdict(!after.racks[me].contains(tile)),
        PuzzleGoal::ReplayJoker { joker } => {
            let with = |table: &[TableSet]| {
                table.iter().find(|s| s.tiles.contains(joker)).map(|s| s.tiles.clone()).unwrap_or_default()
            };
            let (old, new) = (with(&position.table), with(table));
            let left = new.iter().all(|t| t == joker || !old.contains(t));
            verdict(left && new.iter().any(|t| rack.contains(t)))
        }
        _ => verdict(true),
    })
}

/// Mêmes tuiles qu'au départ, toutes dans des combinaisons valides.
fn check_repair(before: &[TableSet], after: &[TableSet]) -> Result<(), RuleError> {
    let tiles = |table: &[TableSet]| -> Vec<TileId> { table.iter().flat_map(|s| s.tiles.clone()).collect() };
    let (old, new) = (tiles(before), tiles(after));
    let missing: Vec<TileId> = old.iter().copied().filter(|t| !new.contains(t)).collect();
    let unknown: Vec<TileId> = new.iter().copied().filter(|t| !old.contains(t)).collect();
    let mut seen = HashSet::new();
    let twice: Vec<TileId> = new.iter().copied().filter(|t| !seen.insert(*t)).collect();
    if !missing.is_empty() {
        return Err(RuleError::TableTileMissing { tiles: missing });
    }
    if !unknown.is_empty() {
        return Err(RuleError::UnknownTile { tiles: unknown });
    }
    if !twice.is_empty() {
        return Err(RuleError::DuplicateTile { tiles: twice });
    }
    match after.iter().find_map(|s| check_set(&s.tiles).err().map(|reason| (s.id.clone(), reason))) {
        Some((set_id, reason)) => Err(RuleError::InvalidSet { set_id, reason }),
        None => Ok(()),
    }
}

/// Un exercice par erreur nette du bilan : retrouver ce qu'il fallait jouer.
pub fn puzzles_from_review(record: &GameRecord, review: &GameReview) -> Result<Vec<Puzzle>, String> {
    let request =
        PuzzleRequest { kind: None, theme: None, rating: 1000.0, seed: record.initial.seed.clone() };
    let mut maker = Maker {
        solver: Solver::new(),
        rng: Rng::from_text(&request.seed),
        best: None,
        request: &request,
        kind: PuzzleKind::BestMove,
        left: 0,
        close: 0.0,
    };
    let mut puzzles = vec![];
    for turn in &review.turns {
        if !matches!(turn.grade, MoveGrade::Mistake | MoveGrade::Blunder | MoveGrade::MissedWin) {
            continue;
        }
        let (state, _) = replay(record, Some(turn.action_index as usize))?;
        if state.current != turn.player {
            return Err("le bilan ne correspond pas à la partie".into());
        }
        let view = view_for(&state, turn.player, vec![])?;
        let puzzle = if view.opened[usize::from(view.me)] && turn.grade == MoveGrade::MissedWin {
            maker.finish(&view)
        } else {
            None
        };
        let puzzle = puzzle.or_else(|| {
            let (best, played) = (turn.best.mv.clone(), turn.played.mv.clone());
            let rating = 1000.0 + 1500.0 * (0.25 - turn.loss).max(0.0);
            maker.choose_move(&view, best.clone(), vec![best, played], rating)
        });
        if let Some(mut puzzle) = puzzle.filter(solution_is_right) {
            puzzle.id = format!("review-{}-{}", record.initial.seed, turn.action_index);
            puzzles.push(puzzle);
        }
    }
    Ok(puzzles)
}
