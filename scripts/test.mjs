// Executor de testes sem dependências extra: empacota cada tests/*.test.ts com esbuild e corre com node:test.
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let esbuild;
try {
  esbuild = require('esbuild');
} catch {
  if (process.env.ESBUILD_PATH) esbuild = require(process.env.ESBUILD_PATH);
  else throw new Error('esbuild não encontrado. Corra "npm install" (o Vite já o instala).');
}

const out = '.test-build';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = readdirSync('tests').filter((f) => f.endsWith('.test.ts'));
const built = [];
for (const f of files) {
  const outfile = join(out, f.replace(/\.ts$/, '.mjs'));
  await esbuild.build({ entryPoints: [join('tests', f)], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  built.push(outfile);
}
const r = spawnSync(process.execPath, ['--test', ...built], { stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
process.exit(r.status ?? 1);
