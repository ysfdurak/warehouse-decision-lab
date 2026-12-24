# WDL MCP sunucusu

Tarayıcı uygulamasıyla **aynı çekirdeği** (`src/core`) kullanan, yalnız okuyan bir MCP sunucusu. Bir yapay zekâ
istemcisi (ör. Claude Desktop) WDL tam yedeğindeki planları özetleyebilir, doğrulayabilir ve simülasyon çalıştırabilir.
Bu, "aynı çekirdek üzerinde hem web arayüzü hem MCP" yapısının ilk adımıdır.

## Çalıştırma

1. Uygulamada **Veri Yönetimi → Tam yedek** ile `.json` dosyasını indirin.
2. Node 18+ yüklü olmalı. Başka bağımlılık yoktur.
3. Claude Desktop yapılandırmasına (`claude_desktop_config.json`) ekleyin:

```json
{
  "mcpServers": {
    "wdl": {
      "command": "node",
      "args": ["/TAM/YOL/wdl/tools/mcp/wdl-mcp.js"],
      "env": { "WDL_WORKSPACE": "/TAM/YOL/wdl-tam-yedek.json" }
    }
  }
}
```

`WDL_WORKSPACE` verilmezse dosyayı sohbette `wdl_open_workspace` aracıyla açabilirsiniz.

## Araçlar

| Araç | Ne yapar |
|---|---|
| `wdl_open_workspace` | Tam yedek dosyasını açar (yalnız `.json`, format kontrolü yapılır) |
| `wdl_list` | Planlar, stok setleri, sipariş setleri, senaryolar |
| `wdl_plan_summary` | Fiziksel özet ve doğrulama bulguları |
| `wdl_simulate_picking` | Toplama: mesafe, süre, kişi-saat, gereken toplamacı (rota yöntemi ve parti seçilebilir) |
| `wdl_compare_strategies` | Rota yöntemi × parti ızgarası, sıralı |
| `wdl_slotting` | Artımlı, tam veya takas+birliktelik önerisi ve yürüme değişimi; gerçek stoğa dokunmaz |
| `wdl_replenishment` | İkmal görevi, kişi-saat, riskli SKU'lar |
| `wdl_scene3d_summary` | 3B sahne özeti: raf, adres, stoklu/boş palet, koli adedi, ürün ölçüsü eksik palet |
| `wdl_day_flow` | Uçtan uca gün: biten sipariş, gecikme, doluluk ve darboğaz (her kaynağa bir tane daha eklenince ne değişir) |
| `wdl_compare_concepts` | Hangi yapı: klasik, duvar, sorter, AS/RS, karma; talep elle ya da yedekteki sipariş setinden |
| `wdl_parameters` | Kural parametreleri: kural no, birim, geçerli değer, örnek varsayılan (yedekteki parametre setinden) |

## Güvenlik ve gizlilik

**Sunucunun kendisi**
- Dosyaya yazmaz.
- Ağ isteği yapmaz.
- Dış paket kullanmaz.

**Verinin gittiği yer**
- Araç sonuçları (plan özeti, SKU kodları, sayılar), MCP istemcisinin kullandığı yapay zekâ servisine gider.
- Bu servis bir bulut servisiyse veri cihazdan çıkar.
- Gerçek şirket verisini şirket politikası onaylamadan bu yolla paylaşmayın; sentetik veriyle deneyin.

## Sunucu (VPS) ne zaman gerekir?

Şu an gerekmez: sunucu yerel stdio işlemi olarak, istemcinin bilgisayarında çalışır. Şu durumlarda kendi sunucunuz (VPS) üzerinde uzak MCP (HTTP) gerekir:
- birden çok kişi aynı çalışma alanını kullanacaksa;
- WMS verisi otomatik akacaksa.

Bu durumda kimlik doğrulama da şarttır.

## Test

`node --test tests/mcp.test.js` testi:
1. Sunucuyu gerçek bir süreç olarak başlatır.
2. Stdio üzerinden initialize, tools/list ve tüm araçları çağırır.
3. Hatalı dosya ve bilinmeyen yöntem durumlarını dener.
