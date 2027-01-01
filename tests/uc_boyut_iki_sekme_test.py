"""Tek başına açılan 3B sayfası iki sekmede (1 Ocak 2027): eski listeyi tutan sekmenin kaydı ötekinin eklediği paketleri siliyordu.
Önce derle: node tools/build.js. Çalıştırma: python3 tests/uc_boyut_iki_sekme_test.py [klasör] (varsayılan dist). Playwright Chromium ister."""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

KOK = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).resolve().parent.parent / 'dist')
DEPO = 'wdl3b-yerlesim-v9'
# Denemenin eklediği paketler z=20..23'te ve kimliksizdir; tip:x olarak yazılır
EK = "WDL3B.yerlesim().filter(k => !k.id && k.z >= 20.02 && k.z <= 20.08).map(k => k.tip + ':' + k.x).sort().join(' ')"


class Sessiz(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Sessiz, directory=KOK))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    adres = f'http://127.0.0.1:{srv.server_address[1]}/3b/index.html'
    hata, sorun = [], []

    def bekle(ad, sekme, js, beklenen):   # yazılım çizicide kare saniyeler sürebilir: olay gelene kadar beklenir (en çok 40 sn)
        for _ in range(80):
            bulunan = sekme.evaluate(js)
            if bulunan == beklenen: break
            sekme.wait_for_timeout(500)
        print(('  tamam  ' if bulunan == beklenen else '  HATA   ') + ad + ('' if bulunan == beklenen else f': {bulunan!r}, beklenen {beklenen!r}'), flush=True)
        if bulunan != beklenen: sorun.append(ad)

    with sync_playwright() as p:
        t = p.chromium.launch(args=['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])

        def sekme(ctx, once=None):
            s = ctx.new_page(); s.set_default_timeout(120000); s.on('pageerror', lambda e: hata.append(str(e)))
            if once: s.add_init_script(once)
            s.goto(adres, wait_until='commit'); hazir(s); return s

        def hazir(s):
            for _ in range(240):
                s.wait_for_timeout(500)
                if s.evaluate('!!window.WDL3B'): return
            raise SystemExit('3B sayfası açılmadı')

        def yeni(): return t.new_context(service_workers='block', viewport={'width': 320, 'height': 240})
        ekle = lambda s, tip, x: s.evaluate(f"void WDL3B.ekle({{tip: '{tip}', x: {x}, z: 20.05}})")
        ctx = yeni(); a = sekme(ctx); b = sekme(ctx)
        n0 = a.evaluate('WDL3B.yerlesim().length')
        for i, tip in enumerate(('fens', 'masa', 'konteyner')): ekle(a, tip, i)
        bekle('A’nın eklediği üç paket B’de görünür', b, EK, 'fens:0 konteyner:2 masa:1')
        ekle(b, 'fens', 9)
        bekle('B’nin kaydı A’nın paketlerini silmez', a, EK, 'fens:0 fens:9 konteyner:2 masa:1')
        a.reload(wait_until='commit'); hazir(a); bekle('A yenilenince dördü de durur', a, EK, 'fens:0 fens:9 konteyner:2 masa:1')
        # Gerçek düğmelerle: A'da eklenip silinen paketi B geri getirmez
        a.evaluate("() => { document.querySelector('#duzenle').click(); [...document.querySelectorAll('#paketler button')].find(d => /Operasyon masası/.test(d.textContent)).click(); }")
        bekle('düğmeyle eklenen B’ye geçer', b, 'WDL3B.yerlesim().length', n0 + 5)
        a.evaluate("document.querySelector('#secim button.tehlike').click()")
        bekle('silinen B’de de gider', b, 'WDL3B.yerlesim().length', n0 + 4)
        ekle(b, 'masa', 5); bekle('silinen paket B’nin sonraki kaydıyla geri gelmez', a, 'WDL3B.yerlesim().length', n0 + 5)
        # Kayıt bu sekme görmeden değiştiyse (dondurulmuş sekme): kaydetmeden önce birleştirilir
        b.evaluate("(d) => { const k = JSON.parse(localStorage[d]); k.push({ tip: 'konteyner', x: 7, z: 20.05, ry: 0, o: {} }); localStorage[d] = JSON.stringify(k); WDL3B.ekle({ tip: 'fens', x: 8, z: 20.05 }); }", DEPO)
        bekle('görülmeden değişen kayıt da korunur', a, 'WDL3B.yerlesim().length', n0 + 7)
        # Örnek yerleşime dönüş ötekinde de geçerli; sonraki kayıt silinenleri geri getirmez
        a.evaluate("() => { const d = [...document.querySelectorAll('#paketler button.yardimci')].pop(); d.click(); d.click(); }")
        bekle('örnek yerleşime dönülünce B de döner', b, 'WDL3B.yerlesim().length', n0)
        ekle(b, 'fens', 4); bekle('sonraki kayıtta yalnız yeni paket vardır', a, f'[WDL3B.yerlesim().length, {EK}].join()', f'{n0 + 1},fens:4')
        # Eski biçimli ve bozuk kayıt
        a.evaluate("d => localStorage.setItem(d, '[{\"tip\":\"fens\",\"x\":1,\"z\":20.05},{\"tip\":\"yok\"},null]')", DEPO); bekle('eksik alanlı eski kayıt okunur', b, EK, 'fens:1')
        a.evaluate("d => localStorage.setItem(d, 'bozuk{')", DEPO); bekle('bozuk kayıtta örnek yerleşim', b, 'WDL3B.yerlesim().length', n0)
        # Depo dolu: yazılamayan paket ekrandan silinmez
        a.evaluate("() => { WDL3B.dolu = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; }")
        ekle(a, 'masa', 11); ekle(a, 'masa', 12); bekle('depo doluyken eklenen iki paket sahnede kalır', a, EK, 'masa:11 masa:12')
        a.evaluate("() => { Storage.prototype.setItem = WDL3B.dolu; }"); ekle(a, 'masa', 13); bekle('yer açılınca hepsi yazılır', b, EK, 'masa:11 masa:12 masa:13')
        ctx.close()
        k = sekme(yeni(), "Object.defineProperty(window, 'localStorage', { get() { throw new Error('kapalı'); } })")
        ekle(k, 'masa', 1); ekle(k, 'masa', 1); bekle('depo kapalıyken de eklenir', k, 'WDL3B.yerlesim().length', n0 + 2)
        t.close()
    if hata: sorun.append('sayfa hatası: ' + hata[0][:200])
    print('3B, İKİ SEKME: ' + ('KIRMIZI\n- ' + '\n- '.join(sorun) if sorun else 'TEMİZ')); sys.exit(1 if sorun else 0)


if __name__ == '__main__':
    main()
