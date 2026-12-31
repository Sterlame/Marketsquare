// A small stand-in for Google Apps Script, strict about the things real Sheets is strict about.
import { createHash, createHmac, randomUUID } from 'crypto';
import vm from 'vm';
const signed = (b: Buffer) => [...b].map((x) => (x > 127 ? x - 256 : x));
/** What a cell does to a value on the way in. */
const cell = (v: any) => {
  if (typeof v !== 'string') return v;
  if (v.length > 50000) throw new Error('Your input contains more than the maximum of 50000 characters in a single cell.');
  if (/^[=+]/.test(v)) return '#ERROR!'; if (v !== '' && !isNaN(Number(v))) return Number(v); if (/^(true|false)$/i.test(v)) return /true/i.test(v); if (/^\d{1,4}[-/]\d{1,2}([-/]\d{1,4})?$/.test(v)) return new Date(0);
  return v.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
};
class Sheet {
  /** What this run has already read. Google keeps it until a flush, so other runs' saves stay out of sight. */
  seen: any[][] | null = null;
  g: any[][] = []; rows = 1000; cols = 26; reads = 0; writes = 0;
  constructor(public name: string) {}
  getLastRow() { for (let i = this.g.length; i > 0; i--) if (this.g[i - 1]?.some((v) => v !== '' && v != null)) return i; return 0; }
  getLastColumn() { return Math.max(0, ...this.g.map((r) => { let n = r?.length || 0; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; })); }
  getMaxRows() { return this.rows; } getMaxColumns() { return this.cols; }
  insertColumnsAfter(_: number, n: number) { this.cols += n; } insertRowsAfter(_: number, n: number) { this.rows += n; }
  getRange(r: number, c: number, h: number, w: number) {
    if (r < 1 || c < 1 || h < 1 || w < 1 || r + h - 1 > this.rows || c + w - 1 > this.cols) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    return {
      getValues: () => { this.reads++; this.seen = this.seen || structuredClone(this.g); return Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => this.seen![r - 1 + i]?.[c - 1 + j] ?? '')); },
      setValues: (v: any[][]) => { if (v.length !== h || v.some((x) => x.length !== w)) throw new Error('The number of columns in the data does not match the number of columns in the range.'); this.writes++; v.forEach((x, i) => { const row = (this.g[r - 1 + i] = this.g[r - 1 + i] || []); x.forEach((y, j) => { row[c - 1 + j] = cell(y); }); if (this.seen) this.seen[r - 1 + i] = [...row]; }); },
      clearContent: () => { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) for (const t of [this.g, this.seen]) if (t?.[r - 1 + i]) t[r - 1 + i][c - 1 + j] = ''; },
    };
  }
}
export function fakeGoogle(code: string, web: (url: string, o: any) => { code: number; body?: unknown; headers?: object } = () => ({ code: 404 })) {
  const sheets = new Map<string, Sheet>(), p = new Map<string, string>(), cache = new Map<string, string>(), said: string[] = [], triggers: string[] = [], fetched: string[] = []; let answer = '', held = false; const errors: any[] = [];
  const book = { getId: () => 'sheet-id', getSheetByName: (n: string) => sheets.get(n) || null, insertSheet: (n: string) => { const s = new Sheet(n); sheets.set(n, s); return s; } };
  const ui = { Button: { OK: 'ok' }, alert: (t: string) => said.push(t), prompt: () => ({ getSelectedButton: () => 'ok', getResponseText: () => answer }) };
  const forget = () => sheets.forEach((s) => { s.seen = null; });
  const ctx: any = { console: { log() {}, error: (...a: any[]) => errors.push(a) },
    SpreadsheetApp: { getActive: () => book, openById: () => book, flush: forget, getUi: () => ui },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => p.get(k) ?? null, setProperty: (k: string, v: string) => { if (typeof v !== 'string' || v.length > 9000) throw new Error('bad property'); p.set(k, v); }, deleteProperty: (k: string) => p.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (held) throw new Error('lock taken twice in one run'); return (held = true); }, releaseLock: () => { held = false; } }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => cache.set(k, v) }) },
    Utilities: { Charset: { UTF_8: 1 }, DigestAlgorithm: { SHA_256: 1 }, sleep() {}, getUuid: () => randomUUID(), computeDigest: (_: any, s: string) => signed(createHash('sha256').update(s).digest()), computeHmacSha256Signature: (v: string, k: string) => signed(createHmac('sha256', k).update(v).digest()) },
    UrlFetchApp: { fetch: (u: string, o: any) => { fetched.push(u); const r = web(u, o); return { getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? '')), getHeaders: () => r.headers || {} }; } },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
    ScriptApp: { getProjectTriggers: () => triggers.map((t) => ({ getHandlerFunction: () => t })), newTrigger: (t: string) => ({ timeBased: () => ({ everyHours: () => ({ create: () => triggers.push(t) }) }) }) } };
  vm.createContext(ctx); vm.runInContext(code, ctx);
  return { sheets, props: p, cache, said, triggers, fetched, errors, call: (f: string) => { forget(); return ctx[f](); }, prompt: (t: string) => { answer = t; }, post: async (body: string): Promise<string> => { forget(); return ctx.doPost({ postData: { contents: body } }); } };
}
