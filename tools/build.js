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

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
  '<style>\n' + fs.readFileSync(path.join(root, href), 'utf8') + '\n</style>');

html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  let code = fs.readFileSync(path.join(root, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  // 3B sayfası tek dosyaya gömülmez (≈16 MB); dist/3b klasöründen yüklenir
  if (src === 'src/ui/view3d.js') code = code.replace("var SRC = 'src/3b/index.html';", "var SRC = '3b/index.html';");
  return '<script>/* ' + src + ' */\n' + code + '\n</script>';
});

const out = path.join(root, 'dist', 'wdl.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('Oluşturuldu: dist/wdl.html (' + Math.round(html.length / 1024) + ' KB)');

// 3B görünüm dosyaları: dist/3b (wdl.html ile aynı klasörde durmalıdır)
const from = path.join(root, 'src', '3b'), to = path.join(root, 'dist', '3b');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
console.log('Kopyalandı: dist/3b');
