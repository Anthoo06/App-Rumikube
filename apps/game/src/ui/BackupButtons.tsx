import { useRef, useState, type ChangeEvent } from 'react';
import { useCurrentGame } from '../game/current';
import type { TextKey } from '../i18n';
import { friendsBackup, restoreFriends } from '../online/friends-store';
import { saveFile } from '../storage/file';
import { storage } from '../storage/storage';
import { useText } from '../useText';
import { Icon } from './Icon';

/** Emporter ses parties sur un autre appareil, et les y retrouver. */
export function BackupButtons() {
  const text = useText();
  const picker = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<TextKey | null>(null);

  const run = (work: () => Promise<TextKey | null>) => {
    setNotice(null);
    work().catch((error: unknown): TextKey => {
      console.error(error);
      return 'backup.failed';
    }).then(setNotice);
  };
  const onExport = () => run(async () => {
    const day = new Date().toLocaleDateString('sv'); // 2026-12-26
    return await saveFile(`rumikube-${day}.json`, JSON.stringify({ ...await storage.backup(), friends: friendsBackup() })) ? 'backup.exported' : null;
  });
  const onImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // le même fichier peut être choisi deux fois
    if (!file) return;
    run(async () => {
      const content = await file.text();
      if (!await storage.restore(content)) return 'backup.unreadable';
      await restoreFriends((JSON.parse(content) as { friends?: unknown }).friends);
      useCurrentGame.getState().close(); // elle est enregistrée, et la plus avancée a pu changer
      return 'backup.imported';
    });
  };

  return (
    <section className="backup" aria-label={text('backup.title')}>
      <h2>{text('backup.title')}</h2>
      <button type="button" className="button quiet" onClick={onExport}><Icon name="download" />{text('backup.export')}</button>
      <button type="button" className="button quiet" onClick={() => picker.current!.click()}><Icon name="upload" />{text('backup.import')}</button>
      <input ref={picker} type="file" accept=".json,application/json" hidden onChange={onImport} />
      <p role="status">{notice ? text(notice) : null}</p>
    </section>
  );
}
