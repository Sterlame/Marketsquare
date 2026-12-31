// Bundles server.ts into Code.gs, the one file that gets pasted into Google Apps Script.
import { build } from 'esbuild';
const names = ['doGet', 'doPost', 'onOpen', 'setup', 'keepPrices', 'showInvite', 'newInvite', 'helpSignIn'];
const r = await build({ entryPoints: ['apps-script/server.ts'], bundle: true, write: false, format: 'iife', globalName: 'Market', target: 'es2019', charset: 'utf8', legalComments: 'none',
  banner: { js: '// Market Square, Google Sheet backend. Made by `npm run build:script` from apps-script/server.ts. Setup steps are in apps-script/README.md.' },
  footer: { js: names.map((n) => `function ${n}(e) { return Market.${n}(e); }`).join('\n') } });
export const code = r.outputFiles[0].text;
if (process.argv[1].endsWith('build.mjs')) { (await import('fs')).writeFileSync('apps-script/Code.gs', code); console.log(`Code.gs: ${(code.length / 1024).toFixed(0)} KB`); }
