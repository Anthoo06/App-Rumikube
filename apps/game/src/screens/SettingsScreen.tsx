import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { hrefOf } from '../router';
import { SETTING_NAMES, useSettings, valuesOf, type SettingName } from '../settings';
import { Choice } from '../ui/Choice';
import { Tile } from '../ui/Tile';
import { useText } from '../useText';

const PREVIEW = [
  kindOf(tileId('K', 1)), kindOf(tileId('K', 12)), kindOf(tileId('R', 6)), kindOf(tileId('R', 9)),
  kindOf(tileId('B', 8)), kindOf(tileId('O', 3)), kindOf(tileId('O', 13)), JOKER_KIND,
];

export function SettingsScreen() {
  const text = useText();
  const settings = useSettings();

  const choice = <Name extends SettingName>(name: Name) => (
      <Choice
        key={name}
        name={name}
        title={text(`settings.${name}`)}
        value={settings[name]}
        options={valuesOf(name).map((value) => ({ value, label: text(`settings.${name}.${value}` as TextKey) }))}
        onChange={(value) => settings.set(name, value)}
      />
  );

  return (
    <main className="page settings">
      <nav><a className="button quiet" href={hrefOf('home')}>{text('app.back')}</a></nav>
      <h1 tabIndex={-1}>{text('settings.title')}</h1>
      <section className="preview" aria-label={text('settings.preview')}>
        {PREVIEW.map((kind) => <Tile key={kind} kind={kind} />)}
      </section>
      {SETTING_NAMES.map(choice)}
    </main>
  );
}
