import { JOKER_KIND, kindOf, tileId } from '@rumikube/bridge';
import type { TextKey } from '../i18n';
import { REWARDS, medalsOf } from '../progress/achievements';
import { useAchievements } from '../progress/useElo';
import { canRemind, remindEveryDay, stopReminder } from '../reminder';
import { SETTING_NAMES, useSettings, valuesOf, type SettingName } from '../settings';
import { BackupButtons } from '../ui/BackupButtons';
import { Choice } from '../ui/Choice';
import { Tile } from '../ui/Tile';
import { EngineStatus } from '../ui/EngineStatus';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/PageHeader';
import { useText } from '../useText';

const PREVIEW = [
  kindOf(tileId('K', 1)), kindOf(tileId('R', 6)), kindOf(tileId('B', 8)), kindOf(tileId('O', 13)), JOKER_KIND,
];

export function SettingsScreen() {
  const text = useText();
  const settings = useSettings();

  const found = useAchievements();
  const medals = found ? medalsOf(found.now) : 0;
  /** Les tuiles pas encore gagnées. Celles déjà choisies restent : les réglages sont communs à tous les joueurs. */
  const lockOf = (value: string) => {
    const reward = REWARDS.find(({ tiles }) => tiles === value);
    return reward && medals < reward.medals && settings.tiles !== value ? { locked: <><Icon name="medal" />{reward.medals}</> } : {};
  };

  /** Le réglage ne passe à « Oui » que si Android accepte les notifications. */
  const remind = async (isOn: boolean) => {
    try {
      if (isOn && !await remindEveryDay(text('reminder.body'))) return;
      if (!isOn) await stopReminder();
      settings.set('reminder', isOn ? 'on' : 'off');
    } catch (error) {
      console.warn(error);
    }
  };

  const choice = <Name extends SettingName>(name: Name) => (
      <Choice
        key={name}
        name={name}
        title={text(`settings.${name}`)}
        value={settings[name]}
        options={valuesOf(name).map((value) => ({ value, label: text(`settings.${name}.${value}` as TextKey), ...(name === 'tiles' && lockOf(value)) }))}
        onChange={(value) => name === 'reminder' ? void remind(value === 'on') : settings.set(name, value)}
      />
  );

  return (
    <main className="page settings">
      <PageHeader title={text('settings.title')} />
      <section className="preview" aria-label={text('settings.preview')}>
        {PREVIEW.map((kind) => <Tile key={kind} kind={kind} />)}
      </section>
      {SETTING_NAMES.filter((name) => name !== 'reminder' || canRemind()).map(choice)}
      <BackupButtons />
      <footer><EngineStatus /></footer>
    </main>
  );
}
