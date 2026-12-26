// Écrire la sauvegarde dans un fichier : téléchargement dans un navigateur, fenêtre « Enregistrer sous » dans l'application.
import { isTauri } from '@tauri-apps/api/core';

/** `false` si le joueur a renoncé. */
export async function saveFile(name: string, content: string): Promise<boolean> {
  if (isTauri()) {
    const [{ save }, { writeTextFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    const path = await save({ defaultPath: name, filters: [{ name: 'Rumikube', extensions: ['json'] }] });
    if (path === null) return false;
    await writeTextFile(path, content);
    return true;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
