# 14 — Denetim kaydı (9 Aralık 2026)

Biçim: `ysfdurak.com/docs/PROJE_DENETIMI.md` (16 bakış). Kanıt düzeyi: **Kodda doğrulandı** (dosya okundu, test çalıştı) · **Öneri** (görülmedi).

| ID | Bakış | Öncelik | Bulgu | Durum | Kanıt / not |
|---|---|---|---|---|---|
| WDL-001 | Güvenlik (tarama) | P1 | `postMessage(…, '*')` iki yönde | Düzeltildi | Sunucudan açılınca hedef kendi kökeni, alıcı `e.origin` denetler; çift tıklamada (file://) köken opak olduğu için `'*'` zorunlu, alıcı `e.source` denetler (`view3d.js`, `sahne.js`) |
| WDL-002 | Güvenlik (tarama) | P2 | CSP `script-src 'unsafe-inline'` (iki sayfa) | Düzeltildi | 3B betiği `sahne.js`'e taşındı; tek dosyada 51 betiğin SHA-256 özeti derlemede yazılır; CI `tools/csp-ozet.mjs` ile denetler; rapordaki `onclick` kaldırıldı |
| WDL-003 | Güvenlik (tarama) | P3 | SECURITY.md, Dependabot yok | Düzeltildi | Şablondan; Dependabot yalnız Actions (uygulamanın paket bağımlılığı yok) |
| WDL-004 | Ölçüm kararı | P2 | `sunucu/olcum/kapsam.json`'da karar yok | Kullanıcıda | Karar: **söz** (veri cihazdan çıkmaz). ysfdurak.com deposunda değişiklik gerekir (envanter + kapsam) |
| WDL-005 | 15 Durum belgesi | P2 | DURUM.md, durum denetimi, CHANGELOG yok | Düzeltildi | `tools/durum-kontrol.mjs` + `durum.yml` |
| WDL-006 | Kurum kiti | P2 | Kurulum belgesi ve paket yok | Düzeltildi | `kurulum/KURULUM.md`, `kurulum-kiti.yml` (ortak iş akışı), `dist/_headers`; paket betiği yerelde denendi: dış adres 0 |
| WDL-007 | 10 Sınır durumlar | P1 | Türkçe büyük harfli CSV başlığı reddediliyor | Düzeltildi | `util.headerKey`, test "CSV başlıkları Türkçe büyük harf…" |
| WDL-008 | 12 Erişilebilirlik | P1 | 70+ adsız form alanı; yakınlaştırma kapalı | Düzeltildi | axe (1350 ve 390 px) temiz; tarayıcı kontrolü "adı olmayan form alanı yok" |
| WDL-009 | Kullanıcı gözü | P1 | Telefonda menünün 1/11'i görünüyor | Düzeltildi | ☰ Menü; tarayıcı kontrolü "Telefonda menü düğmesi görünür" |
| WDL-010 | Kullanıcı gözü | P2 | İlk deneme 3 ekran ön hazırlık istiyor; eksik uyarısında yol yok | Düzeltildi | "Örnek veriyle dene"; "→ ekran adı" düğmeleri (ekten bağımsız: "Simülasyonu'ne" yanlıştı) |
| WDL-011 | 8 Duyarlılık | P2 | Parametrelerin sonuca etkisi görünmüyor | Düzeltildi | R10.12 tablo + birim testi |
| WDL-012 | 14 İddia = kanıt | P3 | README/belgede eskimiş sayılar (test sayısı) ve ekranda eski yöntem cümlesi | Düzeltildi | README test sayısı birim testle denetlenir |
| WDL-013 | Kalibrasyon | P2 | Ara sıra düşen test: durak/satır ayrıştırılamıyor | Düzeltildi | R16.6 uyarısı (önceki commit) |
| WDL-014 | 7 Bağımsız referans | — | Hesaplar başka kaynakla karşılaştırılıyor mu | Zaten karşılanıyor | `tests/fixtures/contract.json`: JS ve Python aynı beklentiyle test edilir |
| WDL-015 | 11 Performans | P3 | Büyük plan süresi CI'da ölçülmüyor | Öneri | `docs/07-performans.md`'de elle ölçüm var; CI bütçesi eklenmedi |
| WDL-016 | 16 İnsan kabulü | — | Gerçek telefon, saha verisi, depo şefi gözü | Kullanıcıda | DURUM.md › Sonraki adım |
| WDL-017 | Kural numarası | P3 | Yeni kurala var olan numara (R10.11 Yorgunluk) verildi | Düzeltildi | R10.12; kayıt docs/06 eşitleme tablosunda. Ad uyumu otomatik denetlenemiyor (yorumlar serbest cümle) |
