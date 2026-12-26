//! Bilan d'une partie : chaque tour est comparé au meilleur coup que le joueur pouvait voir.

use crate::*;
use rumikube_core::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Depth {
    Quick,
    Deep,
}

impl Depth {
    /// Distributions au départ, puis au plus quand un coup semble mauvais.
    fn deals(self) -> (u32, u32) {
        match self {
            Depth::Quick => (40, 200),
            Depth::Deep => (200, 1000),
        }
    }
}

/// Écart exigé, en erreurs types, pour parler d'une perte.
const PROOF: f64 = 2.6;
const INACCURACY: f64 = 0.03;
const MISTAKE: f64 = 0.08;
const BLUNDER: f64 = 0.15;

/// Avance d'une action à la fois, pour montrer la progression et pouvoir s'arrêter.
pub struct Review {
    record: GameRecord,
    players: Vec<PlayerIndex>,
    depth: Depth,
    state: GameState,
    history: Vec<PublicEvent>,
    next: usize,
    turns: Vec<ReviewedTurn>,
    curve: Vec<Vec<f64>>,
    /// Par joueur : pioches utiles moins pioches utiles attendues, et nombre de pioches.
    draws: Vec<(f64, u32)>,
    solver: Solver,
}

impl Review {
    pub fn new(record: GameRecord, players: Vec<PlayerIndex>, depth: Depth) -> Result<Self, String> {
        // Refuse d'emblée une partie abîmée.
        replay(&record, None)?;
        let count = record.initial.seats.len();
        if players.iter().any(|p| usize::from(*p) >= count) {
            return Err("joueur inconnu".into());
        }
        Ok(Review {
            state: record.initial.clone(),
            record,
            players,
            depth,
            history: vec![],
            next: 0,
            turns: vec![],
            curve: vec![],
            draws: vec![(0.0, 0); count],
            solver: Solver::new(),
        })
    }

    pub fn done(&self) -> bool {
        self.next == self.record.actions.len()
    }

    /// Part du travail faite, de 0 à 1.
    pub fn progress(&self) -> f64 {
        if self.record.actions.is_empty() { 1.0 } else { self.next as f64 / self.record.actions.len() as f64 }
    }

    /// Analyse une action de plus.
    pub fn step(&mut self, threads: usize) -> Result<(), String> {
        if self.done() {
            return Ok(());
        }
        let action = self.record.actions[self.next].clone();
        let me = self.state.current;
        let resigns = matches!(action, Action::Resign { .. });
        let reviewed = if !resigns && self.players.contains(&me) {
            Some(self.review_turn(&action, me, threads)?)
        } else {
            None
        };
        let before = if let Some(turn) = &reviewed {
            turn.played.evaluation.win_rate.clone()
        } else if resigns {
            vec![]
        } else {
            self.estimate(&action, threads)?
        };
        let (state, events) = apply_action(&self.state, &action).map_err(|e| format!("{e:?}"))?;
        let drawn = &state.racks[usize::from(me)];
        for tile in drawn.iter().filter(|t| !self.state.racks[usize::from(me)].contains(t)) {
            let view = view_for(&self.state, me, vec![])?;
            let (useful, expected) = draw_luck(&mut self.solver, &view, tile.kind())?;
            self.draws[usize::from(me)].0 += useful - expected;
            self.draws[usize::from(me)].1 += 1;
        }
        self.state = state;
        self.history.extend(events);
        if let Some(result) = &self.state.result {
            let winners = result.ranks.iter().filter(|r| **r == 1).count() as f64;
            self.curve.push(result.ranks.iter().map(|r| if *r == 1 { 1.0 / winners } else { 0.0 }).collect());
        } else {
            self.curve.push(before);
        }
        self.turns.extend(reviewed);
        self.next += 1;
        Ok(())
    }

    fn input(&self, me: PlayerIndex) -> Result<AnalysisInput, String> {
        Ok(AnalysisInput::Player { view: view_for(&self.state, me, self.history.clone())? })
    }

    /// Chances après l'action, vues par celui qui l'a jouée.
    fn estimate(&self, action: &Action, threads: usize) -> Result<Vec<f64>, String> {
        let input = self.input(self.state.current)?;
        let mut analysis = Analysis::only(&input, action, self.next as u64)?;
        analysis.run(self.depth.deals().0.div_ceil(CHUNK), threads);
        Ok(analysis.update().lines.remove(0).evaluation.win_rate)
    }

    fn review_turn(&self, action: &Action, me: PlayerIndex, threads: usize) -> Result<ReviewedTurn, String> {
        let input = self.input(me)?;
        let include = std::slice::from_ref(action);
        let mut analysis = Analysis::new(&input, 2, include, self.next as u64)?;
        let (first, most) = self.depth.deals();
        analysis.run(first.div_ceil(CHUNK), threads);
        // Un coup suspect est rejoué contre le meilleur sur des distributions neuves.
        let mut loss = 0.0;
        if analysis.requested_gap().0 > 0.0 {
            let mut rematch = analysis.rematch(!(self.next as u64));
            while rematch.deals() < most && !rematch.done() {
                rematch.run(2, threads);
                let (gap, error) = rematch.requested_gap();
                // Une erreur évidente n'a pas besoin de plus de preuves.
                if rematch.deals() >= 80 && gap > 2.0 * PROOF * error {
                    break;
                }
                // Inutile de continuer si l'écart est sans doute négligeable.
                if gap + 1.0 * error < INACCURACY {
                    break;
                }
            }
            let (gap, error) = rematch.requested_gap();
            if gap > PROOF * error {
                loss = gap.clamp(0.0, 1.0);
            }
        }
        let best = analysis.best_line();
        let played = analysis.requested_line();
        let grade = if best.evaluation.exact && !played.evaluation.exact {
            MoveGrade::MissedWin
        } else if loss > BLUNDER {
            MoveGrade::Blunder
        } else if loss > MISTAKE {
            MoveGrade::Mistake
        } else if loss > INACCURACY {
            MoveGrade::Inaccuracy
        } else if loss > 0.0 {
            MoveGrade::Good
        } else if is_hard(&played.mv)
            && analysis.lead().is_some_and(|(lead, error)| lead > MISTAKE && lead > PROOF * error)
        {
            MoveGrade::Brilliant
        } else {
            MoveGrade::Best
        };
        Ok(ReviewedTurn { action_index: self.next as u32, player: me, played, best, loss, grade })
    }

    pub fn finish(self) -> GameReview {
        let players = self.record.initial.seats.len();
        let accuracy = (0..players)
            .map(|p| {
                let losses: Vec<f64> =
                    self.turns.iter().filter(|t| usize::from(t.player) == p).map(|t| t.loss).collect();
                if losses.is_empty() {
                    return 100.0;
                }
                // Une perte de 8 points par tour en moyenne donne environ 50.
                let mean = losses.iter().sum::<f64>() / losses.len() as f64;
                100.0 * (-mean / 0.115).exp()
            })
            .collect();
        let luck = self.draws.iter().map(|(sum, n)| sum / f64::from((*n).max(1))).collect();
        GameReview { turns: self.turns, accuracy, win_rate_curve: self.curve, luck }
    }
}

/// Un coup difficile à voir : au moins trois étapes, dont deux depuis des combinaisons de la table.
fn is_hard(mv: &EngineMove) -> bool {
    let EngineMove::Play { steps, .. } = mv else { return false };
    steps.len() >= 3 && steps.iter().filter(|s| s.from != StepSource::Rack).count() >= 2
}
