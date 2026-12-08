// Renders icons/icon.svg -> icons/icon.png (128x128).
// Requires @resvg/resvg-js, which is not a project dependency. Install it outside the repo, e.g.:
//   mkdir -p /tmp/iconbuild && cd /tmp/iconbuild && npm i @resvg/resvg-js
//   NODE_PATH=/tmp/iconbuild/node_modules node scripts/build-icons.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const searchPaths = [process.cwd(), ...(process.env.NODE_PATH || '').split(':').filter(Boolean)];
const { Resvg } = require(require.resolve('@resvg/resvg-js', { paths: searchPaths }));

const iconsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const svg = readFileSync(join(iconsDir, 'icon.svg'), 'utf8');
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 128 } }).render().asPng();
writeFileSync(join(iconsDir, 'icon.png'), png);
console.log('wrote icons/icon.png');
