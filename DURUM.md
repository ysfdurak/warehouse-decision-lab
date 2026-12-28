# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler.

| Alan | Değer |
|---|---|
| **Sürüm** | 0.1.0 |
| **Son doğrulama** | 2026-12-29 · rota yöntemleri kitap örneği ve kesin en kısa yolla karşılaştırıldı (`tests/rota-kesin.test.js`, docs/17) · önceki: 2026-12-21 · radar: sevkiyatta dalga kapasitesi, devretme ve katı yaş sınırı k (R20.6–R20.7; `npm test` 140/140, 248 tarayıcı kontrolü yerelde; TR/EN ekran 1280 ve 390 px'te taşmasız) · önceki: 2026-12-19 · kullanıcı kararları: plan içe aktarmada alt tür ve kimlik temizliği, olağan dışı miktar uyarısı (`npm test` 136/136, iki yeni test eski kodda kırmızı; içe aktarma uyarısı 1280 ve 390 px'te TR/EN göründü, taşma yok) · önceki: 2026-12-19 · tur 2 (kötü niyetli dosya): HTML yüklü plan ve tam yedek bütün ekranlarda gezildi; alan alt türü, nesne kimliği ve adres konumu çizimde (SVG) kaçışlanmadan öğe ve olay işleyicisi oluşturuyordu, düzeltildi; MCP talimatı yedek metnini veri olarak işaretliyor; 134 test, 245 tarayıcı kontrolü · önceki: 2026-12-18 · gece ön testi: Türkçe Excel CSV'si (Windows-1254), CSV gidiş-dönüşü ve formül koruması, boş dosya, MCP hata iletisi; 134 test, 244 tarayıcı kontrolü, ekran testi (güncel şablon) ve hoyrat dosya/maymun (tohum 18) yerelde · önceki: 2026-12-17 · çok gözlü tarama düzeltmeleri (rota ağı, iş emri sırası, güncel olmayan sonuç uyarıları, sayı okuma); 132 test, 241 tarayıcı kontrolü, 23 ekran denetimi yerelde geçti · önceki: 2026-12-14 · makale önerileri: sipariş yaşı ağırlığı, kural kıyası (güven aralığı), Jain ve olay günlüğü, birlikte sipariş kıyası, referans senaryolar; 113 test ve 219 tarayıcı kontrolü (TR/EN) yerelde geçti · önceki: 2026-12-09 · GitHub Actions (çekirdek, MCP, Python ve tarayıcı testleri; kaynak ve tek dosya sürümü) |
| **Test** | `node --test tests/unit.test.js tests/mcp.test.js tests/referans.test.js` · `python3 -m unittest tests/test_python_sqlite.py` · `python3 tools/i18n/i18n_kontrol.py` · `python3 tests/ekran/ekran_testleri.py` (ekranlar arası tutarlılık, dil, geçersiz değer, taslak, rastgele) · `python3 tests/ui_smoke.py` (Türkçe ve İngilizce) (tarayıcı, kaynak ve `--file dist/wdl.html`) · her gönderimde |
| **Demo** | Yok: depo özel, uygulama çevrimdışı. Deneme paketi Actions → `wdl-dagitim` |
| **Yayın** | Henüz yayımlanmadı. Dağıtım: `wdl.html` + `3b/` klasörü (sunucu gerekmez) |
| **Bilinen sınır** | Kural değerleri örnek varsayılandır, kullanıcı kendi değerini girmelidir (Parametreler). 27 davranış kuralı kodda tek biçimde çalışır (docs/06). Gerçek telefonda ve gerçek saha verisiyle denenmedi. İngilizce: MCP sunucusu cevapları ve belgeler Türkçe; örnek veri kayıtta Türkçe adlarla durur (ekranda İngilizce). |
| **Sonraki adım** | Davranış kurallarının seçenek / tek biçim ayrımı (ben + kullanıcı); kullanıcının saha gözüyle denemesi (kullanıcı) |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
