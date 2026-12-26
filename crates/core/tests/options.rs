//! Règles réglables : suite exigée pour ouvrir, et poser après avoir pioché.
use rumikube_core::*;

const DRAW_THEN_PLAY: GameConfig = GameConfig { play_after_draw: true, ..GameConfig::CLASSIC };

fn position(text: &str, config: GameConfig) -> GameState {
    let position = parse_position(text).unwrap();
    let seats = position.racks.iter().map(|_| Seat::Human { name: "x".into() }).collect();
    game_from_position(&position, seats, config, "options").unwrap()
}

/// Pose les combinaisons `sets` en plus de la table.
fn play(state: &GameState, sets: &str) -> Result<GameState, RuleError> {
    let rack = &state.racks[usize::from(state.current)];
    let mut used = vec![];
    let mut table = state.table.clone();
    for (i, set) in sets.split(',').enumerate() {
        let wanted = parse_position(&format!("v1/{set}/-;-/0/0/00")).unwrap();
        let tiles = wanted.table[0].tiles.iter().map(|w| {
            let tile = *rack.iter().find(|t| t.kind() == w.kind() && !used.contains(*t)).expect("en main");
            used.push(tile);
            tile
        });
        table.push(TableSet { id: format!("n{i}"), tiles: tiles.collect() });
    }
    apply_action(state, &Action::Play { table }).map(|(next, _)| next)
}

#[test]
fn an_opening_can_require_a_run() {
    let hand = "v1/K1.K2.K3/R10.R11.R12.K10.B10.O10.K7.K8.J;?14/80/0/01";
    let with = |opening_run, points| {
        position(hand, GameConfig { opening_run, opening_points: points, ..GameConfig::CLASSIC })
    };
    let needs = |pure| Some(RuleError::OpeningNeedsRun { pure });
    let (pure, any, none) = (OpeningRun::Pure, OpeningRun::Any, OpeningRun::None);

    assert!(play(&with(pure, 30), "R10.R11.R12").is_ok());
    assert_eq!(play(&with(pure, 30), "K10.B10.O10").err(), needs(true));
    assert_eq!(play(&with(any, 30), "K10.B10.O10").err(), needs(false));
    assert!(play(&with(none, 30), "K10.B10.O10").is_ok());
    // Une suite avec joker suffit seulement si la règle l'accepte.
    assert_eq!(play(&with(pure, 30), "K7.K8.J,K10.B10.O10").err(), needs(true));
    assert!(play(&with(any, 30), "K7.K8.J,K10.B10.O10").is_ok());
    // Les points se comptent sur tout ce qui est posé, et manquent avant la suite.
    let low = Some(RuleError::OpeningTooLow { points: 24, required: 30 });
    assert_eq!(play(&with(pure, 30), "K7.K8.J").err(), low);
    // Sans minimum de points, la tierce reste exigée.
    let free = with(pure, 0);
    assert_eq!(free.opened, [false, true]);
    assert_eq!(play(&free, "K7.K8.J").err(), needs(true));
    assert_eq!(with(none, 0).opened, [true, true]);
}

#[test]
fn a_player_can_play_after_drawing() {
    let start = position("v1/K1.K2.K3/R10.R11.R12.K7;?14/85/0/01", DRAW_THEN_PLAY);
    let (drawn, events) = apply_action(&start, &Action::Draw).unwrap();
    assert_eq!(events, [PublicEvent::Drew { player: 0, count: 1 }]);
    assert_eq!((drawn.current, drawn.turn, drawn.has_drawn, drawn.racks[0].len()), (0, 0, true, 5));
    assert!(view_for(&drawn, 0, vec![]).unwrap().has_drawn);
    assert_eq!(apply_action(&drawn, &Action::Draw).err(), Some(RuleError::AlreadyDrawn));

    let played = play(&drawn, "R10.R11.R12").unwrap();
    assert_eq!((played.current, played.turn, played.has_drawn), (1, 1, false));
    for end in [Action::Pass, Action::Timeout] {
        let (ended, events) = apply_action(&drawn, &end).unwrap();
        assert_eq!(events, [PublicEvent::Passed { player: 0 }]);
        assert_eq!((ended.current, ended.has_drawn, ended.consecutive_passes), (1, false, 0));
        assert_eq!(ended.racks[0].len(), 5);
    }
    // Sans avoir pioché, on ne passe pas, et le temps écoulé pioche et finit le tour.
    assert_eq!(apply_action(&start, &Action::Pass).err(), Some(RuleError::PassNotAllowed));
    let (late, _) = apply_action(&start, &Action::Timeout).unwrap();
    assert_eq!((late.current, late.has_drawn, late.racks[0].len()), (1, false, 5));
}

#[test]
fn the_last_tile_then_everyone_blocked() {
    let start = position("v1/K1.K2.K3/R10.B12;?100/1/0/11", DRAW_THEN_PLAY);
    let step = |state: &GameState, action| apply_action(state, &action).unwrap().0;
    let drawn = step(&start, Action::Draw);
    let first = step(&drawn, Action::Pass);
    assert_eq!((first.consecutive_passes, first.result.is_none()), (1, true));
    assert_eq!(step(&first, Action::Pass).result.unwrap().reason, EndReason::Blocked);
}
