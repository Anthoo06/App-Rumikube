# App-Rumikube

Rumikube pour PC, Android et web : bots de niveau 0 à 20, entraînement, Elo et analyse de positions. En construction.

- [Plan](docs/PLAN.md), [contrats techniques](docs/CONTRATS.md), [répartition des tâches](docs/REPARTITION.md)

## Développer

Il faut Node 22 ou plus et Rust stable avec la cible WebAssembly : `rustup target add wasm32-unknown-unknown`.

```sh
npm install
npm run build:wasm   # à relancer après chaque changement dans crates/
npm test             # interface et pont (recompile le WebAssembly)
npm run typecheck
cargo test           # règles et moteur
cargo test -p tauri-plugin-rumikube   # module natif, demande les bibliothèques système de Tauri
```

Dans l'application :

```ts
import { createEngine, engineInfo, initCore } from '@rumikube/bridge';

const core = await initCore();        // une fois au démarrage, puis appels synchrones
const engine = await createEngine();  // factice pour l'instant
```

Pour les tests sous Node : `initCore(await readWasm())`, avec `readWasm` venant de `@rumikube/bridge/node`.
