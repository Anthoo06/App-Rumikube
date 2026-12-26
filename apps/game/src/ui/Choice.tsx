import type { ReactNode } from 'react';
import { Icon } from './Icon';
import './Choice.css';

interface ChoiceProps<Value extends string> {
  title: string;
  /** Quand les choix parlent d'eux-mêmes. */
  isTitleHidden?: boolean;
  name: string;
  value: Value;
  /** `locked` : pas encore gagné, avec ce qu'il manque. */
  options: readonly { value: Value; label: string; locked?: ReactNode }[];
  onChange: (value: Value) => void;
}

/** Un choix parmi quelques valeurs, avec de vrais boutons radio pour le clavier et le lecteur d'écran. */
export function Choice<Value extends string>({ title, isTitleHidden = false, name, value, options, onChange }: ChoiceProps<Value>) {
  return (
    <fieldset className="choice">
      <legend className={isTitleHidden ? 'sr-only' : undefined}>{title}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} checked={option.value === value} disabled={option.locked !== undefined} onChange={() => onChange(option.value)} />
          <span>{option.locked === undefined ? option.label : <><Icon name="lock" />{option.label} {option.locked}</>}</span>
        </label>
      ))}
    </fieldset>
  );
}
