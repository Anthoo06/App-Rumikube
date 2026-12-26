//! D'un coup (« poser ces tuiles ») à une table et à des étapes lisibles, en touchant le moins possible à la table.

use crate::{Counts, EngineMove, Habits, MoveStep, Problem, Solver, StepSource, StepTarget};
use rumikube_core::{JOKER_KIND, Opening, SetKind, TableSet, TileId, TileKind, check_set};
use std::collections::HashSet;

/// Au-delà de deux combinaisons modifiées, on ne les essaie plus toutes.
const EXHAUSTIVE: usize = 2;

/// Construit le coup qui pose `played`. `None` si aucune table valide ne le permet.
///
/// `opening` vaut `NONE` hors ouverture. Pour une ouverture, la table n'est pas touchée.
pub fn plan_move(
    solver: &mut Solver,
    table: &[TableSet],
    played: &[TileId],
    opening: Opening,
) -> Option<EngineMove> {
    let (_, arranged) = choices(solver, table, played, opening).into_iter().min_by_key(|(cost, _)| *cost)?;
    let steps = steps(table, &arranged);
    Some(EngineMove::Play { tiles: played.to_vec(), table: arranged, steps })
}

/// Une table valide avec `played`, sans chercher à la changer le moins possible : un seul calcul.
pub(crate) fn quick_table(
    solver: &mut Solver,
    table: &[TableSet],
    played: &[TileId],
    opening: Opening,
) -> Option<Vec<TableSet>> {
    let released: Vec<usize> = if !opening.is_none() { vec![] } else { (0..table.len()).collect() };
    arrange(solver, table, &released, played, opening)
}

/// Tables possibles en modifiant le moins de combinaisons, avec leur nombre d'étapes.
fn choices(
    solver: &mut Solver,
    table: &[TableSet],
    played: &[TileId],
    opening: Opening,
) -> Vec<(usize, Vec<TableSet>)> {
    let mut found = vec![];
    let mut attempt = |released: &[usize]| {
        let arranged = arrange(solver, table, released, played, opening)?;
        found.push((steps(table, &arranged).len(), arranged));
        Some(())
    };
    if attempt(&[]).is_some() || !opening.is_none() {
        return found;
    }
    for size in 1..=EXHAUSTIVE.min(table.len()) {
        let mut any = false;
        for a in 0..table.len() {
            if size == 1 {
                any |= attempt(&[a]).is_some();
            } else {
                for b in a + 1..table.len() {
                    any |= attempt(&[a, b]).is_some();
                }
            }
        }
        if any {
            return found;
        }
    }
    // Tout libérer, puis remettre une à une les combinaisons dont on peut se passer.
    let mut released: Vec<usize> = (0..table.len()).collect();
    let feasible = |solver: &mut Solver, released: &[usize]| {
        solver.is_feasible(&Counts::of(released.iter().flat_map(|i| &table[*i].tiles).chain(played)))
    };
    if !feasible(solver, &released) {
        return vec![];
    }
    // Les plus longues suites sont les plus utiles à garder libres : on commence par les autres.
    let mut order = released.clone();
    order.sort_by_key(|i| (table[*i].tiles.len(), *i));
    for i in order {
        let fewer: Vec<usize> = released.iter().copied().filter(|r| *r != i).collect();
        if feasible(solver, &fewer) {
            released = fewer;
        }
    }
    let arranged = arrange(solver, table, &released, played, Opening::NONE).expect("vérifié ci-dessus");
    vec![(steps(table, &arranged).len(), arranged)]
}

fn arrange(
    solver: &mut Solver,
    table: &[TableSet],
    released: &[usize],
    played: &[TileId],
    opening: Opening,
) -> Option<Vec<TableSet>> {
    let old: Vec<&TableSet> = released.iter().map(|i| &table[*i]).collect();
    let habits = habits(&old);
    let solution = solver.solve(&Problem {
        required: Counts::of(old.iter().flat_map(|s| &s.tiles).chain(played)),
        optional: Counts::EMPTY,
        weights: &[0; 53],
        opening,
        habits: Some(&habits),
    })?;
    let mut sets = solution.sets;
    for set in &old {
        restore(&mut sets, set);
    }

    // Chaque nouvelle combinaison hérite de l'ancienne avec laquelle elle partage le plus de tuiles.
    let mut pairs = vec![];
    for (n, new) in sets.iter().enumerate() {
        for (o, set) in old.iter().enumerate() {
            let shared = shared(new, &set.tiles);
            if shared > 0 {
                pairs.push((std::cmp::Reverse(shared), o, n));
            }
        }
    }
    pairs.sort();
    let mut heir = vec![None; old.len()];
    let mut origin = vec![None; sets.len()];
    for (_, o, n) in pairs {
        if heir[o].is_none() && origin[n].is_none() {
            heir[o] = Some(n);
            origin[n] = Some(o);
        }
    }

    // Tuiles physiques : d'abord celles qui restent dans leur combinaison, puis les autres.
    let mut free: Vec<TileId> =
        old.iter().flat_map(|s| s.tiles.iter().copied()).chain(played.iter().copied()).collect();
    let mut filled: Vec<Vec<Option<TileId>>> = sets.iter().map(|s| vec![None; s.len()]).collect();
    for (n, set) in sets.iter().enumerate() {
        let Some(o) = origin[n] else { continue };
        for tile in &old[o].tiles {
            let place = (0..set.len()).find(|i| filled[n][*i].is_none() && set[*i] == tile.kind());
            if let (Some(place), Some(at)) = (place, free.iter().position(|t| t == tile)) {
                filled[n][place] = Some(free.swap_remove(at));
            }
        }
    }
    free.sort();
    for (n, set) in sets.iter().enumerate() {
        for (i, kind) in set.iter().enumerate() {
            if filled[n][i].is_none() {
                let at = free.iter().position(|t| t.kind() == *kind).expect("le solveur compte les tuiles");
                filled[n][i] = Some(free.remove(at));
            }
        }
    }
    let mut tiles: Vec<Vec<TileId>> = filled.into_iter().map(|s| s.into_iter().flatten().collect()).collect();
    // Dans un groupe, l'ordre est libre : les tuiles déjà là, puis celles de la table, puis la main d'un bloc.
    for (n, set) in tiles.iter_mut().enumerate() {
        let here = |t: &TileId| origin[n].and_then(|o| old[o].tiles.iter().position(|x| x == t));
        let mut order = set.clone();
        order.sort_by_key(|t| (here(t).unwrap_or(usize::MAX), played.contains(t)));
        if check_set(set).is_ok_and(|s| s.kind == SetKind::Group)
            && check_set(&order).is_ok_and(|s| s.kind == SetKind::Group)
        {
            *set = order;
        }
    }

    let mut result = vec![];
    for (i, set) in table.iter().enumerate() {
        match released.iter().position(|r| *r == i) {
            None => result.push(set.clone()),
            Some(o) => {
                if let Some(n) = heir[o] {
                    result.push(TableSet { id: set.id.clone(), tiles: std::mem::take(&mut tiles[n]) });
                }
            }
        }
    }
    let used: HashSet<&str> = table.iter().map(|s| s.id.as_str()).collect();
    let mut fresh = (0..).map(|n| format!("m{n}")).filter(|id| !used.contains(id.as_str()));
    for (n, tiles) in tiles.into_iter().enumerate() {
        if origin[n].is_none() {
            result.push(TableSet { id: fresh.next().expect("suite infinie"), tiles });
        }
    }
    Some(result)
}

fn habits(sets: &[&TableSet]) -> Habits {
    let mut habits = Habits { runs: [0; 52], groups: [0; 52], jokers: [0; 52], links: [0; 52] };
    for set in sets {
        let Ok(info) = check_set(&set.tiles) else { continue };
        for (i, kind) in info.represents.iter().enumerate() {
            let kind = usize::from(u8::from(*kind));
            match info.kind {
                SetKind::Group => habits.groups[kind] += 1,
                SetKind::Run => {
                    habits.runs[kind] += 1;
                    habits.links[kind] += u8::from(i > 0);
                }
            }
            habits.jokers[kind] += u8::from(set.tiles[i].is_joker());
        }
    }
    habits
}

/// Le solveur colle les suites qui se touchent. Si une ancienne suite s'y retrouve entière
/// et que les restes tiennent debout, on la remet telle quelle.
fn restore(sets: &mut Vec<Vec<TileKind>>, old: &TableSet) {
    let kinds: Vec<TileKind> = old.tiles.iter().map(|t| t.kind()).collect();
    if sets.contains(&kinds) {
        return;
    }
    for n in 0..sets.len() {
        let Some(start) = sets[n].windows(kinds.len()).position(|w| w == kinds) else { continue };
        let before = sets[n][..start].to_vec();
        let after = sets[n][start + kinds.len()..].to_vec();
        let stands = |part: &Vec<TileKind>| {
            let tiles: Vec<TileId> = part.iter().map(|k| k.tiles()[0]).collect();
            part.is_empty() || check_set(&tiles).is_ok()
        };
        if stands(&before) && stands(&after) {
            sets[n] = kinds;
            sets.extend([before, after].into_iter().filter(|p| !p.is_empty()));
            return;
        }
    }
}

fn shared(new: &[TileKind], old: &[TileId]) -> usize {
    let mut rest = new.to_vec();
    // Un joker commun rapproche moins qu'une vraie tuile : il compte pour 1, une tuile pour 2.
    old.iter()
        .filter_map(|t| rest.iter().position(|k| *k == t.kind()).map(|i| rest.swap_remove(i)))
        .map(|kind| if kind == JOKER_KIND { 1 } else { 2 })
        .sum()
}

/// Étapes pour passer d'une table à l'autre : d'abord les tuiles de la table, puis celles de la main.
pub(crate) fn steps(old: &[TableSet], new: &[TableSet]) -> Vec<MoveStep> {
    let mut now = old.to_vec();
    let mut steps = vec![];
    // Les tuiles qui ne bougent pas : la plus longue partie restée dans le même ordre.
    let mut done: HashSet<TileId> = HashSet::new();
    for set in new {
        if let Some(before) = old.iter().find(|s| s.id == set.id) {
            done.extend(longest_common(&before.tiles, &set.tiles));
        }
    }
    let on_table: HashSet<TileId> = old.iter().flat_map(|s| s.tiles.iter().copied()).collect();
    for from_table in [true, false] {
        for set in new {
            let mut i = 0;
            while i < set.tiles.len() {
                let tile = set.tiles[i];
                if done.contains(&tile) || on_table.contains(&tile) != from_table {
                    i += 1;
                    continue;
                }
                // Prendre d'un coup les tuiles voisines au départ comme à l'arrivée.
                let source = now.iter().find(|s| s.tiles.contains(&tile));
                let next_in_source = |a: TileId, b: TileId| match source {
                    Some(s) => s.tiles.windows(2).any(|w| w == [a, b]),
                    None => !on_table.contains(&b),
                };
                let mut end = i + 1;
                while end < set.tiles.len()
                    && !done.contains(&set.tiles[end])
                    && next_in_source(set.tiles[end - 1], set.tiles[end])
                {
                    end += 1;
                }
                let tiles = set.tiles[i..end].to_vec();
                let from = source.map_or(StepSource::Rack, |s| StepSource::Set { set_id: s.id.clone() });
                // Après la dernière tuile déjà en place qui la précède à la fin.
                let previous = set.tiles[..i].iter().rev().find(|t| done.contains(t));
                let index = now
                    .iter()
                    .find(|s| s.id == set.id)
                    .map(|s| s.tiles.iter().filter(|t| !tiles.contains(t)).collect::<Vec<_>>())
                    .and_then(|there| previous.map(|p| there.iter().position(|t| *t == p).unwrap() + 1))
                    .unwrap_or(0) as u8;
                let step = MoveStep { tiles, from, to: StepTarget { set_id: set.id.clone(), index } };
                now = apply_steps(&now, std::slice::from_ref(&step));
                done.extend(&step.tiles);
                steps.push(step);
                i = end;
            }
        }
    }
    steps
}

fn longest_common(a: &[TileId], b: &[TileId]) -> Vec<TileId> {
    let mut best = vec![vec![vec![]; b.len() + 1]; a.len() + 1];
    for i in 0..a.len() {
        for j in 0..b.len() {
            best[i + 1][j + 1] = if a[i] == b[j] {
                let mut longer: Vec<TileId> = best[i][j].clone();
                longer.push(a[i]);
                longer
            } else if best[i][j + 1].len() >= best[i + 1][j].len() {
                best[i][j + 1].clone()
            } else {
                best[i + 1][j].clone()
            };
        }
    }
    best.pop().and_then(|mut row| row.pop()).unwrap_or_default()
}

/// Joue des étapes comme l'interface doit le faire (voir `docs/CONTRATS.md`, section 3).
pub fn apply_steps(table: &[TableSet], steps: &[MoveStep]) -> Vec<TableSet> {
    let mut table = table.to_vec();
    for step in steps {
        for set in &mut table {
            set.tiles.retain(|t| !step.tiles.contains(t));
        }
        match table.iter_mut().find(|s| s.id == step.to.set_id) {
            Some(set) => {
                let at = usize::from(step.to.index);
                set.tiles.splice(at..at, step.tiles.iter().copied());
            }
            None => table.push(TableSet { id: step.to.set_id.clone(), tiles: step.tiles.clone() }),
        }
        table.retain(|s| !s.tiles.is_empty());
    }
    table
}
