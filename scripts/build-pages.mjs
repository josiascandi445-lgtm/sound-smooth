// Gera public/{precos,termos,privacidade,reembolso,contacto}.html a partir de content/*.ts (antes do vite build).
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let esbuild;
try { esbuild = require('esbuild'); } catch { esbuild = require(process.env.ESBUILD_PATH); }

const tmp = '.pages-build';
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const outfile = join(tmp, 'render.mjs');
await esbuild.build({ entryPoints: ['content/render.ts'], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
const { renderAll, hasPlaceholders } = await import(pathToFileURL(join(process.cwd(), outfile)).href);
const outDir = process.env.PAGES_OUT ?? 'public';
mkdirSync(outDir, { recursive: true });
for (const { file, html } of renderAll()) writeFileSync(join(outDir, file), html);
rmSync(tmp, { recursive: true, force: true });
console.log(`páginas públicas geradas em ${outDir}/ (${hasPlaceholders() ? 'RASCUNHO: há campos [PREENCHER]' : 'sem placeholders'})`);
