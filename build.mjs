// 피클 케어 — 피클이 만든 대시보드 HTML에서 데이터만 뽑아 비밀번호로 암호화해 data.json에 저장.
// 사용법:  node build.mjs [피클 대시보드 HTML 경로]   (기본: src/pickle-dashboard.html)
// 비밀번호와 salt는 .secret.json(저장소에 올리지 않음)에 있음. 없으면 새로 만든다.
// 비밀번호를 바꾸려면 .secret.json의 pass를 고치고 salt를 지운 뒤 다시 빌드.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { webcrypto as crypto } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const src = process.argv[2] || join(here, 'src', 'pickle-dashboard.html');
const secretPath = join(here, '.secret.json');
const ITER = 310000;

const b64 = u8 => Buffer.from(u8).toString('base64');

function newPass() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(r, x => abc[x % abc.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}

let secret = existsSync(secretPath) ? JSON.parse(readFileSync(secretPath, 'utf8')) : {};
let changed = false;
if (!secret.pass) { secret.pass = newPass(); changed = true; }
if (!secret.salt) { secret.salt = b64(crypto.getRandomValues(new Uint8Array(16))); changed = true; }
if (changed) writeFileSync(secretPath, JSON.stringify(secret, null, 2) + '\n');

// ── 피클 HTML에서 데이터 뽑기 ──
const html = readFileSync(src, 'utf8');
const s = html.indexOf('var BASE');
const e = html.indexOf('var state');
if (s < 0 || e < 0) throw new Error('피클 대시보드 형식을 찾지 못했어요 (var BASE ~ var state).');
const ctx = {};
vm.runInNewContext(html.slice(s, e), ctx, { timeout: 2000 });
if (!Array.isArray(ctx.ITEMS)) throw new Error('ITEMS 배열이 없어요.');

const pick = re => { const m = html.match(re); return m ? m[1].trim() : ''; };
const subtitle = pick(/<p class="subtitle">([^<]*)<\/p>/);
const data = {
  base: pick(/new Date\("(\d{4}-\d{2}-\d{2})/),
  stamp: pick(/<span class="dotlive"><\/span>([^<]*)<\/span>/),
  name: (subtitle.match(/^(\S+\s*님)/) || [, ''])[1],
  tripSub: pick(/class="kpi k-trip"[\s\S]*?<div class="k-sub">([^<]*)<\/div>/),
  cats: (ctx.CATS || []).map(c => ({ id: c.id, label: c.label })),
  items: JSON.parse(JSON.stringify(ctx.ITEMS))
};

// ── 암호화 (PBKDF2-SHA256 → AES-GCM 256) ──
const salt = Buffer.from(secret.salt, 'base64');
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret.pass), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data)));

writeFileSync(join(here, 'data.json'), JSON.stringify({
  v: 1, iter: ITER, salt: secret.salt, iv: b64(iv), ct: b64(new Uint8Array(ct))
}) + '\n');

console.log(`data.json 완료 · 항목 ${data.items.length}개 · ${data.stamp}`);
if (changed) console.log('새 비밀번호를 .secret.json에 저장했어요.');
