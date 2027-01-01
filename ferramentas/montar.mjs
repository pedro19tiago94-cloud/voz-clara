// Junta src/ em www/, a pasta usada pelo site e pelos apps.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

rmSync('www', { recursive: true, force: true }); mkdirSync('www');
await build({ entryPoints: { app: 'src/js/app.js', familiar: 'src/js/familiar.js' }, bundle: true, splitting: true, format: 'esm',
  outdir: 'www', minify: true, target: ['safari16.4', 'chrome100'], legalComments: 'none' });
for (const f of ['index.html', 'familiar.html', 'principal.css', 'familiar.css', 'manifest.webmanifest', 'icones']) cpSync(`src/${f}`, `www/${f}`, { recursive: true });
const arquivos = readdirSync('www', { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.includes('.')).sort();
const hash = createHash('sha256'); arquivos.forEach(f => hash.update(f).update(readFileSync(`www/${f}`)));
writeFileSync('www/sw.js', readFileSync('src/sw.js', 'utf8').replace('__VERSAO__', hash.digest('hex').slice(0, 10)).replace('__ARQUIVOS__', JSON.stringify(['./', ...arquivos])));
console.log('www/ pronta:', arquivos.length, 'arquivos');
