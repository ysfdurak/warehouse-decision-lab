"""
WDL — Tarayıcı etkileşim (duman) testleri
Gerçek Chrome'da index.html'i file:// ile açar ve temel kullanıcı akışlarını fareyle/dokunarak dener.

Gereksinim: pip install playwright  (ve yerel bir Chrome/Chromium)
Çalıştırma:  python3 tests/ui_smoke.py [--chrome /usr/bin/google-chrome] [--file dist/wdl.html]
"""
import json, os, pathlib, re, sys, tempfile

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
args = sys.argv[1:]
CHROME = args[args.index('--chrome') + 1] if '--chrome' in args else None
TARGET = ROOT / (args[args.index('--file') + 1] if '--file' in args else 'index.html')
URL = TARGET.as_uri()

results = []


# Ayar bölümleri kapalı (katlanır) gelir. Alanları tek tek dolduran akışlar bütün bölümler açıkken koşar;
# kapalı gelen hâli "Sade giriş" denetimleri ayrıca sınar.
KATLARI_AC = "document.addEventListener('DOMContentLoaded', () => { const S = window.WDL && WDL.simViews; if (S) { S.state.folds._all = true; WDL.paramViews.state.open._all = true; } });"

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('  OK   ' if cond else '  FAIL ') + name + (('  — ' + str(detail)) if detail and not cond else ''))


def obj_count(pg):
    return pg.evaluate('Object.keys(WDL.store.plan.objects).length')


def center_of(pg, oid):
    return pg.evaluate('''id => { const o = WDL.store.plan.objects[id]; const c = WDL.geometry.center(o); return WDL.renderer.worldToScreen(c); }''', oid)


def find_obj(pg, js_pred):
    return pg.evaluate('(() => { const o = Object.values(WDL.store.plan.objects).find(' + js_pred + '); return o && o.id; })()')


TR_HARF = re.compile('[çğıöşüÇĞİÖŞÜ]')
# İngilizce ekranda kalabilecek özel adlar (ürün adı, dil düğmesi)
IZINLI_EN = ['Warehouse Decision Lab', 'Türkçe']
GORUNEN_JS = """() => { const out = new Set(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (!p || p.closest('script,style,[translate=no],textarea,input')) continue;
    const r = p.getBoundingClientRect(); if (!r.width && !r.height) continue; const t = n.nodeValue.trim(); if (t) out.add(t); }
  document.querySelectorAll('[title],[placeholder],[aria-label]').forEach(e => ['title', 'placeholder', 'aria-label'].forEach(a => {
    const v = e.getAttribute(a); if (v && !e.closest('[translate=no]')) out.add(v); }));
  return [...out]; }"""
# Çevirmenin "eksik" listesine, zaten İngilizce olan ve ekranda başka metinlerden kurulan metin de düşebilir
# (ör. erişilebilirlik etiketi "01 · Level"). Bütün kelimeleri sözlüğün İngilizce tarafında olan metin eksik sayılmaz.
EKSIK_JS = """() => { const soz = new Set(); Object.values(window.I18N_EN || {}).forEach(v => String(v).toLowerCase().split(/[^a-z]+/).forEach(k => k && soz.add(k)));
  return i18nEksik().filter(s => /[çğıöşüÇĞİÖŞÜ]/.test(s) || s.toLowerCase().split(/[^a-zçğıöşü]+/).some(k => k.length > 2 && !soz.has(k))); }"""


# Türkçe harfsiz Türkçe kelime ("gece", "oturum"): ortak yardımcı katalogdaki Türkçe kelime kümesiyle karşılaştırır
GORUNEN_TR = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools', 'i18n', 'gorunen_turkce.js'), encoding='utf-8').read()


def tarama(browser):
    """Çok gözlü tarama (Aralık 2026): ekranlar arası hatalar. Her denetim düzeltmeden önceki sürümde kırmızıydı (--yalniz tarama --file <eski>)."""
    ctx = browser.new_context(viewport={'width': 1366, 'height': 768}, accept_downloads=True)
    ctx.add_init_script(KATLARI_AC)
    ctx.set_offline(True)
    pg = ctx.new_page(); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    MOD = '#view-module'

    def bekle(ifade):  # wait_for_function CSP'de (unsafe-eval yok) çalışmaz: evaluate ile yoklanır
        for _ in range(600):
            if pg.evaluate(ifade): return
            pg.wait_for_timeout(100)
        raise TimeoutError(ifade)

    def git(v): pg.evaluate("v => WDL.ui.showView(v)", v); pg.wait_for_timeout(250)

    def bas(sec):
        pg.click(sec); pg.wait_for_timeout(120)
        bekle('!WDL.simViews.state.busy'); pg.wait_for_timeout(150)

    def gorunur_ileti():  # görünür alanda, ekran okuyucunun duyurduğu ileti
        return pg.evaluate("""() => [...document.querySelectorAll('[role=alert],[role=status]')].filter(e => { const r = e.getBoundingClientRect(); return r.height && r.top >= 0 && r.bottom <= innerHeight; }).map(e => e.innerText).join(' ')""")

    pg.goto(URL); pg.wait_for_timeout(600)
    acik = pg.eval_on_selector_all('#toolbar button', 'e => e.filter(b => !b.disabled && b.offsetParent).length')
    check('Plan yokken araç çubuğu düğmeleri kapalı (M72, M73)', acik == 0, acik)
    pg.click('[data-w=example]')
    bekle("WDL.ui.activeView === 'picking' && !!WDL.simViews.state.orderSet && !!document.querySelector('[data-sim=pickrun]:not([disabled])')")

    # M64: sonuç görünür alana gelir, odak sonuç başlığında
    bas('[data-sim=pickrun]')
    od = pg.evaluate("() => { const a = document.activeElement, r = a.getBoundingClientRect(); return [a.tagName, a.innerText.slice(0, 20), r.top >= 0 && r.top < innerHeight]; }")
    check('Simülasyon bitince sonuç başlığı görünür ve odakta (M64)', od[0] == 'H3' and od[1].startswith('Sonuç') and od[2], od)
    # M29, M63: hata görünür alanda ve duyurulur, sayfa başa atlamaz
    pg.fill('[data-tm=utilization]', '150'); ust = pg.eval_on_selector(MOD + ' .page', 'e => e.scrollTop'); pg.press('[data-tm=utilization]', 'Tab'); pg.wait_for_timeout(300)
    check('Geçersiz verimlilikte neden görünür alanda yazar (M29)', 'Verimlilik' in gorunur_ileti(), gorunur_ileti())
    check('Geçersiz değerden sonra kaydırma yeri korunur (M29)', abs(pg.eval_on_selector(MOD + ' .page', 'e => e.scrollTop') - ust) < 60)
    pg.select_option('#pkStr', 'sequence'); pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(400)
    check('Çalıştırma hatası görünür alanda yazar (M63)', 'toplama yolunu tanımlayın' in gorunur_ileti(), gorunur_ileti())
    pg.select_option('#pkStr', 'nearest'); bas('[data-sim=pickrun]')
    m0 = pg.evaluate('Math.round(WDL.simViews.state.lastPick.res.totals.distance)')
    # M17: yenilemede sonuç durur
    pg.reload(); bekle('!!WDL.store.stock'); git('overview'); pg.wait_for_timeout(500)
    check('Yenilemeden sonra toplama sonucu panoda durur (M17)', 'toplama simülasyonu yok' not in pg.inner_text('#dashBox') and pg.evaluate('!!WDL.simViews.state.lastPick && Math.round(WDL.simViews.state.lastPick.res.totals.distance)') == m0)
    git('picking'); tur = pg.locator('[data-route="0"]').count() == 1
    if tur:
        pg.click('[data-route="0"]'); pg.wait_for_timeout(300)
    else:
        bas('[data-sim=pickrun]')   # sonraki denetimler için
    check('Saklanan sonuçtan tur planda çizilir (M17)', tur and pg.evaluate('WDL.renderer.overlay.route.points.length') > 2)
    pg.evaluate("WDL.renderer.overlay.route = null")
    # R7.33: ana ağa bağlanmamış kanattaki bitiş 0 m göstermez, nedenini yazar
    pg.evaluate("""() => { const W = WDL, p = W.store.plan, kor = W.model.createObject('aisle', { code: 'YENI' }), alan = W.model.createObject('area', { code: 'PAKET', subtype: 'staging' }), wx = p.site.width;
      window.__eskiEn = wx; p.site.width = wx + 40; Object.assign(kor, { x: wx + 15, y: 5, length: 20, width: 3 }); Object.assign(alan, { x: wx + 20, y: 9, length: 6, width: 4 });
      window.__kopuk = [kor.id, alan.id]; W.store.exec(W.ops.addObjects(p, [kor, alan])); }""")
    git('picking'); kop = pg.evaluate("WDL.network.anchorOptions(WDL.store.plan).find(a => a.objectId === __kopuk[1]).key")
    son0 = pg.input_value('#simEnd'); pg.select_option('#pkStr', 'best'); pg.select_option('#simEnd', kop); bas('[data-sim=pickrun]')
    check('Kopuk bitişte sonuç yerine nedeni görünür alanda yazar (R7.33)', 'Bitiş noktasına' in gorunur_ileti() and 'yürünemiyor' in gorunur_ileti() and pg.evaluate('!WDL.simViews.state.lastPick') and pg.locator('[data-result=pick]').count() == 0, gorunur_ileti())
    if os.environ.get('EKRAN'): pg.screenshot(path=os.environ['EKRAN'])
    pg.select_option('#simEnd', son0); bas('[data-sim=pickrun]')
    check('Bağlı bitişe dönünce sonuç gelir (R7.33)', pg.evaluate('!!WDL.simViews.state.lastPick && WDL.simViews.state.lastPick.res.totals.distance > 0'))
    pg.evaluate("() => { WDL.store.exec(WDL.ops.deleteObjects(WDL.store.plan, __kopuk)); WDL.store.plan.site.width = __eskiEn; }")
    git('picking'); pg.select_option('#pkStr', 'nearest'); bas('[data-sim=pickrun]')
    # M21: işlenmeden kalan sipariş
    git('picking'); pg.select_option('#labSp', 'evening'); bas('[data-lab=shiftrun]')
    kpi = pg.evaluate("""() => { const c = [...document.querySelectorAll('#view-module .kpi')].find(k => /işlenen sipariş/.test(k.innerText)); const o = {}; [...c.children].forEach(d => { o[d.querySelector('span').innerText] = Number(d.querySelector('b').innerText); }); return o; }""")
    check('Vardiya akışı: işlenen + gün sonunda kalan = günlük sipariş (M21)', kpi.get('işlenen sipariş', 0) + kpi.get('gün sonunda işlenmeden kalan', 0) == 25, kpi)
    # M88: eksik kodla katsayı önerilmez
    pg.fill('#clCodes', '001-A01-001-01, XX-9'); pg.fill('#clM', '200'); bas('[data-sim=calrun]')
    check('Model doğrulama: bulunamayan kod varken katsayı önerilmez (M88)', pg.locator('[data-sim=calapply]').count() == 0 and 'XX-9' in pg.inner_text(MOD))
    pg.fill('#clCodes', '001-A01-001-01'); bas('[data-sim=calrun]')
    check('Model doğrulama: kodlar tamsa katsayı önerilir', pg.locator('[data-sim=calapply]').count() == 1)
    # Toplama kaydı içe aktarma: satırlar alan adlarıyla gelir
    pg.click('[data-lab=calimp]')
    pg.set_input_files('#imFile', files=[{'name': 'kayit.csv', 'mimeType': 'text/csv', 'buffer': 'kullanici;zaman;adres;adet\nA;2026-01-05 08:00;001-A01-001-01;1.000\n'.encode()}]); pg.wait_for_timeout(300); pg.click('#imOk'); pg.wait_for_timeout(200)
    check('Kalibrasyon kaydı içe aktarılınca alanlar okunur', pg.evaluate("WDL.labViews.state.calib.rows.length === 1 && WDL.labViews.state.calib.rows[0].user") == 'A')
    # M6 → R20.8: tarihli set gün gün hesaplanır; dönem özeti, gün seçimi ve seçilen günün dalgaları aynı hesaptan
    git('outbound'); pg.click('[data-flb=outrun]'); pg.wait_for_timeout(300); t = pg.inner_text(MOD)
    D = pg.evaluate("(() => { const O = WDL.flowViews.state.out, D = O.days; return { n: D.days.length, orders: D.orders, busiest: D.busiest, day: O.day, sums: D.days.map(x => x.res.orders), late: D.lateDays }; })()")
    check('Sevkiyat: 20 gün ayrı ayrı hesaplanır, tek güne yığılmaz (R20.8)', D['n'] == 20 and D['orders'] == 500 and max(D['sums']) < 100 and D['day'] == D['busiest'] and 'tek güne' not in t and pg.inner_text('[data-ob=lateDays]') == str(D['late']), D)
    pg.click('[data-daylist] summary'); g = 0 if D['busiest'] != 0 else 1
    pg.click(f'[data-flb=outday][data-day="{g}"]'); pg.wait_for_timeout(200)
    check('Sevkiyat: günler listesinden seçilen günün dalgaları açılır', pg.evaluate("WDL.flowViews.state.out.res.orders") == D['sums'][g] and pg.evaluate("WDL.flowViews.state.out.days.days[%d].date" % g) in pg.inner_text('[data-ob=dayTitle]'))
    # R24: günlük akış; mal kabul → stok → toplama → yükleme aynı saatte
    git('dayflow'); check('Günlük Akış: mal kabul verisi yoksa açıkça yazar', 'Mal kabul verisi yok' in pg.inner_text(MOD) or pg.evaluate('!!WDL.flowViews.state.inb.rows'))
    pg.click('[data-dfb=syn]'); pg.wait_for_timeout(200); pg.fill('#df_pickers', '1'); pg.evaluate("document.querySelector('[data-df-opsmore]').open = true"); pg.fill('#df_packers', '1'); pg.click('[data-dfb=run]'); pg.wait_for_timeout(1200)
    G = pg.evaluate("(() => { const D = WDL.dayViews.state, x = D.res; return x && { done: x.done, all: x.orders + D.d.noStockOrders, late: x.lateMin, put: x.putaway, left: x.putawayLeft + x.noSpace, pal: D.d.inbound.pallets, bn: D.bn.rows.length, sum: Object.values(x.parts).reduce((a, b) => a + b, 0), lead: x.avgLeadH }; })()")
    check('Günlük Akış: gün çalışır, sayılar ekranla aynı, palet kaybolmaz (R24)', G and pg.inner_text('[data-dfk=done]') == f"{G['done']} / {G['all']}" and G['put'] + G['left'] == G['pal'] and G['bn'] == 5 and abs(G['sum'] - G['lead']) < 1e-6, G)
    check('Günlük Akış: sonuç cümlesi, darboğaz ve en büyük kayıp yazar', pg.locator('[data-dfv]').count() == 1 and pg.locator('[data-dft=bn] tr').count() == 6 and 'En büyük kayıp' in pg.inner_text('[data-dfw]'))
    pg.click('[data-dfb=rules]'); pg.wait_for_timeout(1500)
    check('Günlük Akış: 18 kural denenir, şimdiki kural işaretli (R24.6)', pg.evaluate('WDL.dayViews.state.rules.length') == 18 and pg.locator('[data-dfr]').count() == 1 and 'şimdiki' in pg.inner_text(MOD))
    git('overview'); pg.wait_for_timeout(300); o = pg.inner_text('[data-dash=day]')
    check('Genel Bakış: darboğaz ve israf kartı Günlük Akış sonucuyla aynı cümleyi yazar', pg.evaluate("WDL.dayViews.last().verdict.text") in o and 'En büyük kayıp' in o and pg.locator('[data-dashk]').count() == 3, o[:300]); git('dayflow')
    pg.fill('#df_pickers', '6'); pg.click('[data-dfb=all]'); pg.wait_for_timeout(2500)
    A1 = pg.evaluate("(() => { const x = WDL.dayViews.state.res; return x && { ops: document.querySelectorAll('[data-df-ops] .badge').length, kapali: [...document.querySelectorAll('[data-df-ops] .badge')].filter(b => b.innerText.startsWith('–')).length, ret: x.returns, cnt: x.counts, st: x.stages.map(s => s.key) }; })()")
    check('Günlük Akış: tek tuşla on operasyonun hepsi aynı günde çalışır (R24.11–R24.14)', A1 and A1['ops'] == 10 and A1['kapali'] == 0 and A1['ret']['done'] > 0 and A1['cnt']['done'] > 0 and 'sorters' in A1['st'] and 'packers' in A1['st'], A1)
    pg.fill('#dfTrial', 'Taban'); pg.click('[data-dfb=keep]'); pg.wait_for_timeout(300); pg.fill('#df_pickers', '3'); pg.click('[data-dfb=run]'); pg.wait_for_timeout(1500); pg.fill('#dfTrial', '3 toplamacı'); pg.click('[data-dfb=keep]'); pg.wait_for_timeout(300)
    check('Günlük Akış: iki deneme yan yana, en iyisi işaretli', pg.locator('[data-dft=trials] tr').count() == 3 and 'Taban' in pg.inner_text('[data-dft=trials]') and pg.inner_text('[data-dft=trials]').count('en iyi sonuç') == 1)
    pg.click('[data-dfb=load][data-i="0"]'); pg.wait_for_timeout(300)
    check('Günlük Akış: saklanan denemenin ayarları forma geri yüklenir', pg.input_value('#df_pickers') == '6' and pg.input_value('#df_sorters') == '2' and pg.input_value('#df_volume') == '12')
    pg.fill('#df_volume', '1'); pg.fill('#df_pickers', '3')
    pg.click('[data-dfb=period]'); bekle("!!WDL.dayViews.state.period && !WDL.simViews.state.busy"); pg.wait_for_timeout(300)
    check('Günlük Akış: bütün dönem aynı kaynakla çalışır, sipariş sayısı setle aynı', pg.evaluate("(() => { const P = WDL.dayViews.state.period.rows; return P.length === 20 && new Set(P.map(r => r.pickers)).size === 1 && P.reduce((a, r) => a + r.orders, 0) >= 500; })()") and pg.locator('[data-dft=period] tr').count() == 21)
    pg.fill('#df_pickers', '1.5'); pg.click('[data-dfb=run]'); pg.wait_for_timeout(500)
    check('Günlük Akış: geçersiz toplamacı sayısı reddedilir, eski sonuç kalmaz', 'tam sayı olmalı' in gorunur_ileti() and pg.evaluate('WDL.dayViews.state.res') is None, gorunur_ileti())
    pg.fill('#df_pickers', ''); pg.click('[data-dfb=run]'); pg.wait_for_timeout(1200); pg.evaluate('WDL.simViews.state.time.moveMin = 9'); git('dayflow')
    check('Günlük Akış: süre ayarı değişince sonuç "güncel değil" der', 'güncel değil' in pg.inner_text(MOD)); pg.evaluate('WDL.simViews.state.time.moveMin = 4')
    # R23: konsept karşılaştırma ekranı
    git('concepts'); bekle('!!WDL.conceptViews.state.res')
    CR = pg.evaluate("(() => { const V = WDL.conceptViews.state; return { n: V.res.rows.length, best: V.res.best, label: V.res.rows.find(r => r.id === V.res.best).label }; })()")
    check('Konsept: açılınca sekiz yapı örnek değerlerle karşılaştırılır, sonuç cümlesi yazar (R23)', CR['n'] == 8 and pg.locator('.cp-row').count() == 8 and pg.inner_text('[data-cpv]').strip() != '', CR)
    pg.click('.cp-row[data-id=gtpAll]'); pg.wait_for_timeout(200)
    check('Konsept: satıra basınca o yapının artıları, riskleri ve kadrosu açılır', pg.locator('[data-cpd=gtpAll]').count() == 1 and 'Riskleri' in pg.inner_text('[data-cpd]'))
    pg.fill('#cp_cur', 'TL'); pg.click('[data-cb=run]'); pg.wait_for_timeout(300); bekle('!WDL.conceptViews.state.busy'); pg.fill('#cp_kur', '50'); pg.click('[data-cb=run]'); pg.wait_for_timeout(300); bekle('!WDL.conceptViews.state.busy')
    check('Konsept: kur girilince girilmeyen bütün tutarlar çevrilir, sıralama değişmez', pg.input_value('#cp_money_laborYear') == '950000' and pg.evaluate("WDL.conceptViews.state.res.params.money.faceCost") == 2000 and pg.evaluate("WDL.conceptViews.state.res.best") == CR['best'])
    pg.click('[data-cb=reset]'); pg.wait_for_timeout(300); bekle('!WDL.conceptViews.state.busy'); pg.click('[data-cb=orders]'); pg.wait_for_timeout(300); bekle('!WDL.conceptViews.state.busy')
    check('Konsept: talep yüklü sipariş setinden dolar; kanal yoksa bunu yazar (R23.12)', pg.input_value('#cp_demand_skus') == '277' and pg.input_value('#cp_demand_storeLines') == '76' and 'kanal yok' in pg.inner_text('[data-cp-note]'), pg.inner_text('[data-cp-note]') if pg.locator('[data-cp-note]').count() else '')
    pg.fill('#cp_demand_peakFactor', '9'); pg.click('[data-cb=run]'); pg.wait_for_timeout(300)
    check('Konsept: sınır dışı değer reddedilir, eski sonuç kalmaz', 'arasında olmalı' in gorunur_ileti() and pg.evaluate('WDL.conceptViews.state.res') is None, gorunur_ileti())
    pg.click('[data-cb=reset]'); pg.wait_for_timeout(300); bekle('!WDL.conceptViews.state.busy'); pg.click('[data-cb=map]'); pg.wait_for_timeout(1500); pg.click('[data-cb=stop]'); pg.wait_for_timeout(1500)
    check('Konsept: karar haritası durdurulabilir, yarım kaldığı yazar', pg.evaluate("!WDL.conceptViews.state.busy && WDL.conceptViews.state.map && !WDL.conceptViews.state.map.done") and 'Durduruldu' in pg.inner_text(MOD))
    # M87: hatalı kalemde eski tutar kalmaz
    pg.evaluate('WDL.simViews.state.time.hourlyCost = 250'); git('results'); bas('[data-sim=cmprun]'); bas('[data-lab=finrun]'); pg.fill('#finItems', 'Raf;-5000;0'); bas('[data-lab=finrun]')
    check('Yatırım: hatalı kalemde eski tutarlar ekrandan kalkar, neden yazar (M87)', 'toplam yatırım (yenileme dahil)' not in pg.inner_text(MOD) and 'Yatırım kalemi 1' in gorunur_ileti(), gorunur_ileti())
    pg.fill('#finItems', 'Raf;250.000;10'); bas('[data-lab=finrun]')
    check('Yatırım kalemi "250.000" 250 bin okunur (M39)', pg.evaluate('WDL.labViews.state.fin.res.totalCapex') == 250000)
    # M36: yalnız adla kaydedilen SKU'nun ölçüleri kalır
    git('data'); pg.fill('#dlS_sku', 'SKU-00001'); pg.fill('#dlS_ad', 'Değişti'); pg.click('[data-dl=skuadd]'); pg.wait_for_timeout(250)
    sk = pg.evaluate("WDL.store.stock.plan.skus['SKU-00001']")
    check('SKU yalnız adla güncellenince ölçü, ağırlık ve koli kalır (M36)', sk['name'] == 'Değişti' and sk['weightKg'] and sk['caseQty'] and sk['lengthCm'], sk)
    # M45: yanlış yedek dosyası
    pg.evaluate("""() => { try { const r = WDL.ui.importWorkspaceText('{"format":"x"}', 'merge'); return r && r.then ? r.then(() => 1, () => 0) : 0; } catch (e) { return 0; } }"""); pg.wait_for_timeout(300)
    check('Yanlış dosyayla tam yedek geri yüklemesi ekranda neden yazar (M45)', 'tam yedeği değil' in gorunur_ileti(), gorunur_ileti())
    # M40, M42: önizleme reddedilecek satırı, sayısını ve nedenini yazar
    git('picking'); pg.click('[data-sim=ordimp]')
    pg.set_input_files('#imFile', files=[{'name': 's.csv', 'mimeType': 'text/csv', 'buffer': 'siparis_no;sku;miktar;tarih\nX1;SKU-00001;1.000;2026-03-01\nX2;SKU-00002;-2;2026-03-01\nX3;SKU-00003;1;2026-13-45\n'.encode()}]); pg.wait_for_timeout(300)
    t = pg.inner_text('#dlgImport')
    check('İçe aktarma önizlemesi reddedilecek satırları nedeniyle yazar (M40, M42)', '1 satır aktarılacak, 2 satır reddedilecek' in t and 'satır 3' in t and '2026-13-45' in t, t[-300:])
    pg.click('#imOk'); pg.wait_for_timeout(300)
    check('İçe aktarma sonrası reddedilen satır ve neden yazar (M42)', 'satır 3' in pg.inner_text(MOD) and pg.evaluate('WDL.simViews.state.orderSet.lines.map(l => l.qty)') == [1000])
    # M70: hiçbir SKU eşleşmiyorsa sonuç kartı yerine neden
    pg.evaluate("WDL.simViews.loadOrderCsv('siparis_no;sku;miktar\\nX1;URN-1;2', 'u.csv')"); pg.wait_for_timeout(200); bas('[data-sim=pickrun]'); t = pg.inner_text(MOD)
    check('SKU kodları hiç eşleşmeyince 0 TL sonuç değil neden yazar (M70)', '0 TL' not in t and 'URN-1' in gorunur_ileti(), gorunur_ileti())
    # M71: rafı silinmiş adresler ön koşulda ✅ sayılmaz
    pg.evaluate("() => { const o = WDL.store.plan.objects; WDL.store.setSelection(Object.keys(o).filter(k => o[k].type === 'rack' && o[k].rackType !== 'minirack')); WDL.store.deleteSelection(); }"); git('picking')
    check('Ön koşullar: 2400 geçersiz adres ✅ sayılmaz (M71)', '✅ Adresler' not in pg.inner_text(MOD) and '2400 geçersiz' in pg.inner_text(MOD))
    pg.evaluate('WDL.store.undo()')
    # M78: klavyeyle nesne seçimi
    git('layout'); ilk = pg.evaluate("WDL.store.selection.length")
    ok = pg.locator('#objPicker').count() == 1
    if ok:
        pg.focus('#objPicker'); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(250)
    check('Nesne listesinden klavyeyle tek nesne seçilir, odak listede kalır (M78)', ok and pg.evaluate("WDL.store.selection.length === 1 && document.activeElement.id === 'objPicker' && !!document.querySelector('#tab-props input[data-key=id]')"), ilk)
    check('Düzeltme denetimlerinde sayfa hatası yok', not err, err[:3])
    ctx.close()


def ingilizce(browser):
    """İngilizce kipte bütün ekranlar, çalıştırma düğmeleri, iletişim kutuları ve indirilen dosyalar gezilir;
    ekranda Türkçe metin ya da sözlükte karşılığı olmayan metin kalmamalı (src/i18n: __() ve katalog; ortak kaynak ysfdurak.com/araclar/i18n)."""
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    ctx.add_init_script(KATLARI_AC)
    ctx.set_offline(True)
    pg = ctx.new_page(); err = []; bulgu = {}
    pg.on('pageerror', lambda e: err.append(str(e)))

    def topla(yer):
        for x in pg.evaluate(EKSIK_JS): bulgu.setdefault(x, yer)
        for x in pg.evaluate(GORUNEN_JS):
            if TR_HARF.search(x): bulgu.setdefault(x, yer)
        for x in pg.evaluate(GORUNEN_TR, {'izin': IZINLI_EN}): bulgu.setdefault(x, yer)

    def bas(sec, bekle=1500):
        if pg.is_visible(sec) and pg.is_enabled(sec):
            pg.click(sec); pg.wait_for_timeout(bekle)

    pg.goto(URL + '?lang=en'); pg.wait_for_timeout(600)
    check('İngilizce: sayfa dili en, karşılama İngilizce', pg.evaluate('document.documentElement.lang') == 'en' and 'Try with sample data' in pg.inner_text('#welcome'))
    topla('karşılama')
    pg.click('[data-w=example]')
    for _ in range(30):
        pg.wait_for_timeout(500)
        if pg.evaluate("WDL.ui.activeView === 'picking' && !!(WDL.simViews.state.orderSet)"): break
    for sec in ['[data-sim=ptpreset]', '[data-sim=znsug]', '[data-sim=ppserp]', '[data-sim=pickrun]']:
        bas(sec, 3000 if sec.endswith('pickrun]') else 800)
    topla('toplama')
    pg.evaluate("WDL.ui.showView('slotting')"); pg.wait_for_timeout(500)
    bas('[data-sim=slotrun]', 4000); topla('adresleme'); bas('[data-sim=slotsave]', 800)
    pg.evaluate("WDL.ui.showView('results')"); pg.wait_for_timeout(500)
    bas('[data-sim=cmprun]', 6000)
    for sec in ['exprun', 'sensrun', 'periodrun', 'rulerun', 'affrun', 'reprun', 'congrun', 'shiftrun', 'calsyn', 'calrun', 'finrun']:
        bas('[data-lab=%s]' % sec, 2500)
    pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); pg.wait_for_timeout(300)
    topla('sonuçlar')
    with pg.expect_download() as dl:
        pg.click('[data-sim=report]')
    rapor = open(dl.value.path(), encoding='utf-8').read()
    kalan = sorted({m.strip() for m in re.findall(r'>([^<>]*[çğıöşüÇĞİÖŞÜ][^<>]*)<', rapor)})
    check('İngilizce: indirilen karar raporu İngilizce', '<html lang="en"' in rapor and not kalan, kalan[:5])
    pg.evaluate("WDL.ui.showView('picking')"); pg.wait_for_timeout(500)
    with pg.expect_download() as dl:
        pg.click('[data-sim=ordexp]')
    csv = open(dl.value.path(), encoding='utf-8-sig', newline='').read().split('\r\n')[0]
    check('İngilizce: indirilen CSV başlıkları İngilizce', csv == 'order_no;sku;qty;date', csv)
    for v in ['inbound', 'outbound']:
        pg.evaluate("v => WDL.ui.showView(v)", v); pg.wait_for_timeout(500)
        bas('[data-flb=inbsyn]', 800); bas('[data-flb=inbrun]', 2500); bas('[data-flb=outrun]', 2500); topla(v)
    pg.evaluate("WDL.ui.showView('dayflow')"); pg.wait_for_timeout(500); bas('[data-dfb=all]', 3000); bas('[data-dfb=rules]', 2000); bas('[data-dfb=keep]', 400); bas('[data-dfb=period]', 4000)
    pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); topla('günlük akış')
    pg.evaluate("WDL.ui.showView('concepts')"); pg.wait_for_timeout(4000)
    pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); topla('konsept')
    for v in ['overview', 'layout', 'address', 'params', 'data']:
        pg.evaluate("v => WDL.ui.showView(v)", v); pg.wait_for_timeout(700)
        pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); topla(v)
    pg.evaluate("WDL.ui.showView('layout')"); pg.wait_for_timeout(400)
    for d in ['template', 'aisles', 'planSettings', 'newPlan', 'plans', 'floors']:
        pg.evaluate("d => WDL.dialogs[d]()", d); pg.wait_for_timeout(600); topla('iletişim ' + d); pg.evaluate('WDL.dialogs.close()')
    rk = find_obj(pg, "o => o.type === 'rack'")
    pg.evaluate("id => { WDL.store.setSelection([id]); WDL.panels.zoomToIds([id]); WDL.renderer.view.scale = 40; WDL.renderer.render(); }", rk)
    pg.wait_for_timeout(600); topla('raf seçili')
    pg.evaluate("WDL.ui.showView('address')"); pg.wait_for_timeout(400)
    for a in ['generate', 'import']:
        bas('[data-adr=%s]' % a, 700); topla('adres ' + a); pg.evaluate('WDL.dialogs.close()')
    pg.evaluate("WDL.ui.showView('view3d')")
    fr = None
    for _ in range(30):
        pg.wait_for_timeout(500)
        fr = next((f for f in pg.frames if '3b/index.html' in f.url), None)
        if fr and fr.evaluate('!!window.i18nEksik && document.documentElement.lang === "en"'): break
    check('İngilizce: 3B çerçeve İngilizce açılır', fr is not None and 'lang=en' in fr.url and fr.evaluate('document.documentElement.lang') == 'en')
    if fr:
        pg.wait_for_timeout(2000)
        for x in fr.evaluate('i18nEksik()'): bulgu.setdefault(x, '3B')
    # Hata yolları: iletiler yalnız bir şey ters gidince çıkar; gezintide görünmez, burada tetiklenir
    hatalar = pg.evaluate("""() => {
      const out = [], dene = (f) => { try { f(); out.push(''); } catch (e) { out.push(String(e.message)); } };
      dene(() => WDL.serialization.importBundle('{'));
      dene(() => WDL.serialization.importBundle('{"format":"x"}'));
      dene(() => WDL.serialization.importBundle({ format: 'wdl-plan-bundle', version: 1, plan: { objects: [{ id: 'a', type: 'rack' }] } }));
      return out; }""")
    check('İngilizce: yedek içe aktarma hata iletileri İngilizce', all(h and not TR_HARF.search(h.split(':')[0]) for h in hatalar), hatalar)
    pg.evaluate("WDL.ui.showView('results')"); pg.wait_for_timeout(500)
    if pg.is_visible('#finItems'):
        pg.fill('#finItems', 'Raf;abc;10'); bas('[data-lab=finrun]', 800)
    pg.evaluate("WDL.ui.showView('layout')"); pg.wait_for_timeout(400)
    pg.evaluate("() => { const r = Object.values(WDL.store.plan.objects).find(o => o.type === 'rack'); const k = JSON.parse(JSON.stringify(r)); k.id = 'cakisan-test'; WDL.store.plan.objects[k.id] = k; WDL.store.revalidate(true); }")
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-tab=issues]').click()"); pg.wait_for_timeout(400)
    sayim = pg.evaluate("(document.querySelector('#tab-issues .info') || {}).textContent || ''")
    check('İngilizce: doğrulama sayımı çoğul ekiyle ("1 error" / "2 errors")', re.search(r'\d+ errors?\b', sayim) and not re.search(r'\b1 errors\b|\b[02-9]\d* error\b|\b1 warnings\b', sayim), sayim[:80])
    topla('hata yolları')
    check('İngilizce: ekranda Türkçe ya da sözlükte karşılığı olmayan metin yok', not bulgu, ['%s: %s' % (v, k[:80]) for k, v in list(bulgu.items())[:8]])
    if bulgu: json.dump(bulgu, open('/tmp/wdl-en-eksik.json', 'w'), ensure_ascii=False, indent=1)
    check('İngilizce akışta sayfa hatası yok', not err, err[:3])
    # Dil düğmesi: Türkçeye döner, seçim hatırlanır
    pg.evaluate("WDL.ui.showView('overview')"); pg.wait_for_timeout(300)
    check('İngilizce: dil düğmesi "Türkçe" yazar', pg.inner_text('#langBtn').strip() == 'Türkçe')
    pg.click('#langBtn'); pg.wait_for_load_state(); pg.wait_for_timeout(800)
    check('Dil düğmesi Türkçeye döndürür', pg.evaluate('document.documentElement.lang') == 'tr' and pg.inner_text('#langBtn').strip() == 'English' and 'Genel Bakış' in pg.inner_text('#mainNav'))
    ctx.close()


def main():
    with sync_playwright() as p:
        launch = dict(args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])  # 3B görünüm için yazılım WebGL
        if CHROME:
            launch['executable_path'] = CHROME
        browser = p.chromium.launch(**launch)
        if '--yalniz' in args:   # yalnız tarama düzeltmeleri (ör. eski sürümde kırmızı olduğunu görmek için)
            tarama(browser); browser.close()
            sys.exit(1 if any(not r[1] for r in results) else 0)
        user_dir = tempfile.mkdtemp()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        ctx.add_init_script(KATLARI_AC)
        ctx.set_offline(True)  # çevrimdışı çalışmalı
        pg = ctx.new_page()
        errors, net = [], []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.on('request', lambda r: net.append(r.url) if not r.url.startswith(('file:', 'data:', 'blob:')) else None)

        print('Masaüstü akışları')
        pg.goto(URL)
        pg.wait_for_timeout(500)
        check('İlk açılışta karşılama ekranı görünür', pg.is_visible('#welcome'))

        pg.click('[data-w=sample]')
        pg.wait_for_timeout(500)
        check('Örnek plan yüklenir (53 nesne)', obj_count(pg) == 53, obj_count(pg))
        check('Örnek planda doğrulama hatası yok', pg.evaluate('WDL.store.issues.length') == 0)
        check('Nesneler SVG olarak çizilir', pg.eval_on_selector_all('#layerObjects [data-id]', 'e => e.length') == 53)

        # Seçim
        aisle = find_obj(pg, "o => o.code === 'A03'")
        c = center_of(pg, aisle)
        pg.mouse.click(c['x'], c['y'])
        pg.wait_for_timeout(150)
        sel = pg.evaluate('WDL.store.selection')
        check('Gruplu nesneye tıklama tüm raf grubunu seçer', len(sel) > 10, len(sel))
        pg.mouse.click(c['x'], c['y'])
        pg.wait_for_timeout(150)
        check('İkinci tıklama gruptaki tek nesneyi seçer', pg.evaluate('WDL.store.selection') == [aisle])
        check('Özellikler panelinde koridor kodu görünür', pg.input_value('#tab-props input[data-key=code]') == 'A03')

        # Sürükleyerek taşıma → hata → geri al
        rack = find_obj(pg, "o => o.type === 'rack' && o.faces.A.aisleId && o.groupId")
        pg.keyboard.press('Escape')
        c = center_of(pg, rack)
        x0 = pg.evaluate('id => WDL.store.plan.objects[id].x', rack)
        pg.keyboard.down('Alt')  # Alt: gruptaki tek nesne + yapışma kapalı
        pg.mouse.move(c['x'], c['y'])
        pg.mouse.down()
        pg.mouse.move(c['x'] + 15, c['y'], steps=4)
        pg.mouse.move(c['x'] + 30, c['y'], steps=4)
        pg.mouse.up()
        pg.keyboard.up('Alt')
        pg.wait_for_timeout(200)
        x1 = pg.evaluate('id => WDL.store.plan.objects[id].x', rack)
        expect = 30 / pg.evaluate('WDL.renderer.view.scale')
        check('Sürükleyerek taşıma nesneyi imleç kadar hareket ettirir', abs((x1 - x0) - expect) < 0.05, (x0, x1, expect))
        check('Taşınan raf çakışma/erişim hatası üretir', pg.evaluate('WDL.store.issues.filter(i=>i.severity==="error").length') > 0)
        check('Doğrulama sekmesi rozeti hata sayısını gösterir', pg.is_visible('#issueCount'))
        pg.keyboard.press('Control+z')
        pg.wait_for_timeout(150)
        check('Ctrl+Z taşımayı geri alır', pg.evaluate('id => WDL.store.plan.objects[id].x', rack) == x0)
        check('Geri alınca hata kalmaz', pg.evaluate('WDL.store.issues.length') == 0)
        pg.keyboard.press('Control+y')
        check('Ctrl+Y yineler', pg.evaluate('id => WDL.store.plan.objects[id].x', rack) == x1)
        pg.keyboard.press('Control+z')

        # Doğrulama listesinden nesneye gitme
        pg.evaluate('id => { WDL.store.exec(WDL.ops.updateProps(WDL.store.plan, [id], {x: 4.2})); }', rack)
        pg.click('#tabs [data-tab=issues]')
        pg.click('#tab-issues li[data-issue="0"]')
        pg.wait_for_timeout(150)
        check('Hata maddesine tıklama ilgili nesneyi seçer', rack in pg.evaluate('WDL.store.selection'))
        pg.keyboard.press('Control+z')
        pg.click('#tabs [data-tab=props]')

        # ---- Aşama 2: Adres Yönetimi ----
        pg.evaluate('WDL.store.setSelection([])')
        pg.click('#mainNav [data-view=address]')
        check('Adres Yönetimi sayfası açılır', 'Adres listesi' in pg.inner_text('#view-module'))
        pg.click('[data-adr=generate]')
        pg.wait_for_timeout(400)
        out = pg.inner_text('#agOut')
        check('Adres önizlemesi 3210 yuva ve Model A örneği gösterir', '3210' in out and '001-A01-001-01' in out and '001-A01-002-01' in out, out[:400].replace('\n',' | '))
        pg.click('dialog [data-model=B]')
        pg.wait_for_timeout(300)
        check('Model B seçilince yüz kodları A01/A02 olur', 'A01 / A02' in pg.inner_text('#agOut'))
        pg.click('dialog [data-model=A]')
        pg.wait_for_timeout(300)
        pg.click('#agOk')
        pg.wait_for_timeout(400)
        check('Adresler oluşturulur (3210)', pg.evaluate('Object.keys(WDL.store.plan.addresses).length') == 3210)
        check('Minirack adreslerinde raf katı 11–13', pg.evaluate("[...new Set(Object.values(WDL.store.plan.addresses).filter(a=>a.aisleCode.startsWith('B')).map(a=>a.level))].sort().join(',')") == '11,12,13')
        rk = pg.evaluate("Object.values(WDL.store.plan.objects).find(o=>o.type==='rack' && o.faces.A.aisleId).id")
        before = pg.evaluate("id => Object.values(WDL.store.plan.addresses).filter(a=>a.rackId===id).map(a=>a.id+a.code).sort().join()", rk)
        pg.evaluate("id => WDL.store.exec(WDL.ops.updateProps(WDL.store.plan,[id],{x: WDL.store.plan.objects[id].x+0.3}))", rk)
        after = pg.evaluate("id => Object.values(WDL.store.plan.addresses).filter(a=>a.rackId===id).map(a=>a.id+a.code).sort().join()", rk)
        check('Raf taşınınca adres kimliği ve kodu değişmez', before == after and len(before) > 0)
        pg.evaluate('WDL.store.undo()')  # klavye kısayolları yalnız Depo Yerleşimi ekranında
        with pg.expect_download() as dl2:
            pg.click('[data-adr=export]')
        csv_path = dl2.value.path()
        csv_text = pathlib.Path(csv_path).read_text(encoding='utf-8-sig')
        check('Adres CSV dışa aktarılır', csv_text.startswith('adres;adres_kodu') and csv_text.count('\n') >= 3210)
        pg.click('[data-adr=clear]'); pg.click('[data-adr=clear]')
        pg.wait_for_timeout(200)
        check('Tüm adresler iki adımlı onayla silinir', pg.evaluate('Object.keys(WDL.store.plan.addresses).length') == 0)
        pg.click('[data-adr=import]')
        pg.click('#aiPick'); pg.wait_for_timeout(200)
        pg.set_input_files('#imFile', csv_path); pg.wait_for_timeout(600)
        check('Eşleştirme sihirbazı adres sütununu otomatik bulur', pg.is_enabled('#imOk') and 'satır aktarılmaya hazır' in pg.inner_text('#imMsg'), pg.inner_text('#imMsg'))
        pg.click('#imOk'); pg.wait_for_timeout(800)
        check('CSV içe aktarım 3210 adresi fiziksel yuvalarla eşleştirir', '3210' in pg.inner_text('#aiOut'), pg.inner_text('#aiOut')[:300])
        pg.click('#aiOk')
        pg.wait_for_timeout(400)
        check('İçe aktarılan adresler rafa bağlı', pg.evaluate("Object.values(WDL.store.plan.addresses).filter(a=>a.rackId && a.source==='imported').length") == 3210)
        pg.click('#mainNav [data-view=layout]')
        pg.evaluate("id => { WDL.store.setSelection([id]); WDL.panels.zoomToIds([id]); WDL.renderer.view.scale = 40; WDL.renderer.render(); }", rk)
        check('Yakın görünümde raflarda sıra numarası etiketleri çizilir', pg.eval_on_selector_all('#layerObjects .adr-label', 'e=>e.length') > 5)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'adres-etiketleri.png'))
        pg.evaluate("WDL.store.setSelection([]); WDL.renderer.fitSite()")

        # ---- Aşama 3: Kapasite ve stok ----
        pg.click('#mainNav [data-view=address]')
        pg.click('[data-adrtab=capacity]')
        check('Kapasite sekmesi hiyerarşiyi gösterir', 'Depo varsayılanı' in pg.inner_text('#view-module') and 'Minirack · raf katı 11' in pg.inner_text('#view-module'))
        cap0 = pg.evaluate('WDL.capacity.totals(WDL.store.plan).addressCapacity')
        pg.fill('tr[data-capkey="rackTypes:minirack"] input[data-cf=carriers]', '2')
        pg.click('[data-capsave="rackTypes:minirack"]')
        pg.wait_for_timeout(200)
        cap1 = pg.evaluate('WDL.capacity.totals(WDL.store.plan).addressCapacity')
        check('Raf tipi kapasitesi alt adreslere devrolur', cap1 == cap0 + 810, (cap0, cap1))
        pg.fill('#capCodes', '001-A01-001*'); pg.fill('#capC', '2')
        pg.click('[data-capaddr=set]'); pg.wait_for_timeout(150)
        check('Adres bazında istisna (önek*) uygulanır', pg.evaluate("Object.values(WDL.store.plan.addresses).filter(a=>a.capacity).length") == 5)
        pg.click('[data-adrtab=stock]')
        pg.fill('#synFill', '60')
        pg.click('[data-stk=synthetic]')
        pg.wait_for_timeout(500)
        n_car = pg.evaluate('Object.keys(WDL.store.stock.plan.carriers).length')
        check('Sentetik stok üretilir (~%60)', 1500 < n_car < 2400, n_car)
        txt = pg.inner_text('#view-module')
        check('Stok ekranı boş / sıfır stok / stoklu ayrımını gösterir', 'fiziksel boş adres' in txt and 'sıfır stok' in txt)
        pg.fill('#cId', '')
        pg.click('[data-stk=add]'); pg.wait_for_timeout(100)
        check('Palet kimliği boşken taşıyıcı eklenmez', 'zorunlu' in pg.inner_text('#view-module'))
        occupied = pg.evaluate("Object.values(WDL.store.stock.plan.carriers).find(c=>c.type==='pallet' && !c.addressCode.startsWith('001-A01-001')).addressCode")
        pg.fill('#cId', 'TEST-P1'); pg.fill('#cAddr', occupied); pg.fill('#cSku', 'SKU-00001'); pg.fill('#cQty', '5')
        pg.click('[data-stk=add]'); pg.wait_for_timeout(200)
        check('Dolu adrese ikinci palet → kapasite aşımı stok hatası', pg.evaluate("WDL.store.issues.some(i=>i.layer==='stock' && i.code==='CAPACITY_EXCEEDED')"))
        check('Stok hatası fiziksel plan onayını etkilemez', pg.evaluate("WDL.store.physicalIssues().filter(i=>i.severity==='error').length") == 0, pg.evaluate("WDL.store.physicalIssues().map(i=>i.code+': '+i.message).slice(0,3)"))
        pg.fill('#cId', 'TEST-P1')
        pg.click('[data-stk=add]'); pg.wait_for_timeout(100)
        check('Aynı palet kimliği ikinci kez eklenemez', 'zaten' in pg.inner_text('#view-module'))
        pg.click('[data-stk=undo]'); pg.wait_for_timeout(100)
        check('Stok geri al çalışır', not pg.evaluate("!!WDL.store.stock.plan.carriers['TEST-P1']"))
        with pg.expect_download() as dl3:
            pg.click('[data-stk=exportcsv]')
        st_csv = dl3.value.path()
        check('Stok CSV dışa aktarılır', pathlib.Path(st_csv).read_text(encoding='utf-8-sig').startswith('palet_id;tip;adres;sku;miktar'))
        pg.click('[data-stk=importcsv]')
        pg.click('#siPick'); pg.wait_for_timeout(200)
        pg.set_input_files('#imFile', st_csv); pg.wait_for_timeout(500)
        pg.click('#imOk'); pg.wait_for_timeout(500)
        check('Stok CSV içe aktarım önizlemesi taşıyıcıları sayar', str(n_car) in pg.inner_text('#siOut'), pg.inner_text('#siOut')[:200])
        pg.click('dialog [data-close]')
        pg.click('#mainNav [data-view=layout]')
        pg.click('#toolbar [data-toggle=occ]')
        pg.wait_for_timeout(200)
        check('Doluluk görünümü rafları renklendirir', pg.eval_on_selector_all('#layerObjects .o-rack rect.body[style*="fill:rgb"]', 'e=>e.length') > 5)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'doluluk.png'))
        pg.click('#toolbar [data-toggle=occ]')
        pg.keyboard.press('Control+s'); pg.evaluate('WDL.store.saveStockNow()'); pg.wait_for_timeout(500)
        pg.reload(); pg.wait_for_timeout(900)
        check('Sayfa yenilenince plan soyunun stok seti geri açılır', pg.evaluate('WDL.store.stock ? Object.keys(WDL.store.stock.plan.carriers).length : 0') == n_car)
        rk2 = pg.evaluate("Object.values(WDL.store.stock.plan.carriers).find(c=>c.addressId).addressId")
        pg.evaluate("WDL.store.exec(WDL.addressing.prepare(WDL.store.plan, WDL.addressing.generate(WDL.store.plan,{model:'B'}),'renumber').cmd)")
        check('Yeniden numaralandırmada stok bağı korunur ve kod eşitlenir', pg.evaluate("id => { const c = Object.values(WDL.store.stock.plan.carriers).find(c=>c.addressId===id); return c.addressCode === WDL.store.plan.addresses[id].code; }", rk2))
        pg.keyboard.press('Control+z')

        # ---- Aşama 4: Simülasyon ----
        pg.click('#mainNav [data-view=slotting]')
        pg.wait_for_timeout(500)
        check('Adresleme Simülasyonu ön koşulları listeler', 'Ön koşullar' in pg.inner_text('#view-module'))
        pg.fill('#soN', '300')
        pg.click('[data-sim=ordsyn]'); pg.wait_for_timeout(300)
        check('Sentetik sipariş seti üretilir', pg.evaluate('WDL.simViews.state.orderSet.lines.length') > 300)
        pg.click('[data-sim=slotrun]'); pg.wait_for_timeout(1500)
        txt = pg.inner_text('#view-module')
        check('ABC senaryosu üretilir (sınıf bazında mesafe karşılaştırması)', 'Sonuç (kaydedilmedi)' in txt and 'Hareketsiz' in txt, txt[-300:])
        check('Senaryo A sınıfı ortalama mesafeyi düşürür', pg.evaluate('(() => { const L = WDL.simViews.state.lastSlot; return L.res.stats.A.avgDist < L.current.A.avgDist; })()'))
        check('Senaryo gerçek stoğu değiştirmez', pg.evaluate("Object.values(WDL.store.stock.plan.carriers).every(c => !c.addressId || WDL.store.plan.addresses[c.addressId])") and pg.evaluate("Object.keys(WDL.store.stock.plan.carriers).length") == n_car)
        pg.click('[data-sim=slotsave]'); pg.wait_for_timeout(400)
        check('Senaryo kaydedilir', pg.evaluate('WDL.simViews.state.scenarios.length') == 1)
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        pg.select_option('#pkSrc', index=1)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1500)
        check('Toplama simülasyonu toplam yürüme mesafesini verir', 'toplam yürüme' in pg.inner_text('#view-module') and pg.evaluate('WDL.simViews.state.lastPick.res.totals.distance') > 0)
        pg.click('[data-route]'); pg.wait_for_timeout(400)
        check('Tur rotası planda çizilir', pg.eval_on_selector_all('#layerOverlay polyline', 'e=>e.length') == 1 and 'Rota:' in pg.inner_text('#hud'), (pg.eval_on_selector_all('#layerOverlay polyline', 'e=>e.length'), pg.evaluate('WDL.ui.activeView'), pg.evaluate('JSON.stringify(WDL.renderer.overlay.route && WDL.renderer.overlay.route.points.length)'), pg.inner_text('#hud')[-120:]))
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'toplama-rotasi.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        check('Esc rotayı temizler', pg.eval_on_selector_all('#layerOverlay polyline', 'e=>e.length') == 0)
        # ---- Görselleştirme + kaynak + toplama tipleri ----
        print('Görselleştirme ve kaynak parametreleri')
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        pg.click('[data-sim=ptpreset]'); pg.wait_for_timeout(300)
        check('Örnek toplama tipleri yüklenir (3 tip, düzenlenebilir tablo)', pg.evaluate('WDL.simViews.state.time.pickTypes.length') == 3 and pg.locator('[data-pt="0:label"]').count() == 1)
        pg.fill('[data-tm=pickers]', '2'); pg.dispatch_event('[data-tm=pickers]', 'change')
        pg.fill('[data-tm=obsLinesPerShift]', '150'); pg.dispatch_event('[data-tm=obsLinesPerShift]', 'change')
        pg.fill('[data-pt="2:batchSize"]', '6'); pg.dispatch_event('[data-pt="2:batchSize"]', 'change')
        check('Tip parametresi ve kaynak girdisi kaydedilir', pg.evaluate('WDL.simViews.state.time.pickTypes[2].batchSize') == 6 and pg.evaluate('WDL.simViews.state.time.pickers') == 2)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        ptx = pg.inner_text('#view-module')
        check('Sonuç tip kırılımını ve kaynak ihtiyacını gösterir', 'Toplama tipi kırılımı' in ptx and 'Kaynak ihtiyacı' in ptx and 'gereken toplamacı' in ptx and 'kapasite kullanımı' in ptx, ptx[:400])
        check('Minirack tipi kendi parti büyüklüğüyle tur oluşturur', pg.evaluate("(() => { const b = WDL.simViews.state.lastPick.res.totals.byType['pt-minirack']; return b && b.tours > 0 && b.orders / b.tours > 1.5; })()"))
        pg.click('[data-heat=lines]'); pg.wait_for_timeout(500)
        check('Isı haritası planda açılır (raf dolguları + lejant)', pg.is_visible('#heatLegend') and 'Sipariş satırı' in pg.inner_text('#heatLegend') and pg.evaluate("[...document.querySelectorAll('#layerObjects .o-rack .body')].some(e => (e.getAttribute('style')||'').includes('rgb('))"), (pg.inner_text('#heatLegend'), pg.evaluate("[...document.querySelectorAll('#layerObjects .o-rack .body')].map(e=>e.getAttribute('style')).slice(0,3)"), pg.evaluate('WDL.renderer.view.scale')))
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'isi-haritasi-raf.png'))
        pg.evaluate('(() => { const v = WDL.renderer.view; v.scale = 30; v.cx = 20; v.cy = 18; WDL.renderer.render(); })()'); pg.wait_for_timeout(200)
        check('Yakınlaşınca göz bazında ısı hücreleri çizilir', 'göz' in pg.inner_text('#heatLegend') and pg.eval_on_selector_all('#layerObjects .o-rack rect title', 'e=>e.length') > 20)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'isi-haritasi-goz.png'))
        rkv = pg.evaluate("Object.values(WDL.store.plan.objects).find(o=>o.type==='rack' && (WDL.store.addressIndex[o.id]||[]).length).id")
        pg.evaluate('id => WDL.store.setSelection([id])', rkv); pg.wait_for_timeout(200)
        pg.click('[data-act=rackview]'); pg.wait_for_timeout(300)
        check('Raf ön görünümü kat × göz ızgarasını gösterir', 'Raf ön görünümü' in pg.inner_text('#dlg') and pg.eval_on_selector_all('#dlg table.rv td[title]', 'e=>e.length') > 10)
        pg.select_option('#rvMode', 'heat'); pg.wait_for_timeout(150)
        check('Ön görünüm ısı haritası renklendirmesine geçer', 'Isı haritası' in pg.inner_text('#dlg'))
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'raf-on-gorunum.png'))
        pg.click('#dlg footer [data-close]'); pg.wait_for_timeout(150)
        pg.click('#heatClose'); pg.wait_for_timeout(150)
        check('Isı haritası lejanttan kapatılır', not pg.is_visible('#heatLegend') and pg.evaluate('WDL.renderer.overlay.heat') is None)
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        pg.click('[data-anim]'); pg.wait_for_timeout(300)
        check('Tur animasyonu denetimi açılır', pg.is_visible('#animCtl') and 'durak tamam' in pg.inner_text('#animCtl'))
        pg.select_option('#animCtl [data-an=rate]', '60')
        pg.click('#animCtl [data-an=play]'); pg.wait_for_timeout(700)
        check('Animasyon oynar (zaman ilerler, işaretçi çizilir)', pg.evaluate('WDL.anim.state.t') > 0 and pg.evaluate('!!WDL.renderer.overlay.anim'))
        pg.click('#animCtl [data-an=play]')
        pg.click('#animCtl [data-an=next]'); pg.wait_for_timeout(100)
        check('Sonraki durak düğmesi durağa atlar', 'Durakta' in pg.inner_text('#animCtl'), pg.inner_text('#animCtl'))
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'tur-animasyonu.png'))
        pg.click('#animCtl [data-an=close]'); pg.wait_for_timeout(100)
        check('Animasyon kapatılınca rota ve işaretçi temizlenir', not pg.is_visible('#animCtl') and pg.eval_on_selector_all('#layerOverlay polyline', 'e=>e.length') == 0)
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        # Toplama yolu
        pg.click('[data-sim=ppserp]'); pg.wait_for_timeout(300)
        check('Serpantin toplama yolu önerilir ve adres sırası hesaplanır', pg.input_value('#ppText').startswith('A01>, A02<') and 'adres yolda' in pg.inner_text('#view-module'))
        pg.click('[data-sim=ppshow]'); pg.wait_for_timeout(300)
        check('Toplama yolu planda çizilir', pg.eval_on_selector_all('#layerOverlay polyline', 'e=>e.length') == 1 and 'Toplama yolu' in pg.inner_text('#hud'))
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'toplama-yolu.png'))
        pg.keyboard.press('Escape')
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        pg.select_option('#pkStr', 'sequence'); pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        check('Toplama yolu sırası rota yöntemiyle simülasyon çalışır', 'Toplama yolu sırası' in pg.inner_text('#view-module') and pg.evaluate('WDL.simViews.state.lastPick.res.totals.found') > 0)
        pg.select_option('#pkStr', 'nearest'); pg.click('[data-sim=ppclear]'); pg.wait_for_timeout(200)
        check('Toplama yolu kaldırılır', pg.evaluate('WDL.simViews.state.pickPath') == '')
        # Bölgeler (R7.25)
        pg.click('[data-sim=znsug]'); pg.wait_for_timeout(300)
        check('Koridor harflerine göre bölge önerilir', pg.evaluate('WDL.simViews.state.time.zones.length') >= 2 and pg.locator('[data-zn="0:name"]').count() == 1)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(2000)
        check('Bölge × tip kırılımı sonuçta görünür', 'Bölge / toplama tipi kırılımı' in pg.inner_text('#view-module') and pg.evaluate("Object.keys(WDL.simViews.state.lastPick.res.totals.byGroup).some(k => k.indexOf('|') > 0)"))
        pg.select_option('[data-tm=split]', 'zone'); pg.wait_for_timeout(300)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(2000)
        check('Yalnız bölge modunda her bölge tek grup', pg.evaluate("Object.keys(WDL.simViews.state.lastPick.res.totals.byGroup).every(k => k.indexOf('|') < 0)") and pg.evaluate('WDL.simViews.state.lastPick.res.totals.split') == 'zone')
        pg.click('[data-sim=znclear]'); pg.wait_for_timeout(200)
        pg.click('[data-sim=ptclear]'); pg.wait_for_timeout(200)
        check('Toplama tipleri kaldırılır (tek tip)', pg.evaluate('WDL.simViews.state.time.pickTypes.length') == 0)
        pg.click('#mainNav [data-view=results]'); pg.wait_for_timeout(300)
        pg.click('[data-sim=cmprun]'); pg.wait_for_timeout(2000)
        ctext = pg.inner_text('#view-module')
        check('Karşılaştırma mevcut yerleşime göre fark gösterir', 'referans' in ctext and '%' in ctext, ctext[-300:])
        check('Slotting senaryosu toplama mesafesini kısaltır', pg.evaluate('(() => { const r = WDL.simViews.state.compare.rows; return r[1].t.distance < r[0].t.distance; })()'))
        pg.locator('.sbs').scroll_into_view_if_needed(); pg.wait_for_timeout(200)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'yan-yana.png'))
        check('Yan yana görünüm: iki plan aynı ölçekte, taşınan paletler okla', pg.eval_on_selector_all('.sbs svg', 'e=>e.length') == 2 and pg.eval_on_selector_all('.sbs svg line[marker-end]', 'e=>e.length') > 0 and 'Toplamacı / vardiya' in pg.inner_text('#view-module'))
        # ---- Analizler 1–9 ----
        print('Analizler')
        pg.click('#mainNav [data-view=slotting]'); pg.wait_for_timeout(300)
        pg.select_option('#slMode', 'improve'); pg.fill('#slIt', '3000'); pg.fill('#slLam', '1')
        pg.click('[data-sim=slotrun]'); pg.wait_for_timeout(3000)
        tx = pg.inner_text('#view-module')
        check('Slotting takas + birliktelik: hareket ve maliyet düşüşü raporlanır', 'takas + birliktelik' in tx and 'birlikte geçen ürünler' in tx and pg.evaluate('WDL.simViews.state.lastSlot.res.moves.length') > 0, tx[-400:])
        pg.evaluate("(() => { const s = WDL.simViews.state; s.slotMode = 'incremental'; s.lastSlot = null; WDL.simViews.api.saveCfg(); })()")
        pg.click('#mainNav [data-view=results]'); pg.wait_for_timeout(300)
        pg.evaluate("document.querySelectorAll('.labSt').forEach(x => x.checked = ['nearest','sshape'].includes(x.value))")
        pg.fill('#labBs', '1, 4'); pg.click('[data-lab=exprun]'); pg.wait_for_timeout(4000)
        ex = pg.evaluate('WDL.labViews.state.exp.res')
        check('1 Toplu deney: ızgara çalışır ve sıralanır', ex and len(ex['rows']) == pg.evaluate("document.querySelectorAll('.cmpSel:checked').length") * 2 * 3 and ex['rows'][0]['rank'] == 1, ex and len(ex['rows']))
        pg.click('[data-lab=sensrun]'); pg.wait_for_timeout(300)
        check('2 Hassasiyet: 8 parametre, karar sağlamlığı', pg.evaluate('WDL.labViews.state.sens.fields.length') == 8 and ('sağlam' in pg.inner_text('#view-module') or 'değişebilir' in pg.inner_text('#view-module')))
        if pg.locator('[data-lab=periodrun]').count():
            pg.click('[data-lab=periodrun]'); pg.wait_for_timeout(2500)
            check('3 Dönem sınaması: eğitim/sınama kazancı hesaplanır', pg.evaluate('!!WDL.labViews.state.period.res') and 'korunan kazanç' in pg.inner_text('#view-module'), pg.inner_text('#view-module')[-300:])
        else:
            check('3 Dönem sınaması: tarihsiz sette açıklama', 'tarih yok' in pg.inner_text('#view-module'))
        # Makale önerileri (14 Aralık 2026): kural kıyası (R8.8) ve birlikte sipariş kıyası (R6.18)
        pg.select_option('#rlA', '0'); pg.select_option('#rlB', '1'); pg.click('[data-lab=rulerun]'); pg.wait_for_timeout(5000)
        rr = pg.evaluate('WDL.labViews.state.rules.res')
        check('Kural kıyası: güven aralığı ve anlamlılık cümlesi', rr and rr['used'] >= 2 and rr['diff']['lo'] <= rr['diff']['mean'] <= rr['diff']['hi'] and ('Fark anlamlı' in pg.inner_text('#view-module')), rr and rr['used'])
        pg.click('[data-lab=affrun]'); pg.wait_for_timeout(6000)
        af = pg.evaluate('WDL.labViews.state.aff.res')
        check('Birlikte sipariş: mevcut, yalnız ABC, ABC + birliktelik ve en sık çiftler', af and [r['key'] for r in af['rows']] == ['current', 'abc', 'affinity'] and len(af['pairs']) > 0 and 'ABC + birlikte sipariş' in pg.inner_text('#view-module'))
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(400)
        pg.fill('#pkAge', '0.5'); pg.select_option('#pkBatching', 'similar'); pg.fill('#pkBatch', '4'); pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(2500)
        check('Sipariş yaşı ağırlığı: ayar kaydedilir, en çok bekleyen sipariş gösterilir', pg.evaluate('WDL.simViews.state.ageWeight') == 0.5 and 'en çok bekleyen sipariş' in pg.inner_text('#view-module'))
        pg.fill('#pkAge', '0'); pg.select_option('#pkBatching', 'sequential'); pg.fill('#pkBatch', '1'); pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        pg.click('[data-lab=reprun]'); pg.wait_for_timeout(300)
        check('4 İkmal: görev sayısı ve risk tablosu', pg.evaluate('WDL.labViews.state.rep.res.tasksPerDay') > 0 and 'ikmal görevi' in pg.inner_text('#view-module'))
        pg.fill('#labCp', '4'); pg.click('[data-lab=congrun]'); pg.wait_for_timeout(3000)
        check('5 Sıkışma: koridor çakışma tablosu', pg.evaluate('WDL.labViews.state.cong.res.rows.length') > 0 and 'koridor çakışması' in pg.inner_text('#view-module'))
        jn = pg.evaluate('WDL.labViews.state.cong.res.jain')
        check('5 Sıkışma: Jain yük adaleti 1/kişi ile 1 arasında', jn is not None and 0.25 - 1e-9 <= jn <= 1 + 1e-9 and 'yük adaleti' in pg.inner_text('#view-module'), jn)
        with pg.expect_download() as dle: pg.click('[data-lab=eventlog]')
        evt = open(dle.value.path(), encoding='utf-8-sig').read().splitlines()
        check('5 Olay günlüğü: vaka/etkinlik/kaynak/zaman sütunları, olay satırları', evt[0].startswith('case_id;activity;resource;start_timestamp;end_timestamp') and len(evt) > 10 and 'Toplama durağı' in '\n'.join(evt[:50]), evt[:2])
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        pg.click('[data-lab=shiftrun]'); pg.wait_for_timeout(300)
        check('6 Vardiya akışı: saatlik grafik ve kesim birikimi', pg.evaluate('WDL.labViews.state.shift.res.rows.length') == 24 and pg.eval_on_selector_all('svg[aria-label="Saatlik akış"] rect', 'e=>e.length') == 48)
        pg.click('[data-lab=calsyn]'); pg.wait_for_timeout(1500)
        pg.click('[data-lab=calrun2]'); pg.wait_for_timeout(2500)
        cal = pg.evaluate('WDL.labViews.state.calib.res')
        # Sentetik gerçek: hız 1,1 · durak 9 · satır 14. Çoğu durakta tek satır olduğunda durak ve satır ayrı ayrı bulunamaz (R16.6); toplamları (23 sn) bulunur.
        check('7 Kalibrasyon: sentetik kayıttan hız ile durak + satır süresi geri bulunur', cal and abs(cal['speedMps'] - 1.1) < 0.25 and abs(cal['stopPlusLineSec'] - 23) < 3 and cal['r2'] > 0.7 and (cal['stopLineTogether'] or abs(cal['perLineSec'] - 14) < 4), cal)
        if cal and cal['stopLineTogether']:
            check('7b Kalibrasyon: ayrıştırılamayan süreler için uyarı gösterilir', 'ayrı ayrı güvenilir değil' in pg.inner_text('#view-module'))
        sp0 = pg.evaluate('WDL.simViews.state.time.perLineSec')
        pg.click('[data-lab=calapply]'); pg.wait_for_timeout(300)
        check('7 Kalibrasyon önerisi yalnız "uygula" ile parametreye yazılır', pg.evaluate('WDL.simViews.state.time.perLineSec') == round(cal['perLineSec'], 1) and sp0 != pg.evaluate('WDL.simViews.state.time.perLineSec'))
        pg.click('[data-sim=timedef]'); pg.wait_for_timeout(200)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        with pg.expect_download() as dl1: pg.click('[data-lab=prlabels]')
        lab = pathlib.Path(dl1.value.path()).read_text(encoding='utf-8')
        check('9 Adres etiketleri HTML indirilir', lab.startswith('<!DOCTYPE html>') and 'Adres etiketleri' in lab)
        with pg.expect_download() as dl2: pg.click('[data-lab=prpick]')
        check('9 Toplama listesi HTML indirilir', 'Toplama listesi' in pathlib.Path(dl2.value.path()).read_text(encoding='utf-8'))
        if not pg.is_disabled('[data-lab=prwork]'):
            with pg.expect_download() as dl3: pg.click('[data-lab=prwork]')
            check('9 Hareket iş emri HTML indirilir', 'Hareket iş emri' in pathlib.Path(dl3.value.path()).read_text(encoding='utf-8'))
        pg.click('#mainNav [data-view=results]'); pg.wait_for_timeout(300)
        pg.click('[data-sim=cmprun]'); pg.wait_for_timeout(2500)
        # ---- Öncelik listesi 1–5 ----
        print('Öncelik listesi')
        pg.click('[data-lab=finrun]'); pg.wait_for_timeout(400)
        check('Yatırım: saatlik maliyet girilmeden hesaplanmaz', pg.evaluate('WDL.simViews.state.time.hourlyCost') is None and pg.evaluate('WDL.labViews.state.fin.res') is None)
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(400)
        pg.fill('[data-tm=hourlyCost]', '250'); pg.dispatch_event('[data-tm=hourlyCost]', 'change'); pg.wait_for_timeout(200)
        pg.click('#mainNav [data-view=results]'); pg.wait_for_timeout(300)
        pg.click('[data-sim=cmprun]'); pg.wait_for_timeout(2500)
        pg.click('[data-lab=finrun]'); pg.wait_for_timeout(400)
        fin = pg.evaluate('WDL.labViews.state.fin.res')
        check('Yatırım: NPV, geri ödeme ve yıllık nakit tablosu', fin and len(fin['rows']) == 6 and 'net bugünkü değer' in pg.inner_text('#view-module'))
        check('Büyüme: yıl yıl toplamacı ve depolama doluluğu', pg.evaluate('WDL.labViews.state.fin.gr.rows.length') == 6 and 'Depolama' in pg.inner_text('#view-module'))
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(400)
        pg.click('[data-lab=calsyn]'); pg.wait_for_timeout(1500); pg.click('[data-lab=calrun2]'); pg.wait_for_timeout(2500)
        tx = pg.inner_text('#view-module')
        check('Kalibrasyon doğrulaması: mevcut / öğrenme / ayrılmış sınama hataları', 'ayrılmış sınama turları' in tx and 'Mevcut parametreler' in tx)
        pg.click('[data-lab=calapply]'); pg.wait_for_timeout(300)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        check('Model güveni rozeti: sentetik kalibrasyon gerçek doğrulama sayılmaz', 'Sentetik kayıtla denendi' in pg.inner_text('#view-module'))
        pg.fill('[data-tm=capWeightKg]', '80'); pg.dispatch_event('[data-tm=capWeightKg]', 'change'); pg.wait_for_timeout(200)
        pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1800)
        check('Araç kapasitesi: ek turlar raporlanır', 'Araç kapasitesi nedeniyle' in pg.inner_text('#view-module') and pg.evaluate('WDL.simViews.state.lastPick.res.totals.capSplits') > 0)
        pg.fill('[data-tm=capWeightKg]', ''); pg.dispatch_event('[data-tm=capWeightKg]', 'change'); pg.click('[data-sim=timedef]'); pg.wait_for_timeout(200)
        pg.click('#mainNav [data-view=inbound]'); pg.wait_for_timeout(500)
        pg.click('[data-flb=inbsyn]'); pg.wait_for_timeout(400); pg.click('[data-flb=inbrun]'); pg.wait_for_timeout(1500)
        ib = pg.evaluate('WDL.flowViews.state.inb.res')
        check('Mal kabul: kapı kuyruğu ve yerleştirme sonucu', ib and ib['pallets'] > 0 and ib['putaway'] + ib['noSpace'] == ib['pallets'] and 'yerleştirilen palet' in pg.inner_text('#view-module'), ib and {k: ib[k] for k in ('pallets','putaway','noSpace')})
        pg.click('#mainNav [data-view=outbound]'); pg.wait_for_timeout(500)
        pg.click('[data-flb=outrun]'); pg.wait_for_timeout(600)
        ob = pg.evaluate('WDL.flowViews.state.out.res')
        check('Sevkiyat: dalga tablosu, alan zirvesi ve gecikme', ob and len(ob['waves']) == 4 and 'sevkiyat alanı zirvesi' in pg.inner_text('#view-module'))
        ot = pg.inner_text('#view-module')
        check('Sevkiyat R20.7: en uzun bekleme (dalga) ve geciken sipariş sayısı ekranda, hesapla aynı', ob and 'en uzun bekleme (dalga; sınır k = 2)' in ot and 'geciken sipariş' in ot and pg.inner_text('[data-ob=maxWait]') == str(ob['maxWait']) and pg.inner_text('[data-ob=lateOrders]') == str(ob['lateOrders']), ob and {k: ob[k] for k in ('maxWait', 'lateOrders', 'forcedOverOrders')})
        # Kapasite yetmeyince açık uyarı: küçük kapasite + k = 1 → zorunlu seçim kapasiteyi aşar
        pg.fill('[data-fl="out.waveCap"]', '2'); pg.fill('[data-fl="out.maxWait"]', '1'); pg.click('[data-flb=outrun]'); pg.wait_for_timeout(600)
        ob = pg.evaluate('WDL.flowViews.state.out.res'); ot = pg.inner_text('#view-module')
        check('Sevkiyat R20.6–R20.7: kapasite yetmeyince "Kapasite yetmedi" uyarısı; kimse k dalgadan çok beklemez', ob and ob['forcedOverOrders'] > 0 and 'Kapasite yetmedi' in ot and 'zorunlu seçildi' in ot and ob['maxWait'] <= 1 and pg.locator('[data-ob=overcap]').count() == 1, ob and {k: ob[k] for k in ('maxWait', 'forcedOverOrders', 'overPallets')})
        pg.fill('[data-fl="out.maxWait"]', '1.5'); pg.click('[data-flb=outrun]'); pg.wait_for_timeout(400)
        check('Sevkiyat: k tam sayı değilse hata yazar, sonuç kalmaz', 'tam sayı olmalı' in pg.inner_text('#view-module') and pg.evaluate('WDL.flowViews.state.out.res') is None)
        pg.fill('[data-fl="out.waveCap"]', ''); pg.fill('[data-fl="out.maxWait"]', '2'); pg.click('[data-flb=outrun]'); pg.wait_for_timeout(600)
        pg.click('#mainNav [data-view=overview]'); pg.wait_for_timeout(900)
        dt = pg.inner_text('#view-overview')
        check('Yönetim panosu: göstergeler ve eğilim', 'Yönetim panosu' in dt and 'Sipariş başı süre' in dt and 'Eğilim' in dt, dt[-400:])
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'yonetim-panosu.png'), full_page=True)
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300); pg.click('[data-sim=pickrun]'); pg.wait_for_timeout(1500)
        pg.click('#mainNav [data-view=results]'); pg.wait_for_timeout(300); pg.click('[data-sim=cmprun]'); pg.wait_for_timeout(2500)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'karsilastirma.png'))
        ctext2 = pg.inner_text('#view-module')
        check('Karşılaştırma süre ve maliyet gösterir (kişi-saat, TL)', 'Kişi-saat' in ctext2 and 'TL' in ctext2)
        with pg.expect_download() as dlr:
            pg.click('[data-sim=report]')
        rep = pathlib.Path(dlr.value.path()).read_text(encoding='utf-8')
        check('Karar raporu (HTML) indirilir: özet, plan görseli, varsayımlar', 'Karar raporu' in rep and '<svg' in rep and 'Varsayımlar' in rep and 'kalibre edilmedi' in rep)
        # Artımlı slotting + hareket listesi
        pg.click('#mainNav [data-view=slotting]'); pg.wait_for_timeout(300)
        check('Varsayılan yöntem artımlı slotting', pg.input_value('#slMode') == 'incremental')
        pg.fill('#slN', '25'); pg.click('[data-sim=slotrun]'); pg.wait_for_timeout(1800)
        stx = pg.inner_text('#view-module')
        check('Artımlı slotting en fazla N hareket önerir ve geri dönüş süresini verir', pg.evaluate('WDL.simViews.state.lastSlot.res.moves.length') <= 25 and 'geri dönüş' in stx and 'Hareket listesi' in stx)
        with pg.expect_download() as dlm:
            pg.click('[data-sim=movesexp]')
        check('Hareket listesi CSV indirilir', pathlib.Path(dlm.value.path()).read_text(encoding='utf-8-sig').startswith('sira;tasiyici;sku'))
        pg.click('[data-sim=slotsave]'); pg.wait_for_timeout(400)
        check('Kayıtlı senaryo "güncel" görünür', 'güncel' in pg.inner_text('#view-module') and 'güncel değil' not in pg.inner_text('#view-module'))
        rk3 = pg.evaluate("Object.values(WDL.store.plan.objects).find(o=>o.type==='rack').id")
        pg.evaluate("id => WDL.store.exec(WDL.ops.updateProps(WDL.store.plan,[id],{x: WDL.store.plan.objects[id].x + 0.01}))", rk3)
        pg.click('#mainNav [data-view=slotting]'); pg.wait_for_timeout(300)
        check('Plan değişince senaryo "güncel değil" uyarısı alır', 'güncel değil: fiziksel yerleşim değişti' in pg.inner_text('#view-module'))
        pg.evaluate('WDL.store.undo()')
        # Kalibrasyon
        pg.click('#mainNav [data-view=picking]'); pg.wait_for_timeout(300)
        codes3 = pg.evaluate("Object.values(WDL.store.plan.addresses).filter(a=>a.aisleCode==='A03').slice(0,3).map(a=>a.code).join(', ')")
        pg.fill('#clCodes', codes3); pg.fill('#clM', '150')
        pg.click('[data-sim=calrun]'); pg.wait_for_timeout(300)
        check('Kalibrasyon model mesafesini ve sapmayı gösterir', 'sapma' in pg.inner_text('#view-module'))
        pg.click('[data-sim=calapply]'); pg.wait_for_timeout(200)
        check('Kalibrasyon katsayısı süre parametresine yazılır', pg.evaluate('WDL.simViews.state.time.distanceFactor') != 1)
        # Süre parametresi değişimi sonucu etkiler
        pg.select_option('[data-tm=profile]', 'forklift'); pg.wait_for_timeout(200)
        check('Ekipman profili seçilebilir', pg.evaluate('WDL.simViews.state.time.profile') == 'forklift')
        # Excel sipariş içe aktarımı (sihirbaz)
        pg.click('[data-sim=ordimp]'); pg.wait_for_timeout(200)
        pg.set_input_files('#imFile', str(ROOT / 'tests' / 'fixtures' / 'siparis-ornek.xlsx')); pg.wait_for_timeout(600)
        check('Excel dosyası okunur, sayfalar listelenir, sütunlar otomatik eşleşir', pg.inner_text('#imSheet').count('Siparişler') == 1 and pg.is_enabled('#imOk'), pg.inner_text('#imMsg'))
        pg.click('#imOk'); pg.wait_for_timeout(400)
        # Türkçe Excel'in "CSV (virgülle ayrılmış)" kaydı Windows-1254'tür; UTF-8 sanılırsa Ş/ı/ğ sessizce bozulur (hata defteri 5)
        pg.click('[data-sim=ordimp]'); pg.wait_for_timeout(200)
        pg.set_input_files('#imFile', files=[{'name': 'excel-1254.csv', 'mimeType': 'text/csv', 'buffer': 'Sipariş No;Ürün Kodu;Miktar\nŞ-01;IĞDIR-ÇAY;2\n'.encode('cp1254')}]); pg.wait_for_timeout(400)
        check('Türkçe Excel CSV\'si (Windows-1254) önizlemede bozulmadan okunur', 'IĞDIR-ÇAY' in pg.inner_text('#imPrev') and '\ufffd' not in pg.inner_text('#imPrev'), pg.inner_text('#imPrev')[:120])
        pg.set_input_files('#imFile', files=[{'name': 'bos.csv', 'mimeType': 'text/csv', 'buffer': b''}]); pg.wait_for_timeout(300)
        check('Boş CSV "dosya boş" der, ekranda program hatası (undefined) kalmaz', 'boş' in pg.inner_text('#imMsg') and 'undefined' not in pg.inner_text('#dlgImport') and not pg.is_enabled('#imOk'), pg.inner_text('#imMsg'))
        pg.click('#dlgImport [data-x]'); pg.wait_for_timeout(150)
        pg.click('[data-sim=ordimp]'); pg.wait_for_timeout(200)
        pg.set_input_files('#imFile', str(ROOT / 'tests' / 'fixtures' / 'siparis-ornek.xlsx')); pg.wait_for_timeout(600)
        pg.click('#imOk'); pg.wait_for_timeout(400)
        check('Excel siparişleri yüklenir (tarihler çevrilir)', pg.evaluate('WDL.simViews.state.orderSet.lines.length') == 2 and pg.evaluate('WDL.simViews.state.orderSet.lines[0].date') == '2026-01-05')
        # Adres kural profilleri
        pg.click('#mainNav [data-view=address]'); pg.click('[data-adrtab=profiles]'); pg.wait_for_timeout(200)
        pg.fill('#pfName', 'Palet bölgesi'); pg.fill('#pfAisles', 'A01..A08'); pg.click('[data-pf=save]'); pg.wait_for_timeout(200)
        pg.fill('#pfName', 'Minirack'); pg.fill('#pfAisles', 'B*'); pg.select_option('#pfModel', 'B'); pg.click('[data-pf=save]'); pg.wait_for_timeout(200)
        check('İki kural profili tanımlanır', pg.evaluate('WDL.store.plan.addressProfiles.length') == 2)
        pg.fill('#pfName', 'Çakışan'); pg.fill('#pfAisles', 'A01'); pg.click('[data-pf=save]'); pg.wait_for_timeout(200)
        check('Bir koridor iki profile eklenemez', pg.evaluate('WDL.store.plan.addressProfiles.length') == 2 and 'iki profilde' in pg.inner_text('#view-module'))
        pg.click('[data-pf=generate]'); pg.wait_for_timeout(500)
        check('Adres oluşturma profillere göre çalışır', pg.input_value('dialog select[name=scope]') == 'profiles' and 'Minirack' in pg.inner_text('#agOut'))
        pg.click('dialog [data-close]')
        # Veri atölyesi
        pg.click('#mainNav [data-view=data]'); pg.wait_for_timeout(300)
        pg.fill('#dlS_sku', 'TEST-SKU'); pg.fill('#dlS_ad', 'Deneme'); pg.fill('#dlS_agirlik_kg', '2.5')
        pg.click('[data-dl=skuadd]'); pg.wait_for_timeout(200)
        check('Veri atölyesinde SKU elle eklenir', pg.evaluate("!!WDL.store.stock.plan.skus['TEST-SKU'] && WDL.store.stock.plan.skus['TEST-SKU'].weightKg === 2.5"))
        pg.click('[data-dl-tab=ord]'); pg.wait_for_timeout(300)
        n_ord = pg.evaluate('WDL.simViews.state.orderSet.lines.length')
        pg.fill('#dlO_no', 'EL-1'); pg.fill('#dlO_sku', 'TEST-SKU'); pg.fill('#dlO_qty', '4')
        pg.click('[data-dl=ordadd]'); pg.wait_for_timeout(300)
        check('Veri atölyesinde sipariş satırı elle eklenir', pg.evaluate('WDL.simViews.state.orderSet.lines.length') == n_ord + 1)
        # Tam yedek
        with pg.expect_download() as dlw:
            pg.click('[data-act=wsexp]')
        ws = json.loads(pathlib.Path(dlw.value.path()).read_text(encoding='utf-8'))
        check('Tam yedek tüm kayıt türlerini içerir', ws['format'] == 'wdl-workspace-bundle' and len(ws['plans']) >= 1 and len(ws['stock']) >= 1 and len(ws['orders']) >= 1 and len(ws['scenarios']) >= 1)
        res = pg.evaluate("t => WDL.workspace.importAll(JSON.parse(t), 'merge')", json.dumps(ws))
        check('Tam yedek birleştir modunda mevcutları korur', res['added'] == 0 and res['skipped'] > 0, res)
        # Plan altlığı + ölçüm
        pg.click('#mainNav [data-view=layout]'); pg.wait_for_timeout(200)
        pg.click('#toolbar [data-act=underlay]'); pg.wait_for_timeout(200)
        pg.set_input_files('#ulFile', str(ROOT / 'tests' / 'fixtures' / 'altlik.png')); pg.wait_for_timeout(800)
        check('Altlık görseli plana eklenir ve çizilir', pg.evaluate('!!WDL.store.plan.underlay') and pg.eval_on_selector_all('#layerGrid image', 'e=>e.length') == 1)
        pg.click('#toolbar [data-tool=measure]')
        p1 = pg.evaluate('WDL.renderer.worldToScreen({x: 10, y: 45})'); p2 = pg.evaluate('WDL.renderer.worldToScreen({x: 30, y: 45})')
        pg.mouse.click(p1['x'], p1['y']); pg.mouse.click(p2['x'], p2['y']); pg.wait_for_timeout(200)
        L = pg.evaluate('WDL.interaction.state.lastMeasure.length')
        check('Ölçüm aracı iki nokta arası mesafeyi verir', abs(L - 20) < 0.3 and 'Ölçüm' in pg.inner_text('#hud'), L)
        w0 = pg.evaluate('WDL.store.plan.underlay.widthM')
        pg.click('#toolbar [data-act=underlay]'); pg.wait_for_timeout(200)
        pg.fill('#ulReal', str(round(L * 2, 4))); pg.click('#ulScale'); pg.wait_for_timeout(300)
        check('Ölçümden ölçekleme altlığı gerçek uzunluğa göre büyütür', abs(pg.evaluate('WDL.store.plan.underlay.widthM') / w0 - 2) < 0.01)
        pg.keyboard.press('Escape')

        # Yeni plan + şablon
        pg.evaluate('WDL.dialogs.newPlan()')
        pg.fill('dialog input[name=width]', '70')
        pg.fill('dialog input[name=depth]', '45')
        pg.click('#npOk')
        pg.wait_for_timeout(500)
        check('Yeni plan çevre duvarlarıyla oluşur', obj_count(pg) == 4, obj_count(pg))
        pg.click('#toolbar [data-act=template]')
        pg.wait_for_timeout(300)
        check('Şablon önizlemesi çizilir', pg.eval_on_selector_all('dialog .preview svg polygon', 'e => e.length') > 10)
        pg.fill('dialog input[name=codeStart]', 'A1')
        pg.fill('dialog input[name=codeEnd]', 'A10')
        pg.wait_for_timeout(300)
        check('A1–A10 aralığı 10 koridor olarak bildirilir', '10 koridor' in pg.inner_text('#codeCount'))
        pg.fill('dialog input[name=codeEnd]', 'A4')
        pg.fill('dialog input[name=originX]', '2')
        pg.fill('dialog input[name=originY]', '2')
        pg.wait_for_timeout(300)
        stats = pg.inner_text('#tplStats')
        check('Önizleme sayıları gösterir (8 raf, 4 koridor)', '8 raf' in stats and '4 koridor' in stats, stats)
        pg.click('#tplCreate')
        pg.wait_for_timeout(300)
        n_after = obj_count(pg)
        check('Şablon nesneleri oluşturur (4 duvar + 8 raf + 6 koridor)', n_after == 18, n_after)
        check('Şablon sonrası doğrulama temiz', pg.evaluate('WDL.store.issues.length') == 0, pg.evaluate('WDL.store.issues.map(i=>i.code)'))
        pg.click('#toolbar [data-act=undo]')
        check('Toplu oluşturma tek adımda geri alınır', obj_count(pg) == 4)
        pg.click('#toolbar [data-act=redo]')
        check('Toplu oluşturma yinelenir', obj_count(pg) == 18)

        # Adres biçimi (plan ayarları) ve raf tipi
        pg.click('#toolbar [data-act=settings]')
        pg.wait_for_timeout(150)
        check('Plan ayarlarında örnek adres 001-A01-500-01', pg.inner_text('#afPreview') == '001-A01-500-01', pg.inner_text('#afPreview'))
        pg.fill('dialog input[name=wAisle]', '4')
        pg.fill('dialog input[name=afSite]', '002')
        check('Hane değişince örnek adres güncellenir', pg.inner_text('#afPreview') == '002-A001-500-01', pg.inner_text('#afPreview'))
        pg.fill('dialog input[name=wAisle]', '3')
        pg.fill('dialog input[name=afSite]', '001')
        pg.click('dialog [data-close]')
        rk = find_obj(pg, "o => o.type === 'rack'")
        pg.evaluate('id => WDL.store.setSelection([id])', rk)
        pg.click('#tabs [data-tab=props]')
        pg.select_option('#tab-props select[data-key=rackType]', 'minirack')
        pg.wait_for_timeout(100)
        check('Raf tipi minirack olunca palet alanı başına 3 adres', pg.evaluate('id=>WDL.store.plan.objects[id].slotsPerPosition', rk) == 3)
        pg.keyboard.press('Escape')
        pg.click('#toolbar [data-act=undo]')
        pg.evaluate('WDL.store.setSelection([])')

        # Tıklayarak yerleştirme + sayısal düzenleme
        pg.click('#toolbar [data-place=rack]')
        check('Mod göstergesi yerleştirme modunu gösterir', 'Yerleştir' in pg.inner_text('#hud'))
        pt = pg.evaluate('WDL.renderer.worldToScreen({x: 55, y: 30})')
        pg.mouse.click(pt['x'], pt['y'])
        pg.wait_for_timeout(200)
        new_id = pg.evaluate('WDL.store.selection[0]')
        check('Tıklama ile raf yerleşir ve seçilir', obj_count(pg) == 19 and new_id and pg.evaluate('id=>WDL.store.plan.objects[id].type', new_id) == 'rack')
        check('Yerleştirme sonrası seçim moduna dönülür', pg.evaluate('WDL.interaction.state.mode') == 'select')
        pg.fill('#tab-props input[data-key=length]', '0')
        pg.press('#tab-props input[data-key=length]', 'Enter')
        pg.wait_for_timeout(100)
        check('Sıfır uzunluk reddedilir ve alan hata gösterir', pg.is_visible('#tab-props .field .err') and pg.evaluate('id=>WDL.store.plan.objects[id].length', new_id) > 0)
        pg.fill('#tab-props input[data-key=length]', '8')
        pg.press('#tab-props input[data-key=length]', 'Enter')
        pg.wait_for_timeout(100)
        check('Sayısal uzunluk değişikliği uygulanır', pg.evaluate('id=>WDL.store.plan.objects[id].length', new_id) == 8)
        pg.fill('#tab-props input[data-key=rotation]', '90')
        pg.press('#tab-props input[data-key=rotation]', 'Enter')
        check('Dönüş açısı sayısal girilir', pg.evaluate('id=>WDL.store.plan.objects[id].rotation', new_id) == 90)

        # Boyutlandırma tutamacı
        handle = pg.query_selector('#layerOverlay [data-handle="1,0"]')
        hb = handle.bounding_box()
        pg.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2)
        pg.mouse.down()
        scale = pg.evaluate('WDL.renderer.view.scale')
        pg.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2 + 2 * scale, steps=5)  # 90° döndürülmüş: yerel +X = ekranda aşağı
        pg.mouse.up()
        pg.wait_for_timeout(100)
        check('Tutamaçla boyutlandırma uzunluğu değiştirir', abs(pg.evaluate('id=>WDL.store.plan.objects[id].length', new_id) - 10) < 0.6, pg.evaluate('id=>WDL.store.plan.objects[id].length', new_id))

        # Çoğalt, sil, geri al bildirimi
        pg.keyboard.press('Control+d')
        pg.wait_for_timeout(100)
        dup = pg.evaluate('WDL.store.selection[0]')
        check('Ctrl+D yeni kimlikle çoğaltır', obj_count(pg) == 20 and dup != new_id)
        pg.keyboard.press('Delete')
        pg.wait_for_timeout(100)
        check('Delete seçileni siler', obj_count(pg) == 19)
        pg.click('.toast [data-undo]')
        check('Bildirimdeki "Geri al" silmeyi geri alır', obj_count(pg) == 20)

        # Alan seçimi (marquee)
        a = pg.evaluate('WDL.renderer.worldToScreen({x: 1, y: 1})')
        b = pg.evaluate('WDL.renderer.worldToScreen({x: 30, y: 20})')
        pg.keyboard.press('Escape')
        pg.mouse.move(a['x'], a['y'] - 0)
        # Boş bir noktadan başlamak için plan dışından başla
        start = pg.evaluate('WDL.renderer.worldToScreen({x: -0.5, y: -1.5})')
        pg.mouse.move(start['x'], start['y'])
        pg.mouse.down()
        pg.mouse.move(b['x'], b['y'], steps=6)
        pg.mouse.up()
        check('Boş alanda sürükleme ile çoklu seçim', len(pg.evaluate('WDL.store.selection')) > 3, len(pg.evaluate('WDL.store.selection')))

        # Geçmiş paneli: geçmiş adıma dönüp dallanma
        pg.click('#tabs [data-tab=history]')
        nodes_before = pg.evaluate('Object.keys(WDL.store.state.history.nodes).length')
        check('İşlem adımları listelenir', pg.eval_on_selector_all('#tab-history li', 'e=>e.length') == nodes_before)
        tpl_node = pg.evaluate("Object.values(WDL.store.state.history.nodes).find(n => n.label.startsWith('Şablon')).id")
        pg.click('#tab-history li[data-node="%s"]' % tpl_node)
        pg.wait_for_timeout(100)
        check('Geçmişteki adıma tıklayınca plan o hale döner', obj_count(pg) == 18, obj_count(pg))
        pg.evaluate("WDL.store.setSelection([]); WDL.interaction.setMode('place','column')")
        pt = pg.evaluate('WDL.renderer.worldToScreen({x: 60, y: 40})')
        pg.mouse.click(pt['x'], pt['y'])
        pg.wait_for_timeout(100)
        check('Geçmiş adımdan devam yeni dal açar, eski adımlar silinmez',
              pg.evaluate('Object.keys(WDL.store.state.history.nodes).length') == nodes_before + 1 and pg.eval_on_selector_all('#tab-history .branch', 'e=>e.length') >= 1)

        # Kalıcılık
        pg.keyboard.press('Control+s')
        pg.wait_for_timeout(400)
        count, hist = obj_count(pg), pg.evaluate('Object.keys(WDL.store.state.history.nodes).length')
        pg.reload()
        pg.wait_for_timeout(700)
        check('Sayfa yenilenince plan geri açılır', obj_count(pg) == count, (count, obj_count(pg)))
        check('İşlem geçmişi kapatıp açınca korunur', pg.evaluate('Object.keys(WDL.store.state.history.nodes).length') == hist)

        # JSON dışa/içe aktarma
        with pg.expect_download() as dl:
            pg.click('#toolbar [data-act=export]')
        path = dl.value.path()
        bundle = json.loads(pathlib.Path(path).read_text(encoding='utf-8'))
        check('JSON yedek indirilir (wdl-plan-bundle)', bundle.get('format') == 'wdl-plan-bundle' and len(bundle['plan']['objects']) == count)
        pg.click('#mainNav [data-view=data]')
        pg.set_input_files('#fileInput', path)
        pg.wait_for_timeout(700)
        check('JSON yedek geri yüklenir (aynı kimlik → yeni kopya)', obj_count(pg) == count and pg.evaluate('WDL.store.plan.id') != bundle['plan']['id'])
        # Tur 2 (19 Aralık 2026): kötü niyetli plan yedeği. Alan alt türü, nesne kimliği ve adres konumu SVG'ye
        # kaçışlanmadan yazılıyordu: sınıf/özellikten çıkıp öğe ve satır içi olay işleyicisi oluşuyordu.
        onceki_plan = pg.evaluate('WDL.store.plan.id')
        kotu = json.loads(json.dumps(bundle))
        YUK = '"><b class="xss">X</b><g onmouseover="window.__x=1" '
        objs = kotu['plan']['objects']
        tas = next(o for o in objs.values() if o['type'] in ('column', 'rack'))
        alan = json.loads(json.dumps(tas)); alan.update(type='area', id='alan-kotu', subtype='receiving' + YUK, length=6, width=4); objs[alan['id']] = alan
        kolon = json.loads(json.dumps(tas)); kolon['id'] = 'k' + YUK; objs[kolon['id']] = kolon
        for adr in list(kotu['plan'].get('addresses', {}).values())[:50]: adr['position'] = '<b class="xss">1</b>'
        kotu['plan']['id'] = 'kotu-plan'
        kp = os.path.join(tempfile.mkdtemp(), 'kotu.json'); pathlib.Path(kp).write_text(json.dumps(kotu), encoding='utf-8')
        pg.set_input_files('#fileInput', kp); pg.wait_for_timeout(800)
        pg.click('#mainNav [data-view=layout]'); pg.wait_for_timeout(300)
        pg.evaluate('WDL.renderer.fitSite && WDL.renderer.fitSite()'); pg.wait_for_timeout(300)
        olay = pg.evaluate("[...document.querySelectorAll('b.xss')].length + [...document.querySelectorAll('#layerObjects *')].filter(e => [...e.attributes].some(a => a.name.startsWith('on'))).length")
        check('Kötü niyetli plan yedeği: alt tür, kimlik ve adres konumu çizimde öğe/olay işleyicisi oluşturmaz', pg.evaluate('WDL.store.plan.id') != bundle['plan']['id'] and olay == 0, olay)
        pg.evaluate('id => WDL.ui.openPlan(id)', onceki_plan); pg.wait_for_timeout(800)
        pg.click('#mainNav [data-view=data]'); pg.wait_for_timeout(200)
        # 8 Sürüm farkı: geri yüklenen kopyayı değiştirip kaydet, orijinalle karşılaştır
        pg.evaluate('''() => { const o = Object.values(WDL.store.plan.objects).find(x => x.type === 'column'); WDL.store.exec(WDL.ops.updateProps(WDL.store.plan, [o.id], { x: o.x + 2 })); return WDL.store.saveNow(); }''')
        pg.wait_for_timeout(500)
        pg.click('#mainNav [data-view=layout]'); pg.wait_for_timeout(200); pg.click('#mainNav [data-view=data]'); pg.wait_for_timeout(300)
        pg.click('#diffLab [data-df=refresh]'); pg.wait_for_timeout(500)
        orig = bundle['plan']['id']; copy = pg.evaluate('WDL.store.plan.id')
        has = pg.evaluate("ids => ids.every(i => [...document.querySelectorAll('#dfA option')].some(o => o.value === i))", [orig, copy])
        if has:
            pg.select_option('#dfA', orig); pg.select_option('#dfB', copy)
            pg.click('#diffLab [data-df=run]'); pg.wait_for_timeout(500)
            df = pg.evaluate('WDL.labViews.state.diff.res')
            check('8 Sürüm farkı: taşınan kolon bulunur', df and len(df['objects']['moved']) == 1 and 'taşındı' in pg.inner_text('#diffLab'), df and df['objects']['moved'])
        else:
            check('8 Sürüm farkı: planlar listede', False, 'liste eksik')
        bad = pathlib.Path(tempfile.mkdtemp()) / 'bozuk.json'
        bad.write_text('{"format":"x"}', encoding='utf-8')
        pid = pg.evaluate('WDL.store.plan.id')
        pg.set_input_files('#fileInput', str(bad))
        pg.wait_for_timeout(300)
        check('Hatalı yedek reddedilir, açık plan bozulmaz', pg.evaluate('WDL.store.plan.id') == pid and 'İçe aktarılamadı' in pg.inner_text('#toastHost'))

        # Onay ve kilit
        pg.click('#mainNav [data-view=layout]')
        pg.evaluate("WDL.store.exec(WDL.ops.deleteObjects(WDL.store.plan, Object.values(WDL.store.plan.objects).filter(o=>o.type==='column').map(o=>o.id)))")
        pg.click('#toolbar [data-act=settings]')
        pg.wait_for_timeout(150)
        approvable = pg.is_enabled('#psApprove')
        check('Hatasız plan onaylanabilir', approvable, pg.evaluate('WDL.store.issues.map(i=>i.code)'))
        if approvable:
            pg.click('#psApprove')
            pg.wait_for_timeout(300)
            check('Onaylı plan kilitlenir (kilit çubuğu, yerleştirme kapalı)', pg.is_visible('#lockbar') and pg.is_disabled('#toolbar [data-place=rack]'))
            n = obj_count(pg)
            pg.evaluate('WDL.store.setSelection(Object.keys(WDL.store.plan.objects).slice(0,1))')
            pg.keyboard.press('Delete')
            check('Onaylı planda silme yapılamaz', obj_count(pg) == n)
            approved_id = pg.evaluate('WDL.store.plan.id')
            pg.click('#lbDraft')
            pg.wait_for_timeout(500)
            check('Taslak kopya yeni sürüm olarak açılır ve düzenlenebilir',
                  pg.evaluate('WDL.store.plan.version') == 2 and pg.evaluate('WDL.store.plan.status') == 'draft' and not pg.is_visible('#lockbar'))
            rec = pg.evaluate('id => WDL.db.loadPlan(id).then(r => r.plan.status)', approved_id)
            check('Onaylı sürüm değişmeden korunur', rec == 'approved')

        # ---- Hızlandırma: artımlı doğrulama tam doğrulamayla aynı sonucu vermeli ----
        print('Artımlı doğrulama')
        inc = pg.evaluate(r'''() => {
          const S = WDL.store, key = () => S.issues.map(i => i.key).sort().join('|');
          const rk = Object.values(S.plan.objects).find(o => o.type === 'rack');
          const col = WDL.model.createObject('column'); col.x = 1; col.y = 1;
          S.exec(WDL.ops.addObjects(S.plan, [col]));             // adres katmanını etkilemez → önbellek
          const a1 = key(); S.revalidate(true); const f1 = key();
          S.exec(WDL.ops.updateProps(S.plan, [rk.id], { x: rk.x + 3 })); // raf taşındı → adres+stok yeniden
          const a2 = key(); S.revalidate(true); const f2 = key();
          S.undo(); S.undo();
          const a3 = key(); S.revalidate(true); const f3 = key();
          return { ok1: a1 === f1, ok2: a2 === f2, ok3: a3 === f3, changed: a2 !== a1 };
        }''')
        check('Artımlı doğrulama: adres katmanını etkilemeyen düzenlemede sonuç tam doğrulamayla aynı', inc['ok1'], inc)
        check('Artımlı doğrulama: raf taşınınca bulgular yenilenir ve tam doğrulamayla aynı', inc['ok2'] and inc['changed'], inc)
        check('Artımlı doğrulama: geri almadan sonra sonuç tam doğrulamayla aynı', inc['ok3'], inc)

        # ---- Çok katlı depo (R21) ----
        print('Çok katlı depo')
        pg.evaluate('''() => WDL.ui.startPlan(() => { const st = WDL.sample.buildSamplePlan(), A = WDL.addressing; WDL.history.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd); return st; })''')
        pg.wait_for_timeout(600); pg.click('#mainNav [data-view=layout]'); pg.wait_for_timeout(300)
        check('Tek katta kat seçici gizli', not pg.is_visible('#floorSel'))
        pg.click('#toolbar [data-act=floors]'); pg.wait_for_timeout(200)
        pg.click('[data-fadd=mezzanine]'); pg.wait_for_timeout(150)
        pg.fill('[data-fi="1:bounds"]', '0, 0, 40, 50'); pg.click('[data-fsave]'); pg.wait_for_timeout(300)
        check('Katlar penceresinden asma kat eklenir; kat seçici görünür', pg.evaluate('WDL.store.plan.floors.length') == 2 and pg.is_visible('#floorSel'))
        n0 = pg.eval_on_selector_all('#layerObjects [data-id]', 'e=>e.length')
        f1 = pg.evaluate('WDL.store.plan.floors[1].id')
        pg.select_option('#floorSel', f1); pg.wait_for_timeout(250)
        check('Asma kata geçince zemin nesneleri seçilemez (yalnız soluk)', pg.eval_on_selector_all('#layerObjects [data-id]', 'e=>e.length') == 0 and pg.eval_on_selector_all('#layerObjects .ghost polygon', 'e=>e.length') > 10 and n0 > 10)
        pg.evaluate('''() => { const o = WDL.model.createObject('aisle'); o.x = 5; o.y = 10; o.length = 20; o.width = 3; o.code = 'M01'; WDL.store.exec(WDL.ops.addObjects(WDL.store.plan, [o])); }''')
        pg.wait_for_timeout(200)
        check('Etkin katta eklenen nesne o kata atanır', pg.evaluate("Object.values(WDL.store.plan.objects).find(o => o.code === 'M01').floorId") == f1)
        pg.evaluate('''() => { const o = WDL.model.createObject('lift'); o.x = 2; o.y = 10; WDL.store.exec(WDL.ops.addObjects(WDL.store.plan, [o])); WDL.store.setSelection([o.id]); }''')
        pg.wait_for_timeout(300)
        check('Kat geçişi özellik paneli: tür, süre ve bağlı katlar', pg.locator('[data-liftfloor]').count() == 2 and pg.locator('[data-key=liftKind]').count() == 1)
        pg.check('[data-liftfloor="F0"]'); pg.wait_for_timeout(300)
        check('Kat geçişi iki kata bağlanır', len(pg.evaluate("Object.values(WDL.store.plan.objects).find(o => o.type === 'lift').floors")) == 2)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'cok-katli.png'))
        pg.select_option('#floorSel', 'F0'); pg.wait_for_timeout(200)

        # ---- Minirack eki (palet pozisyonu içinde) ----
        print('Minirack eki')
        pg.evaluate('''() => WDL.ui.startPlan(() => { const st = WDL.sample.buildSamplePlan(), A = WDL.addressing; WDL.history.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd); return st; })''')
        pg.wait_for_timeout(600)
        pg.click('#mainNav [data-view=layout]'); pg.wait_for_timeout(300)
        rki = pg.evaluate("Object.values(WDL.store.plan.objects).find(o=>o.type==='rack' && o.rackType==='pallet' && (WDL.store.addressIndex[o.id]||[]).length).id")
        pg.evaluate('id => WDL.store.setSelection([id])', rki); pg.wait_for_timeout(200)
        n_before = pg.evaluate("Object.keys(WDL.store.plan.addresses).length")
        pg.click('summary:has-text("Minirack eki")'); pg.wait_for_timeout(100)
        pg.fill('#insBay', '2'); pg.fill('#insPos', '2'); pg.fill('#insLvl', '1')
        pg.click('[data-act=insadd]'); pg.wait_for_timeout(300)
        check('Rafa minirack eki eklenir (göz 2, poz. 2, kat 1)', pg.evaluate("id => ((WDL.store.plan.objects[id].bayOverrides[1]||{}).inserts||[]).length", rki) == 1)
        check('Ek eklenince eski palet adresi geçersiz olarak raporlanır (sessizce silinmez)', pg.evaluate("WDL.store.issues.some(i => i.code === 'ADDR_SLOT_MISSING')"))
        pg.evaluate('''() => { const p = WDL.store.plan, A = WDL.addressing; WDL.store.exec(A.prepare(p, A.generate(p, {}), 'renumber').cmd); WDL.store.exec(A.deleteAddresses(p, A.invalidAddresses(p).slotMissing.map(a => a.id), 'Geçersiz adresler temizlendi')); }''')
        pg.wait_for_timeout(300)
        check('Yeniden numaralandırınca 9 ek adresi (11/12/13) oluşur, geçersiz adres kalmaz', pg.evaluate("Object.keys(WDL.store.plan.addresses).length") == n_before + 8 and pg.evaluate("Object.values(WDL.store.plan.addresses).filter(a => a.sub !== undefined).map(a => a.level).sort().join()") == '11,11,11,12,12,12,13,13,13' and not pg.evaluate("WDL.store.issues.some(i => i.code === 'ADDR_SLOT_MISSING')"), (n_before, pg.evaluate("Object.keys(WDL.store.plan.addresses).length")))
        pg.evaluate('id => WDL.store.setSelection([id])', rki); pg.wait_for_timeout(200)
        pg.click('[data-act=rackview]'); pg.wait_for_timeout(300)
        check('Ön görünümde ek, iç ızgara (alt kat × bölme) olarak görünür', pg.eval_on_selector_all('#dlg td.rv-ins table.rv-inner td[title]', 'e=>e.length') == 9)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'minirack-eki.png'))
        pg.click('#dlg footer [data-close]'); pg.wait_for_timeout(150)

        # Geliştirilmemiş modüller
        check('Menüde geliştirilmemiş modül kalmadı (tüm modüller kullanılabilir)', pg.evaluate("WDL.views.MODULES.every(m => m.status !== 'none')"))
        pg.click('#mainNav [data-view=overview]')
        check('Genel Bakış plan özetini gösterir', 'Açık plan' in pg.inner_text('#view-overview'))

        # ---- Parametreler: kural değerleri kullanıcıdan gelir ----
        print('Parametreler')
        pg.evaluate("WDL.ui.showView('params')"); pg.wait_for_timeout(300)
        n_def = pg.evaluate('WDL.params.DEFS.length')
        check('Parametreler ekranı tüm parametreleri listeler', pg.eval_on_selector_all('#paramPage [data-pk]', 'e=>e.length') == n_def and n_def >= 90, n_def)
        unresolved = pg.evaluate("WDL.params.DEFS.flatMap(d => d.binds.map(b => typeof b === 'string' ? b : b[0]).filter(p => { const t = WDL.params.resolve(p); return !t || !(t.key in t.obj); }).map(p => d.key + ' → ' + p))")
        check('Her parametrenin çekirdek ve ekran bağı tarayıcıda çözülür', unresolved == [], unresolved[:5])
        pg.fill('#paramPage [data-pk="inb.unloadMin"]', '3.5'); pg.press('#paramPage [data-pk="inb.unloadMin"]', 'Tab'); pg.wait_for_timeout(400)
        check('Girilen değer forma ve çekirdeğe yansır', pg.evaluate('WDL.flowViews.state.inb.unloadMin') == 3.5 and pg.evaluate('WDL.flows.DEFAULTS.inbound.unloadMin') == 3.5)
        check('Değişen değer saklanır ve satır işaretlenir', pg.evaluate("WDL.db.getSetting('params').then(r => r.values['inb.unloadMin'])") == 3.5 and pg.eval_on_selector_all('#paramPage tr.pm-changed', 'e=>e.length') == 1)
        pg.fill('#paramPage [data-pk="time.speedWalk"]', '0'); pg.press('#paramPage [data-pk="time.speedWalk"]', 'Tab'); pg.wait_for_timeout(300)
        check('Aralık dışı değer reddedilir ve nedeni yazar', pg.evaluate("WDL.params.get('time.speedWalk')") == 1 and 'en az' in pg.inner_text('#pmMsg'))
        pset = pg.evaluate("(() => { WDL.params.set('time.perLineSec', 13); const f = JSON.stringify(WDL.params.exportSet('Test deposu')); WDL.params.reset(); return f; })()")
        check('Parametre seti dosyadan yüklenir (başka kurulumun değerleri)', pg.evaluate('t => WDL.paramViews.importText(t)', pset) and pg.evaluate("WDL.params.get('time.perLineSec')") == 13 and pg.evaluate('WDL.timeModel.normalize({}).perLineSec') == 13 and pg.evaluate('WDL.paramViews.state.name') == 'Test deposu')
        check('Yabancı dosya reddedilir, değerler korunur', pg.evaluate("WDL.paramViews.importText('{\"format\":\"x\"}')") is False and pg.evaluate("WDL.params.get('time.perLineSec')") == 13)
        pg.evaluate('WDL.paramViews.applyToPlan()'); pg.wait_for_timeout(500)
        check('“Bu plana uygula” plan ayarını parametre setine döndürür', pg.evaluate('WDL.simViews.state.time.perLineSec') == 13)
        pg.screenshot(path=str(ROOT / 'docs' / 'img' / 'parametreler.png'))
        pg.click('#paramPage [data-pa=resetall]'); pg.click('#paramPage [data-pa=resetall]'); pg.wait_for_timeout(400)
        check('Tümünü varsayılana döndür çalışır', pg.evaluate('Object.keys(WDL.params.overrides()).length') == 0 and pg.evaluate('WDL.flowViews.state.inb.unloadMin') == 2)
        pg.evaluate('WDL.paramViews.applyToPlan()'); pg.wait_for_timeout(400)

        # ---- 3B Görünüm (R22) ----
        print('3B görünüm')
        pg.evaluate("WDL.ui.showView('view3d')")
        check('3B Görünüm menüde ve ekranı açılır', pg.is_visible('#mainNav [data-view=view3d]') and pg.is_visible('#view-3d iframe'))
        # Not: burada wait_for_function kullanılmaz. Playwright (Python) ile, temiz bir sayfada bile, bu çağrı sürerken file:// altındaki 3B çerçevesi yüklenmiyor;
        # zamanlı yoklamayla ve elle kullanımda sorunsuz açılıyor (test aracına özgü, 2026-12-07'de iki yoklama kipinde de tekrarlandı).
        for _ in range(40):  # 3B sayfası ve modeller yüklenene kadar bekle (en çok 60 sn)
            pg.wait_for_timeout(1500)
            if pg.evaluate('!!(WDL.view3d.state.ready && WDL.view3d.state.lastSent)'):
                break
        check('3B sayfası hazır olur ve plan gönderilir (çevrimdışı, file://)', pg.evaluate('!!(WDL.view3d.state.ready && WDL.view3d.state.lastSent)'))
        fr3 = [f for f in pg.frames if '3b/index.html' in f.url]
        n_rack = pg.evaluate("Object.values(WDL.store.plan.objects).filter(o => o.type === 'rack' && WDL.store.onActiveFloor(o)).length")
        check('3B sahnede plandaki her raf çizilir', bool(fr3) and fr3[0].evaluate("WDL3B.NESNE.filter(n => n.tip === 'rafPlan').length") == n_rack, n_rack)
        check('3B çubuğunda sahne özeti yazar', 'raf' in pg.inner_text('#view-3d .v3-info'))
        if fr3:
            fr3[0].evaluate("WDL3B.ekle({tip:'forklift', x:0, z:0, ry:0, o:{}})")
            pg.wait_for_timeout(400)
            saved = pg.evaluate("WDL.db.getSetting('view3d:' + WDL.store.plan.lineageId).then(v => v && v.items ? v.items.length : 0)")
            check('3B\'de eklenen paket plan soyuna bağlı kaydedilir, plana yazılmaz', saved == 1 and pg.evaluate("!Object.values(WDL.store.plan.objects).some(o => o.type === 'forklift')"), saved)
            pg.wait_for_timeout(6000)
            pg.screenshot(path=str(ROOT / 'docs' / 'img' / '3b-gorunum.png'))
        if fr3:
            # renk kipi: doluluk seçilince stoksuz planda renkli hücre olmaz, sahne yeniden gönderilir; ısı seçeneği simülasyon yokken kapalıdır
            t0 = pg.evaluate('WDL.view3d.state.lastSent')
            pg.select_option('#view-3d [data-v3=color]', 'occupancy'); pg.wait_for_timeout(1500)
            check('3B renk kipi değişince sahne yeniden çizilir', pg.evaluate('WDL.view3d.state.lastSent') > t0 and fr3[0].evaluate("WDL3B.NESNE.filter(n => n.tip === 'rafPlan').length") == n_rack)
            check('3B\'de eklenen paket yeniden çizimde korunur', fr3[0].evaluate("WDL3B.NESNE.filter(n => n.tip === 'forklift').length") == 1)
            check('Isı seçeneği simülasyon yokken kapalı', pg.evaluate("document.querySelector('#view-3d [data-v3=color] option[value=heat]').disabled"))
            pg.select_option('#view-3d [data-v3=color]', 'normal'); pg.wait_for_timeout(800)
        pg.evaluate("WDL.ui.showView('layout')")
        check('Sayfa hatası / konsol hatası yok', not errors, errors[:3])
        check('Hiçbir ağ isteği yapılmadı (çevrimdışı, veri dışarı gitmez)', not net, net[:3])
        pg.close()

        # ---- Mobil ----
        print('Mobil akışlar')
        m = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
        m.set_offline(True)
        mp = m.new_page()
        merr = []
        mp.on('pageerror', lambda e: merr.append(str(e)))
        mp.goto(URL)
        mp.wait_for_timeout(400)
        mp.tap('[data-w=sample]')
        mp.wait_for_timeout(500)
        check('Mobilde örnek plan açılır', obj_count(mp) == 53)
        side = mp.query_selector('#side').bounding_box()
        check('Mobilde panel alt sayfa (bottom sheet) olarak yerleşir', side['y'] > 400 and side['width'] >= 380, side)
        door = find_obj(mp, "o => o.type === 'obstacle'")
        c = center_of(mp, door)
        mp.touchscreen.tap(c['x'], c['y'])
        mp.wait_for_timeout(200)
        check('Mobilde dokunarak nesne seçilir', mp.evaluate('WDL.store.selection') == [door])
        mp.fill('#tab-props input[data-key=cx]', '66')
        mp.press('#tab-props input[data-key=cx]', 'Enter')
        mp.wait_for_timeout(100)
        check('Mobilde sayısal düzenleme çalışır', mp.evaluate('id=>WDL.store.plan.objects[id].x', door) == 64)
        mp.tap('#toolbar [data-act=undo]')
        check('Mobilde geri al çalışır', mp.evaluate('id=>WDL.store.plan.objects[id].x', door) == 66)
        mp.tap('#toolbar [data-act=template]')
        mp.wait_for_timeout(300)
        check('Mobilde şablon diyaloğu açılır', mp.is_visible('#tplCreate'))
        mp.screenshot(path=str(ROOT / 'docs' / 'img' / 'mobil-sablon.png'))
        mp.tap('dialog [data-close]')
        check('Mobilde sayfa hatası yok', not merr, merr[:3])

        # ---- Kullanıcı gözüyle (2026-12-09 denetimi): ilk kez gelen, telefon, erişilebilirlik ----
        print('İlk kez gelen ve telefon')
        f = browser.new_context(viewport={'width': 390, 'height': 800}, has_touch=True, is_mobile=True, **({} if TARGET.name == 'index.html' else {}))
        f.set_offline(True)
        fp = f.new_page(); ferr = []
        fp.on('pageerror', lambda e: ferr.append(str(e)))
        fp.goto(URL); fp.wait_for_timeout(500)
        check('Karşılamada "Örnek veriyle dene" ilk düğme', fp.inner_text('#welcome .actions button.primary').strip() == 'Örnek veriyle dene')
        fp.tap('[data-w=example]')
        for _ in range(30):
            fp.wait_for_timeout(500)
            if fp.evaluate("WDL.ui.activeView === 'picking' && !!(WDL.simViews.state.orderSet)"): break
        check('Örnek veriyle dene: plan + adres + stok + sipariş hazır, toplama ekranı açılır',
              fp.evaluate("WDL.ui.activeView === 'picking' && Object.keys(WDL.store.plan.addresses).length > 1000 && !!WDL.store.stock && WDL.simViews.state.orderSet.lines.length > 500"))
        check('Telefonda menü düğmesi görünür, üst menü sığmayınca gizlenir', fp.is_visible('#menuBtn') and not fp.is_visible('#mainNav'))
        fp.tap('#menuBtn'); fp.wait_for_timeout(200)
        n_mod = fp.evaluate('WDL.views.MODULES.length')
        check('Menü bütün ekranları gruplu listeler', fp.eval_on_selector_all('#menuPanel [data-go]', 'e=>e.length') == n_mod, n_mod)
        fp.tap('#menuPanel [data-go=params]'); fp.wait_for_timeout(400)
        check('Menüden ekran açılır ve menü kapanır', fp.evaluate("WDL.ui.activeView") == 'params' and fp.evaluate("document.getElementById('menuPanel').hidden") and 'Parametreler' in fp.inner_text('#menuBtn'))
        no_name = fp.evaluate("""() => { WDL.ui.showView('picking'); return new Promise(r => setTimeout(() => r([...document.querySelectorAll('#main input:not([type=hidden]):not([type=checkbox]):not([type=radio]), #main select')]
          .filter(c => c.offsetParent && !c.getAttribute('aria-label') && !(c.id && document.querySelector('label[for="' + c.id + '"]')) && !c.closest('label')).map(c => c.id || c.name || c.outerHTML.slice(0, 60))), 300)); }""")
        check('Toplama ekranında adı olmayan form alanı yok (ekran okuyucu)', no_name == [], no_name[:5])
        fp.evaluate("WDL.ui.showView('picking')"); fp.wait_for_timeout(300)
        fp.click('[data-sim=pickrun]')
        for _ in range(30):
            fp.wait_for_timeout(500)
            if fp.evaluate("!!(WDL.simViews.state.lastPick)"): break
        fp.wait_for_timeout(500)
        check('Toplama sonucunda "Hangi değer sonucu en çok etkiler?" tablosu', 'Hangi değer sonucu en çok etkiler?' in fp.inner_text('#view-module'))
        # Sade giriş: ayar bölümleri kapalı gelir, özetleri yazar; hatalı alan kapalı bölümde kalmaz; açılan bölüm açık kalır
        gor = "() => [...document.querySelectorAll('#view-module input, #view-module select, #view-module textarea')].filter(x => x.checkVisibility()).length"
        n_pk = fp.evaluate(gor); fp.evaluate("WDL.ui.showView('results')"); fp.wait_for_timeout(300); n_rs = fp.evaluate(gor)
        check('Sade giriş: Toplama en çok 20, Sonuçlar en çok 5 görünür alanla açılır', n_pk <= 20 and n_rs <= 5 and 'Yaya toplayıcı' in fp.inner_text('[data-fold=time] summary'), (n_pk, n_rs))
        fp.evaluate("WDL.ui.showView('picking')"); fp.wait_for_timeout(300)
        fp.evaluate("() => { const i = document.querySelector('[data-tm=shiftsPerDay]'); i.value = '9'; i.dispatchEvent(new Event('change', { bubbles: true })); }"); fp.wait_for_timeout(300)
        check('Sade giriş: hatalı değer kapalı bölümdeyse bölüm açılır ve neden yazar', fp.evaluate("document.querySelector('[data-fold=timeAdv]').open") and 'vardiya sayısı' in fp.inner_text('#main'))
        fp.evaluate("WDL.simViews.state.folds = {}"); fp.evaluate("WDL.ui.showView('picking')"); fp.wait_for_timeout(200); fp.tap('[data-fold=zones] summary'); fp.wait_for_timeout(100); fp.evaluate("WDL.ui.showView('results')"); fp.evaluate("WDL.ui.showView('picking')"); fp.wait_for_timeout(200)
        check('Sade giriş: kullanıcının açtığı bölüm başka ekrandan dönünce açık kalır', fp.evaluate("document.querySelector('[data-fold=zones]').open && !document.querySelector('[data-fold=timeAdv]').open"))
        fp.evaluate("WDL.ui.showView('params')"); fp.wait_for_timeout(200); once = fp.evaluate(gor); fp.fill('#pmFilter', 'forklift'); fp.wait_for_timeout(500)
        check('Sade giriş: Parametreler grupları kapalı gelir, arama eşleşenleri açar', once <= 5 and fp.evaluate(gor) > once, once); fp.fill('#pmFilter', ''); fp.wait_for_timeout(400)
        fp.evaluate("WDL.ui.showView('inbound')"); fp.wait_for_timeout(200)
        check('Mal Kabul: veri varken eksik uyarısı yok', 'Önce tamamlanması gerekenler' not in fp.inner_text('#view-module'))
        check('Telefonda yatay taşma yok', fp.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
        check('İlk kez gelen akışında sayfa hatası yok', not ferr, ferr[:3])

        print('Tarama düzeltmeleri')
        tarama(browser)

        print('İngilizce sürüm (?lang=en)')
        ingilizce(browser)
        browser.close()

    failed = [r for r in results if not r[1]]
    print('\n%d/%d kontrol geçti' % (len(results) - len(failed), len(results)))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
