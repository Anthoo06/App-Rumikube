import './Choice.css';

interface ChoiceProps<Value extends string> {
  title: string;
  name: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

/** Un choix parmi quelques valeurs, avec de vrais boutons radio pour le clavier et le lecteur d'écran. */
export function Choice<Value extends string>({ title, name, value, options, onChange }: ChoiceProps<Value>) {
  return (
    <fieldset className="choice">
      <legend>{title}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
