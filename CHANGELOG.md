# Sürüm notları

## 0.1.0 — 2026-12-09

İlk sürüm (depoya ilk yükleme). Aşamalar 1–6 tek sürümde:

- Fiziksel depo editörü (raf, koridor, duvar, kolon, kapı, alan, çok katlı depo), geri al/yinele geçmişi, plan onayı ve senaryolar.
- Adresleme: Model A/B, bölgeye özel kural profilleri, minirack ekleri; kapasite hiyerarşisi ve stok setleri.
- ABC, slotting (tam, artımlı, takas iyileştirmesi), toplama simülasyonu (rota yöntemleri, partileme, araç kapasitesi, bölge ve toplama tipleri).
- Kalibrasyon, ikmal, koridor sıkışması, vardiya akışı, yatırım/büyüme, mal kabul ve sevkiyat.
- 3B Görünüm: plan, adres ve stoktan çizim; tur ve vardiya oynatma; doluluk ve ısı renkleri.
- Parametreler: kural değerleri kullanıcıdan gelir, dışa/içe aktarılır.
- Salt okunur MCP sunucusu; Python + SQLite dönüştürücü.

Denetim (9 Aralık 2026, docs/14-denetim-kaydi.md):

- Güvenlik: satır içi betik izni kaldırıldı (CSP özetleri), `postMessage` hedefi daraltıldı, SECURITY.md, Dependabot.
- Telefonda ☰ Menü; "Örnek veriyle dene"; eksik ön koşullarda "…'ne git" düğmeleri; form alanlarına ekran okuyucu adları.
- Türkçe büyük harfli CSV başlıkları tanınır; duyarlılık tablosu (R10.12); kalibrasyonda durak/satır ayrıştırılamazlık uyarısı (R16.6).
- Kurum kiti (kurulum/KURULUM.md, ortak paket iş akışı), DURUM.md ve durum denetimi.
