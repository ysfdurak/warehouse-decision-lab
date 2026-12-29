/*
 * WDL — Tek dosya dağıtım paketi üretir: dist/wdl.html
 * index.html içindeki <link rel="stylesheet"> ve <script src> etiketlerini dosya içeriğiyle değiştirir.
 * Bağımlılık yok. Çalıştırma: node tools/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

/** acilis.js içindeki __('…') iletilerinin İngilizce karşılıkları (katalog src/i18n/i18n-en.js); eksik ileti derlemeyi durdurur */
function acilisSozlugu(code) {
  const vm = require('vm'), ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/i18n/i18n-en.js'), 'utf8'), ctx);
  const EN = ctx.window.I18N_EN, out = {};
  for (const m of code.matchAll(/__\('((?:\\.|[^'\\])*)'/g)) {
    const k = vm.runInNewContext("'" + m[1] + "'");
    if (!Object.prototype.hasOwnProperty.call(EN, k)) throw new Error('acilis.js: katalogda yok: ' + k);
    out[k] = EN[k];
  }
  if (!Object.keys(out).length) throw new Error('acilis.js: __() iletisi bulunamadı');
  return out;
}

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
  '<style>\n' + fs.readFileSync(path.join(root, href), 'utf8') + '\n</style>');

html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  let code = fs.readFileSync(path.join(root, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  // 3B sayfası tek dosyaya gömülmez (≈16 MB); dist/3b klasöründen yüklenir
  if (src === 'src/ui/view3d.js') code = code.replace("var SRC = 'src/3b/index.html';", "var SRC = '3b/index.html';");
  // Erken karşılama kartı (src/ui/acilis.js) büyük sözlükten önce çalışır: kartın İngilizce iletileri ona gömülür
  if (src === 'src/ui/acilis.js') code = code.replace('var EN_ACILIS = null;', 'var EN_ACILIS = ' + JSON.stringify(acilisSozlugu(code)) + ';');
  // Ortak şablonun kullanım açıklaması pakete girmez: içinde ortak ölçümün adresi geçer, kurulum kiti bunu ölçüm kalıntısı sayıp durur
  if (src === 'src/geri-bildirim.js') code = code.replace(/^\/\*![\s\S]*?\*\/\s*/, '/*! Kaynak: ysfdurak.com/sablonlar/geri-bildirim */\n');
  return '<script>/* ' + src + ' */\n' + code + '\n</script>';
});

// CSP: tek dosyada bütün betikler satır içidir. 'unsafe-inline' yerine her betiğin SHA-256 özeti yazılır
// (yalnız bu betikler çalışır; sonradan sayfaya sızan betik çalışmaz). CI özeti tools/csp-ozet.mjs ile yeniden denetler.
const crypto = require('crypto');
const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => "'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
html = html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src )([^;"]*)/, (_, a, src) =>
  a + src.split(/\s+/).filter((k) => k && k !== "'unsafe-inline'" && !k.startsWith("'sha256-")).concat([...new Set(hashes)]).join(' '));

if (html.includes('olcum.ysfdurak.com')) throw new Error('Pakette ortak ölçüm adresi var: kurulum kiti bu dosyayı yayımlamaz (statik_paket.py)');

const out = path.join(root, 'dist', 'wdl.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('Oluşturuldu: dist/wdl.html (' + Math.round(html.length / 1024) + ' KB)');

// 3B görünüm dosyaları: dist/3b (wdl.html ile aynı klasörde durmalıdır)
const from = path.join(root, 'src', '3b'), to = path.join(root, 'dist', '3b');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
// 3B sayfası da çevrilir: çevirmen ve sözlük 3b klasörüne kopyalanır, yollar yerelleşir (teslim yine wdl.html + 3b/)
for (const f of ['i18n.js', 'i18n-en.js']) fs.copyFileSync(path.join(root, 'src', 'i18n', f), path.join(to, f));
const sahne = path.join(to, 'index.html');
fs.writeFileSync(sahne, fs.readFileSync(sahne, 'utf8').replace(/src="\.\.\/i18n\//g, 'src="'));
console.log('Kopyalandı: dist/3b');

// Web sunucusundan sunulursa (kurum içi IIS/nginx) eklenecek güvenlik başlıkları. Kurulum kiti bunu web.config ve
// nginx-ornek.conf'a çevirir. Çift tıklamayla açılışta kullanılmaz; o durumda sayfadaki CSP etiketi geçerlidir.
fs.writeFileSync(path.join(root, 'dist', '_headers'), [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: SAMEORIGIN',
  '  Referrer-Policy: no-referrer',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  '  Cross-Origin-Opener-Policy: same-origin',
  ''].join('\n'));
console.log('Yazıldı: dist/_headers');
