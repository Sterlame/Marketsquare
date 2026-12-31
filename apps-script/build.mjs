// Bundles server.ts into Code.gs, the one file that gets pasted into Google Apps Script.
import { build } from 'esbuild';
const names = ['doGet', 'doPost', 'onOpen', 'setup', 'keepPrices', 'showInvite', 'newInvite', 'helpSignIn'];
const r = await build({ entryPoints: ['apps-script/server.ts'], bundle: true, write: false, format: 'iife', globalName: 'Market', target: 'es2019', charset: 'utf8', legalComments: 'none',
  banner: { js: '/** @OnlyCurrentDoc */\n// Market Square, Google Sheet backend. Made by `npm run build:script` from apps-script/server.ts. Setup steps are in apps-script/README.md.' },
  footer: { js: names.map((n) => `function ${n}(e) { return Market.${n}(e); }`).join('\n') } });
export const code = r.outputFiles[0].text;
/** A short stand-in that fetches Code.gs from one exact commit and runs it only if its fingerprint matches. */
export const loader = (commit, sum) => `/** @OnlyCurrentDoc */
// Market Square. Runs apps-script/Code.gs from one exact commit of the repo, and only if its fingerprint matches.
var COMMIT = '${commit}';
var SUM = '${sum}';
function load_() {
  var c = CacheService.getScriptCache(), s = c.get(SUM);
  if (!s) s = UrlFetchApp.fetch('https://raw.githubusercontent.com/Sterlame/Marketsquare/' + COMMIT + '/apps-script/Code.gs').getContentText('UTF-8');
  var h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  if (h !== SUM) throw new Error('The script does not match its fingerprint.');
  c.put(SUM, s, 21600);
  return new Function(s + '; return Market;')();
}
${names.filter((n) => n !== 'onOpen').map((n) => `function ${n}(e) { return load_().${n}(e); }`).join('\n')}
function onOpen() { SpreadsheetApp.getUi().createMenu('Market Square').addItem('Set up', 'setup').addItem('Show invite code', 'showInvite').addItem('New invite code', 'newInvite').addItem('Help someone who forgot their password', 'helpSignIn').addToUi(); }
function permissions_() { SpreadsheetApp.getActive(); ScriptApp.getProjectTriggers(); }
`;
if (process.argv[2] === 'loader') { const { execSync } = await import('child_process'), { createHash } = await import('crypto'); const c = execSync('git rev-parse HEAD').toString().trim(); console.log(loader(c, createHash('sha256').update(execSync(`git show ${c}:apps-script/Code.gs`)).digest('hex'))); }
else if (process.argv[1].endsWith('build.mjs')) { (await import('fs')).writeFileSync('apps-script/Code.gs', code); console.log(`Code.gs: ${(code.length / 1024).toFixed(0)} KB`); }
