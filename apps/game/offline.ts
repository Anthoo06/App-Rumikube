// Fabrique `sw.js`, qui garde toute l'application sur l'appareil pour jouer hors ligne.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Le programme gardé par le navigateur. `files` et `version` changent à chaque fabrication. */
const source = (version: string, files: string[]) => `const CACHE = 'rumikube-${version}';
const FILES = ${JSON.stringify(files)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

// Une nouvelle version attend la fermeture de l'ancienne : rien ne change au milieu d'une partie.
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith('rumikube-') && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(request.mode === 'navigate' ? './' : request, { ignoreVary: true }))
    .then((kept) => kept ?? fetch(request)));
});
`;

export function offline(): Plugin {
  let publicDir = '';
  return {
    name: 'rumikube-offline',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const hash = createHash('sha256');
        const files = ['./'];
        const keep = (name: string, content: string | Uint8Array) => {
          hash.update(name).update(content);
          if (name !== 'index.html') files.push(name);
        };
        for (const file of Object.values(bundle)) {
          // Tous les navigateurs visés lisent le woff2.
          if (/\.(woff|map)$/.test(file.fileName)) continue;
          keep(file.fileName, file.type === 'chunk' ? file.code : file.source);
        }
        for (const name of readdirSync(publicDir)) keep(name, readFileSync(join(publicDir, name)));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: source(hash.digest('hex').slice(0, 12), files) });
      },
    },
  };
}
