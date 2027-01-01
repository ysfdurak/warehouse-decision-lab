"""Plan kaydı sıraya girer (ileri hoyrat bulgusu, 1 Ocak 2027): Ctrl+S basılı tutulunca tek sekmede "plan başka bir sekmede değiştirildi"
deniyordu. Gerçek ikinci sekme hâlâ söylenmeli. Önce derle: node tools/build.js. Çalıştırma: python3 tests/kayit_sirasi_test.py [klasör]"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

KOK = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).resolve().parent.parent / 'dist')
DEPO = "() => new Promise(r => { const q = indexedDB.open('wdl-local'); q.onsuccess = () => { const g = q.result.transaction('plans').objectStore('plans').getAll(); g.onsuccess = () => { q.result.close(); r(g.result.map(x => Object.keys(x.plan.objects).length)); }; }; })"
DINLE = "() => { const S = WDL.store, e = S.emit; window._ileti = []; window._yazma = 0; S.emit = function (a, b) { if (a === 'toast') _ileti.push(b.text); return e.apply(this, arguments); }; const k = WDL.db.savePlan; WDL.db.savePlan = function () { _yazma++; return k.apply(this, arguments); }; }"


class Sessiz(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Sessiz, directory=KOK))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    adres = f'http://127.0.0.1:{srv.server_address[1]}/wdl.html'
    hata, sorun = [], []

    def bekle(ad, bulunan, kosul):
        print(('  tamam  ' if kosul else '  HATA   ') + ad + ('' if kosul else f': {bulunan!r}'), flush=True)
        if not kosul: sorun.append(ad)

    with sync_playwright() as p:
        t = p.chromium.launch(args=['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        ctx = t.new_context(locale='tr-TR', viewport={'width': 1440, 'height': 900}, service_workers='block'); ctx.set_default_timeout(90000)

        def sekme():
            s = ctx.new_page(); s.on('pageerror', lambda e: hata.append(str(e))); s.goto(adres, wait_until='domcontentloaded'); s.wait_for_timeout(2500); return s

        def duzenle(s): s.evaluate("() => { const S = WDL.store; S.setSelection([Object.values(S.plan.objects).find(o => o.type === 'column').id]); S.duplicateSelection(); }")

        def bitti(s):
            for _ in range(60):
                s.wait_for_timeout(250)
                if s.evaluate('WDL.store.saveState') in ('saved', 'error'): break
            s.wait_for_timeout(900); return s.evaluate('WDL.store.saveState')
        a = sekme(); a.locator('[data-w=example]').first.click()
        for _ in range(80):
            a.wait_for_timeout(250)
            if a.evaluate('!!(window.WDL && WDL.store.plan)'): break
        bitti(a); a.evaluate("() => WDL.ui.showView('layout')"); a.evaluate(DINLE); a.evaluate('() => document.activeElement.blur()')
        duzenle(a)
        for _ in range(8): a.keyboard.press('Control+s'); a.wait_for_timeout(33)
        durum = bitti(a); ileti = [x for x in a.evaluate('_ileti') if 'sekme' in x]
        bekle('Ctrl+S basılı tutulunca yanlış "başka sekme" iletisi yok', ileti, not ileti); bekle('kayıt durumu kaydedildi', durum, durum == 'saved')
        n = a.evaluate('Object.keys(WDL.store.plan.objects).length'); bekle('değişiklik kayıtta', (a.evaluate(DEPO), n), a.evaluate(DEPO) == [n])
        # Aynı anda istenen kayıtlar tek tek değil, son hâliyle yazılır; sırada beklerken yapılan değişiklik de girer
        a.evaluate('() => { _yazma = 0; }'); a.evaluate("async () => { const S = WDL.store, s = []; for (let i = 0; i < 20; i++) s.push(S.saveNow()); S.duplicateSelection(); s.push(S.saveNow()); await Promise.all(s); }")
        y = a.evaluate('_yazma'); durum = bitti(a); bekle('21 istek en çok birkaç yazma', y, y <= 3); bekle('beklerken yapılan değişiklik kayıtta', a.evaluate(DEPO), durum == 'saved' and a.evaluate(DEPO) == [n + 1])
        # Gerçek ikinci sekme: üzerine yazılmaz, söylenir
        b = sekme()
        for _ in range(80):
            if b.evaluate('!!(window.WDL && WDL.store.plan)'): break
            b.wait_for_timeout(250)
        if not b.evaluate('!!WDL.store.plan'): b.evaluate("async () => { const r = (await WDL.db.listPlans())[0], k = await WDL.db.loadPlan(r.id); WDL.store.load(k.plan, k.history, k.updatedAt); }")
        bitti(b); duzenle(b); b.keyboard.press('Control+s'); db = bitti(b); once = a.evaluate(DEPO)
        duzenle(a); duzenle(a); a.evaluate('() => { _ileti.length = 0; }'); a.evaluate('() => WDL.store.saveNow()'); durum = bitti(a)
        bekle('ikinci sekmenin kaydı ezilmez, söylenir', (db, durum, a.evaluate('_ileti'), once, a.evaluate(DEPO)), db == 'saved' and durum == 'error' and any('sekme' in x for x in a.evaluate('_ileti')) and a.evaluate(DEPO) == once)
        t.close()
    srv.shutdown()
    if hata: sorun.append('sayfa hatası: ' + hata[0][:200])
    print('KAYIT SIRASI: ' + ('KIRMIZI\n- ' + '\n- '.join(sorun) if sorun else 'TEMİZ')); sys.exit(1 if sorun else 0)


if __name__ == '__main__':
    main()
