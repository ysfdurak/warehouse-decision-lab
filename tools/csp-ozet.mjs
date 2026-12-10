#!/usr/bin/env node
// CSP satır içi betik özetleri (Aralık 2026 portföy taraması). Sitede derleme adımı yok: dosyalar olduğu gibi
// sunulur, bu yüzden özet HTML'deki CSP etiketine yazılır ve CI aynı özeti yeniden hesaplayıp karşılaştırır.
//   node tools/csp-ozet.mjs index.html          # denetle: satır içi betik değişip özet eskidiyse çıkış 1
//   node tools/csp-ozet.mjs --yaz index.html    # özetleri yeniden yaz
// Kural: script-src'de 'unsafe-inline' yok; satır içi olay işleyicisi (onclick=) yok; her satır içi betiğin özeti var.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const yaz = process.argv.includes('--yaz');
const dosyalar = process.argv.slice(2).filter((a) => a !== '--yaz');
let hata = 0;
for (const f of dosyalar) {
  let html = readFileSync(f, 'utf8');
  const ozetler = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  const tekil = [...new Set(ozetler)];
  const re = /(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src )([^;"]*)/;
  const m = html.match(re);
  if (!m) { console.error(`${f}: CSP etiketi ya da script-src yok`); hata++; continue; }
  const kaynaklar = m[2].split(/\s+/).filter((k) => k && k !== "'unsafe-inline'" && !k.startsWith("'sha256-"));
  const yeni = [...kaynaklar, ...tekil].join(' ');
  const isleyici = html.match(/<[^>]+\son[a-z]+="[^"]*"/g) || [];
  if (isleyici.length) { console.error(`${f}: satır içi olay işleyicisi CSP ile çalışmaz: ${isleyici[0].slice(0, 80)}`); hata++; }
  if (m[2] === yeni) { console.log(`${f}: CSP özetleri güncel (${tekil.length} satır içi betik)`); continue; }
  if (yaz) { html = html.replace(re, `$1${yeni}`); writeFileSync(f, html); console.log(`${f}: özetler yazıldı (${tekil.length})`); }
  else { console.error(`${f}: CSP özeti eski. Düzeltme: node tools/csp-ozet.mjs --yaz ${f}`); hata++; }
}
process.exit(hata ? 1 : 0);
