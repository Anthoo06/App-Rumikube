// Compile crates/wasm et copie le résultat dans packages/bridge/wasm/.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const run = (args) => execFileSync('cargo', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

run(['build', '--quiet', '--release', '-p', 'rumikube-wasm', '--target', 'wasm32-unknown-unknown']);
const { target_directory } = JSON.parse(run(['metadata', '--no-deps', '--format-version', '1']));
const out = join(root, 'packages/bridge/wasm');
mkdirSync(out, { recursive: true });
const file = join(out, 'rumikube.wasm');
copyFileSync(join(target_directory, 'wasm32-unknown-unknown/release/rumikube_wasm.wasm'), file);
console.log(`rumikube.wasm : ${Math.round(statSync(file).size / 1024)} Ko`);
