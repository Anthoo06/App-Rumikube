import type { TextKey } from '../i18n';
import type { GameSetup } from '../game/match';
import { RULE_VALUES } from '../game/setup';
import { useText } from '../useText';
import { Choice } from './Choice';

type RuleName = keyof typeof RULE_VALUES;
interface RuleProps { setup: GameSetup; onChange: (setup: GameSetup) => void }

export function RuleChoice<Name extends RuleName>({ setup, onChange, name, title, label }: RuleProps & { name: Name; title: TextKey; label: (value: GameSetup[Name]) => string }) {
  const text = useText();
  const values = RULE_VALUES[name] as readonly unknown[] as readonly GameSetup[Name][];
  return (
    <Choice
      name={name}
      title={text(title)}
      value={String(setup[name])}
      options={values.map((value) => ({ value: String(value), label: label(value) }))}
      onChange={(chosen) => onChange({ ...setup, [name]: values.find((value) => String(value) === chosen) })}
    />
  );
}

/** Les règles que tous les joueurs partagent. */
export function RuleChoices(props: RuleProps) {
  const text = useText();
  return (
    <>
      <RuleChoice {...props} name="format" title="new.format" label={(value) => text(`new.format.${value}`)} />
      <RuleChoice {...props} name="openingPoints" title="new.opening" label={String} />
      <RuleChoice {...props} name="openingRun" title="new.run" label={(value) => text(`new.run.${value ?? 'none'}`)} />
      <RuleChoice {...props} name="playAfterDraw" title="new.afterDraw" label={(value) => text(`new.afterDraw.${value ?? false}`)} />
      <RuleChoice {...props} name="turnSeconds" title="new.time" label={(seconds) => (seconds === null ? text('new.time.none') : text('new.time.seconds', { seconds }))} />
      {props.setup.turnSeconds === null ? null : <RuleChoice {...props} name="timeoutDraw" title="new.penalty" label={String} />}
    </>
  );
}
