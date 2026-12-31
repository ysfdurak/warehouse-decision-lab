"""İçe aktarma: büyük dosya okunurken başka dosya seçilirse eski dosyanın satırları yeni dosyanın adıyla aktarılmaz.
Kullanım: python3 tests/ekran/gec_dosya_testi.py http://127.0.0.1:8097/"""
import sys
from playwright.sync_api import sync_playwright

GECIK = "const o = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = async function () { const b = await o.call(this); if (/^buyuk/.test(this.name || '')) await new Promise(r => setTimeout(r, 900)); return b; }"   # adı "buyuk" ile başlayan dosya 900 ms geç okunur
hata = []
def ok(k, ad, ek=''):
    print(('  ok   ' if k else '  HATA ') + ad, '' if k else ek)
    if not k: hata.append(ad)
d = lambda ad, m: {'name': ad, 'mimeType': 'text/csv', 'buffer': m.encode()}
ESKI, YENI = 'Kod;Miktar\nESKI1;1\nESKI2;2\n', 'Kod;Miktar\nYENI1;7\n'
with sync_playwright() as p:
    t = p.chromium.launch()
    def ac():
        s = t.new_page(locale='tr-TR'); s.on('pageerror', lambda e: ok(False, 'sayfa hatası yok', str(e))); s.add_init_script(GECIK); s.goto(sys.argv[1]); s.wait_for_timeout(1200)
        s.evaluate("() => { window.__c = null; WDL.importer.open({ title: 'x', fields: [{ key: 'k', label: 'Kod', required: true, aliases: [] }, { key: 'm', label: 'Miktar', required: true, aliases: [] }], onDone: (r, ad) => { window.__c = [ad, JSON.stringify(r)]; } }); }")
        return s
    def esle(s):
        for k, v in (('k', '0'), ('m', '1')): s.select_option(f'#dlgImport [data-map={k}]', v)
    s = ac(); s.set_input_files('#imFile', d('buyuk.csv', ESKI)); s.wait_for_timeout(100); s.set_input_files('#imFile', d('kucuk.csv', YENI)); s.wait_for_timeout(1500); esle(s); s.click('#imOk')
    c = s.evaluate('window.__c'); ok(c and c[0] == 'kucuk.csv' and 'YENI1' in c[1] and 'ESKI' not in c[1], 'son seçilen dosyanın satırları aktarılır', c)
    s = ac(); s.set_input_files('#imFile', d('kucuk.csv', ESKI)); s.wait_for_timeout(300); esle(s); s.set_input_files('#imFile', d('buyuk.csv', YENI)); s.wait_for_timeout(200)
    ok(s.is_disabled('#imOk'), 'yeni dosya okunurken eski satırlar aktarılamaz')
    s.wait_for_timeout(1300); esle(s); ok(s.is_enabled('#imOk') and 'YENI1' in s.inner_text('#imPrev'), 'okuma bitince yeni dosya hazır')
    s = ac(); s.set_input_files('#imFile', d('kucuk.csv', ESKI)); s.wait_for_timeout(300); esle(s); s.set_input_files('#imFile', d('bozuk.xlsx', 'xlsx değil')); s.wait_for_timeout(500)
    ok(s.is_disabled('#imOk') and s.inner_text('#imMsg').strip(), 'okunamayan dosyadan sonra eski satırlar aktarılamaz')
    t.close()
print('HATA: ' + '; '.join(hata) if hata else 'Geç dosya testi temiz.'); sys.exit(1 if hata else 0)
