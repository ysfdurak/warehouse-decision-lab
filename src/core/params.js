/*
 * WDL — Parametre seti (kural değerlerinin tek kaynağı)
 *
 * İLKE: Kural = davranış (kodda), değer = parametre (kullanıcıda). Hız, süre, eşik, oran gibi hiçbir sayı bir depoya özgü
 * kabul edilmez. Koddaki sayılar yalnız "fabrika varsayılanı"dır (örnek değer); her kullanıcı kendi değerini girer,
 * dosya olarak dışa aktarır ya da başka bir kurulumdan içe aktarır.
 *
 * İKİ DÜZEY
 *  1. Parametre seti (bu modül): kurulum düzeyi. Yeni planlar ve ekranlardaki formlar bu değerlerle başlar; plan düzeyinde
 *     ayrı ekranı olmayan değerler (tolerans, sınır, eşik) doğrudan buradan okunur.
 *  2. Plan ayarı: Toplama/Adresleme Simülasyonu ekranında bir plan için değiştirilen süre ve kural değerleri o plana özeldir
 *     (ayar: sim:<plan soyu>). "Bu plana uygula" plan ayarını parametre setine geri döndürür.
 *
 * NASIL ÇALIŞIR
 *  Her parametre, bir ya da birkaç hedefe bağlanır (bind): çekirdek modülün varsayılan nesnesi (ör. timeModel.DEFAULTS.perStopSec)
 *  ve/veya bir ekranın başlangıç durumu (ör. flowViews.state.inb.unloadMin). apply() değerleri bu hedeflere yazar.
 *  Bağ biçimi: 'yol' | ['yol', çarpan] | ['yol', 'list'] (virgüllü metin → sayı dizisi).
 *  Bu dosya DOM'a bağımlı değildir; Node testlerinde ve MCP sunucusunda aynı kod çalışır.
 *
 * Yeni parametre eklemek: aşağıdaki listeye bir satır ekleyin; koddaki sabiti bir varsayılan nesnesine taşıyıp bağlayın;
 * docs/06'daki kural satırına ⚙ işaretini koyun. Test (unit.test.js "parametreler") bağların çözüldüğünü denetler.
 */
(function (WDL) {
  'use strict';

  var FORMAT = 'wdl-parametre-seti', SCHEMA = 1;

  var GROUPS = [
    ['time', __('Süre ve kaynak'), __('Toplama süre modeli, vardiya ve maliyet. Plan düzeyinde Toplama Simülasyonu ekranından da değişir.')],
    ['pick', __('Toplama'), __('Parti, araç kapasitesi ve rota hesap sınırları.')],
    ['slot', __('ABC ve adresleme (slotting)'), __('Sınıf eşikleri, adres skoru, artımlı öneri ve takas iyileştirmesi.')],
    ['ops', __('İkmal, koridor sıkışması, vardiya akışı'), ''],
    ['calib', __('Kalibrasyon ve model güveni'), __('Toplama kaydından süre parametresi çıkarma.')],
    ['fin', __('Yatırım ve büyüme'), ''],
    ['inb', __('Mal kabul'), ''],
    ['out', __('Sevkiyat'), ''],
    ['day', __('Uçtan uca gün'), ''],
    ['lift', __('Kat geçişi süreleri'), __('Yeni eklenen kat geçişi nesnesinin başlangıç süreleri; nesnenin kendi özelliklerinden de değişir.')],
    ['valid', __('Doğrulama toleransları'), __('Neyin çakışma, neyin bağlı koridor sayılacağı.')],
    ['tpl', __('Şablon ve kapasite başlangıç değerleri'), __('Raf–koridor şablonu formunun ve yeni planın başlangıç değerleri.')],
    ['view', __('3B görünüm'), '']
  ];

  // [anahtar, kural, ad, birim, varsayılan, en az, en çok, bağlar, seçenekler]
  var T = 'timeModel.DEFAULTS.', TP = 'timeModel.DEFAULTS.profiles.', SL = 'slotting.', OA = 'opsAnalysis.DEFAULTS.', FL = 'flows.DEFAULTS.',
    FI = 'flowViews.state.inb.', FO = 'flowViews.state.out.', LV = 'labViews.state.', SV = 'simViews.state.', LK = 'model.LIFT_KINDS.', TD = 'templates.DEFAULTS.';
  var RAW = [
    // --- Süre ve kaynak (R10)
    ['time.speedWalk', 'R10.1', __('Yaya toplayıcı hızı'), __('m/sn'), 1.0, 0.1, 5, [TP + 'yaya.speedMps']],
    ['time.speedPalletTruck', 'R10.1', __('Akülü transpalet hızı'), __('m/sn'), 1.8, 0.1, 8, [TP + 'transpalet.speedMps']],
    ['time.speedForklift', 'R10.1', __('Forklift / reach truck hızı'), __('m/sn'), 2.2, 0.1, 8, [TP + 'forklift.speedMps']],
    ['time.perTourSec', 'R10.2', __('Tur başı hazırlık'), __('sn'), 60, 0, 3600, [T + 'perTourSec']],
    ['time.perStopSec', 'R10.2', __('Durak başı konumlanma'), __('sn'), 8, 0, 600, [T + 'perStopSec']],
    ['time.perLineSec', 'R10.2', __('Satır başı alma'), __('sn'), 10, 0, 600, [T + 'perLineSec']],
    ['time.perUnitSec', 'R10.2', __('Adet başı'), __('sn'), 2, 0, 600, [T + 'perUnitSec']],
    ['time.perLevelSec', 'R10.3', __('Raf katı başı ek süre (zemin 0)'), __('sn'), 6, 0, 600, [T + 'perLevelSec']],
    ['time.lateral', 'R10.4', __('Durakta yanal yürüme (koridor genişliği kadar) sayılsın'), '', true, null, null, [T + 'lateral']],
    ['time.distanceFactor', 'R10.5', __('Mesafe katsayısı (kalibrasyonla ayarlanır)'), '×', 1.0, 0.1, 5, [T + 'distanceFactor']],
    ['time.workDays', 'R10.6', __('Yıllık iş günü'), __('gün'), 300, 1, 366, [T + 'workDays']],
    ['time.hourlyCost', 'R10.6', __('Saatlik işçilik maliyeti (boş = TL hesaplanmaz)'), __('TL/sa'), null, 0, 1e6, [T + 'hourlyCost']],
    ['time.moveMin', 'R10.7', __('Palet/taşıyıcı hareketi süresi'), __('dk'), 4, 0, 240, [T + 'moveMin']],
    ['time.shiftHours', 'R10.8', __('Vardiya süresi'), __('sa'), 8, 0.5, 24, [T + 'shiftHours', OA + 'shift.shiftHours']],
    ['time.shiftsPerDay', 'R10.8', __('Günlük vardiya sayısı'), __('adet'), 1, 1, 4, [T + 'shiftsPerDay', OA + 'shift.shiftsPerDay']],
    ['time.utilization', 'R10.8', __('Verimlilik (fiilen toplamaya ayrılan süre payı)'), '%', 85, 1, 100, [T + 'utilization', OA + 'shift.utilization']],
    ['time.obsGap', 'R10.9', __('Model ile gözlenen performans farkı uyarı eşiği'), '%', 15, 1, 100, [['timeModel.LIMITS.obsGap', 0.01]]],
    ['time.perCaseSec', 'R10.10', __('Tam koli alma süresi'), __('sn'), 6, 0, 600, [T + 'perCaseSec']],
    // --- Toplama (R7)
    ['pick.batchSize', 'R7.9', __('Parti büyüklüğü (bir turda sipariş)'), __('sipariş'), 1, 1, 500, ['picking.DEFAULTS.batchSize', SV + 'batchSize']],
    ['pick.capWeightKg', 'R7.23', __('Araç ağırlık kapasitesi (boş = sınırsız)'), 'kg', null, 0, 1e5, [T + 'capWeightKg']],
    ['pick.capVolumeL', 'R7.23', __('Araç hacim kapasitesi (boş = sınırsız)'), 'L', null, 0, 1e6, [T + 'capVolumeL']],
    ['pick.twoOptIters', 'R7.19', __('2-opt iyileştirme tur sınırı'), __('tur'), 50, 1, 1000, ['routing.DEFAULTS.twoOptIters']],
    ['pick.flexReturn', 'R7.32', __('Esnek S: koridor içinde geri dönüş (1 = her koridorda, 0 = yalnız son koridorda)'), '', 1, 0, 1, ['routing.DEFAULTS.flexReturn']],
    ['pick.ageWeight', 'R7.30', __('Benzer partilemede sipariş yaşı ağırlığı (0 = kapalı)'), '', 0, 0, 1, ['picking.DEFAULTS.ageWeight', SV + 'ageWeight']],
    ['pick.similarWindow', 'R7.22', __('Benzer sipariş partilemede bakılan sipariş sayısı'), __('sipariş'), 400, 10, 20000, ['picking.DEFAULTS.similarWindow']],
    ['pick.keepRoutes', 'R22.13', __('Saklanan (listelenen ve oynatılan) tur sayısı'), __('tur'), 40, 1, 2000, ['picking.DEFAULTS.keepRoutes']],
    ['pick.maxOrders', 'R7.9', __('Bir simülasyonda işlenen en çok sipariş'), __('sipariş'), 5000, 10, 200000, ['picking.DEFAULTS.maxOrders']],
    // --- ABC ve slotting (R5, R6)
    ['slot.aShare', 'R5.2', __('A sınıfı eşiği (kümülatif satır payı)'), '%', 80, 1, 99, [[SL + 'DEFAULTS.aShare', 0.01]]],
    ['slot.bShare', 'R5.2', __('B sınıfı eşiği (A+B kümülatif satır payı)'), '%', 95, 2, 100, [[SL + 'DEFAULTS.bShare', 0.01]]],
    ['slot.levelPenalty', 'R6.1', __('Adres skorunda kat cezası'), __('m/kat'), 2, 0, 100, [SL + 'DEFAULTS.levelPenalty']],
    ['slot.typeMatch', 'R6.3', __('Taşıyıcı tipi raf tipine uymalı (palet → palet rafı, kutu → minirack)'), '', true, null, null, [SL + 'DEFAULTS.typeMatch']],
    ['slot.maxMoves', 'R6.10', __('Artımlı slotting: önerilen en çok hareket'), __('hareket'), 50, 1, 5000, [SL + 'INC_DEFAULTS.maxMoves', SV + 'maxMoves']],
    ['slot.minGain', 'R6.12', __('Asgari kazanç (altındaki hareket önerilmez)'), 'm', 5, 0, 1000, [SL + 'INC_DEFAULTS.minGain', SV + 'minGain']],
    ['slot.lambda', 'R6.14', __('Takas amacında birliktelik ağırlığı (λ)'), '', 0.5, 0, 100, [SL + 'IMPROVE_DEFAULTS.lambda', SV + 'lambda']],
    ['slot.iters', 'R6.15', __('Takas deneme sayısı'), __('deneme'), 20000, 100, 2000000, [SL + 'IMPROVE_DEFAULTS.iters', SV + 'iters']],
    ['slot.maxSkusPerOrder', 'R6.16', __('Birliktelikte sipariş başına bakılan en çok SKU'), 'SKU', 30, 2, 500, [SL + 'IMPROVE_DEFAULTS.maxSkusPerOrder']],
    ['slot.maxPairs', 'R6.16', __('Birliktelikte tutulan en çok SKU çifti'), __('çift'), 60000, 100, 5000000, [SL + 'IMPROVE_DEFAULTS.maxPairs']],
    // --- İkmal, sıkışma, vardiya (R13–R15)
    ['ops.pickLevels', 'R13.1', __('Toplama gözü sayılan raf katı sayısı (zeminden)'), __('kat'), 1, 1, 20, [OA + 'replenishment.pickLevels', LV + 'rep.pickLevels']],
    ['ops.taskMin', 'R13.3', __('İkmal görevi süresi'), __('dk'), 4, 0, 240, [OA + 'replenishment.taskMin']],
    ['ops.riskDays', 'R13.4', __('Yedeksiz SKU için karşılama uyarı eşiği'), __('gün'), 2, 0, 365, [OA + 'replenishment.riskDays']],
    ['ops.narrowWidth', 'R14.3', __('Dar koridor sayılan genişlik (altı)'), 'm', 2.5, 0, 20, [OA + 'congestion.narrowWidth', LV + 'cong.narrow']],
    ['ops.blockFactor', 'R14.3', __('Dar koridorda çakışma süresinin beklemeye dönen payı'), '%', 50, 0, 100, [[OA + 'congestion.blockFactor', 0.01], [LV + 'cong.factor', 0.01]]],
    ['ops.shiftStart', 'R15.2', __('Vardiya başlangıç saati'), __('saat'), 8, 0, 23, [OA + 'shift.shiftStart', LV + 'shift.start', FL + 'outbound.shiftStart', FO + 'shiftStart']],
    ['ops.cutoffHour', 'R15.3', __('Kesim saati (birikim bu saatte raporlanır)'), __('saat'), 16, 0, 24, [OA + 'shift.cutoffHour', LV + 'shift.cutoff']],
    ['ops.stepMin', 'R15.2', __('Vardiya akışı hesap adımı'), __('dk'), 15, 1, 60, [OA + 'shift.stepMin']],
    // --- Kalibrasyon (R16)
    ['calib.gapMin', 'R16.1', __('Tur ayırma boşluğu (aynı kullanıcıda bu kadar ara = yeni tur)'), __('dk'), 10, 1, 240, ['toolsKit.CALIB.gapMin', LV + 'calib.gap']],
    ['calib.maxTourMin', 'R16.3', __('Bundan uzun tur kalibrasyona alınmaz'), __('dk'), 240, 5, 1440, ['toolsKit.CALIB.maxTourMin']],
    ['calib.minTours', 'R16.3', __('Kalibrasyon için en az tur'), __('tur'), 5, 3, 1000, ['toolsKit.CALIB.minTours']],
    ['calib.holdoutMin', 'R16.4', __('Sınama için tur ayırmaya başlanan tur sayısı'), __('tur'), 10, 4, 10000, ['toolsKit.CALIB.holdoutMin']],
    ['calib.holdoutEvery', 'R16.4', __('Her kaçıncı tur sınamaya ayrılır'), __('. tur'), 3, 2, 20, ['toolsKit.CALIB.holdoutEvery']],
    ['calib.good', 'R16.5', __('Model güveni "güvenilir" hata eşiği'), '%', 15, 1, 100, [['toolsKit.CALIB.good', 0.01]]],
    ['calib.fair', 'R16.5', __('Model güveni "orta" hata eşiği'), '%', 30, 1, 100, [['toolsKit.CALIB.fair', 0.01]]],
    ['calib.collinear', 'R16.6', __('Durak–satır ayrıştırılamaz uyarısı (ilişki katsayısı eşiği)'), '', 0.97, 0.5, 1, ['toolsKit.CALIB.collinear']],
    // --- Yatırım ve büyüme (R17–R18)
    ['fin.rate', 'R17.2', __('İskonto oranı'), '%', 30, 0, 500, [['finance.DEFAULTS.invest.rate', 0.01], LV + 'fin.rate']],
    ['fin.horizon', 'R17.2', __('Değerleme ufku'), __('yıl'), 5, 1, 20, ['finance.DEFAULTS.invest.horizon', LV + 'fin.horizon', 'finance.DEFAULTS.growth.years']],
    ['fin.growth', 'R18.1', __('Yıllık sipariş büyümesi'), '%', 10, -50, 500, [['finance.DEFAULTS.growth.growth', 0.01], LV + 'fin.growth']],
    ['fin.stockGrowth', 'R18.1', __('Yıllık stok büyümesi'), '%', 10, -50, 500, [LV + 'fin.stockGrowth']],
    ['fin.peakFactor', 'R18.1', __('Tepe günü katsayısı'), '×', 1.3, 1, 10, ['finance.DEFAULTS.growth.peakFactor', LV + 'fin.peak']],
    // --- Mal kabul (R19)
    ['inb.unloadMin', 'R19.2', __('Palet başı boşaltma'), __('dk'), 2, 0, 120, [FL + 'inbound.unloadMin', FI + 'unloadMin']],
    ['inb.checkMin', 'R19.2', __('Palet başı kontrol'), __('dk'), 1, 0, 120, [FL + 'inbound.checkMin', FI + 'checkMin']],
    ['inb.forklifts', 'R19.4', __('Yerleştirme forklifti sayısı'), __('adet'), 2, 1, 100, [FL + 'inbound.forklifts', FI + 'forklifts']],
    ['inb.speedMps', 'R19.4', __('Yerleştirme forklifti hızı'), __('m/sn'), 2.2, 0.1, 8, [FL + 'inbound.speedMps', FI + 'speedMps']],
    ['inb.handleSec', 'R19.4', __('Alma + bırakma süresi'), __('sn'), 40, 0, 1800, [FL + 'inbound.handleSec', FI + 'handleSec']],
    ['inb.liftSecPerLevel', 'R19.4', __('Kat başı kaldırma süresi'), __('sn'), 6, 0, 600, [FL + 'inbound.liftSecPerLevel', FI + 'liftSecPerLevel']],
    // --- Sevkiyat (R20)
    ['out.waves', 'R20.1', __('Dalga çıkış saatleri (virgülle)'), __('saat'), '12, 14, 16, 18', null, null, [[FL + 'outbound.waves', 'list'], FO + 'waves']],
    ['out.waveCapPallets', 'R20.6', __('Dalga kapasitesi (boş = kapı × dalga aralığı / palet başı yükleme)'), __('palet'), null, 1, 100000, [FL + 'outbound.waveCapPallets', FO + 'waveCap']],
    ['out.maxWaitWaves', 'R20.7', __('Bir siparişin en çok bekleyeceği dalga (k; 0 = devretme yok)'), __('dalga'), 2, 0, 20, [FL + 'outbound.maxWaitWaves', FO + 'maxWait']],
    ['out.palletM3', 'R20.2', __('Sevk paleti hacmi'), 'm³', 1.44, 0.1, 10, [FL + 'outbound.palletM3']],
    ['out.palletFill', 'R20.2', __('Sevk paleti doluluk payı'), '%', 80, 1, 100, [[FL + 'outbound.palletFill', 0.01], [FO + 'palletFill', 0.01]]],
    ['out.linesPerPallet', 'R20.2', __('Hacim bilinmiyorsa palet başına satır'), __('satır'), 40, 1, 10000, [FL + 'outbound.linesPerPallet', FO + 'linesPerPallet']],
    ['out.loadMin', 'R20.4', __('Palet başı yükleme'), __('dk'), 3, 0, 120, [FL + 'outbound.loadMin', FO + 'loadMin']],
    ['out.usable', 'R20.5', __('Sevkiyat alanının palet konabilen payı'), '%', 60, 1, 100, [[FL + 'outbound.usable', 0.01]]],
    ['out.palletFootM2', 'R20.5', __('Palet taban alanı'), 'm²', 0.96, 0.1, 10, [FL + 'outbound.palletFootM2']],
    ['out.pickers', 'R20.3', __('Toplamacı sayısı (ekranda ve plan ayarında boşsa)'), __('kişi'), 4, 1, 1000, [FL + 'outbound.pickers']],
    ['out.perOrderSec', 'R20.3', __('Sipariş başı süre (simülasyon sonucu yoksa)'), __('sn'), 90, 1, 36000, [FL + 'outbound.perOrderSec']],
    // --- Uçtan uca gün (R24)
    ['day.packSec', 'R24.7', __('Sipariş başı paketleme'), __('sn'), 45, 0, 3600, ['dayFlow.DEFAULTS.packSec', 'dayViews.state.packSec']],
    ['day.sortRate', 'R24.11', __('Ayrıştırma istasyonu hızı'), __('adet/saat'), 220, 1, 100000, ['dayFlow.DEFAULTS.sortRate', 'dayViews.state.sortRate']],
    ['day.returnMin', 'R24.12', __('İade başı süre'), __('dk'), 3, 0, 240, ['dayFlow.DEFAULTS.returnMin', 'dayViews.state.returnMin']],
    ['day.resale', 'R24.12', __('Yeniden satılabilir iade payı'), '%', 80, 0, 100, ['dayFlow.DEFAULTS.resale', 'dayViews.state.resale']],
    ['day.countMin', 'R24.13', __('Göz başı sayım'), __('dk'), 2, 0, 240, ['dayFlow.DEFAULTS.countMin', 'dayViews.state.countMin']],
    // --- Kat geçişi (R21.4)
    ['lift.elevatorWait', 'R21.4', __('Yük asansörü bekleme'), __('sn'), 60, 0, 3600, [LK + 'elevator.waitSec']],
    ['lift.elevatorTravel', 'R21.4', __('Yük asansörü kat başı süre'), __('sn'), 20, 0, 3600, [LK + 'elevator.travelSecPerFloor']],
    ['lift.rampTravel', 'R21.4', __('Rampa kat başı süre'), __('sn'), 45, 0, 3600, [LK + 'ramp.travelSecPerFloor']],
    ['lift.stairsTravel', 'R21.4', __('Merdiven kat başı süre'), __('sn'), 25, 0, 3600, [LK + 'stairs.travelSecPerFloor']],
    ['lift.conveyorTravel', 'R21.4', __('Konveyör / spiral kat başı süre'), __('sn'), 30, 0, 3600, [LK + 'conveyor.travelSecPerFloor']],
    ['lift.vliftWait', 'R21.4', __('Dikey kaldırıcı (VRC) bekleme'), __('sn'), 40, 0, 3600, [LK + 'vlift.waitSec']],
    ['lift.vliftTravel', 'R21.4', __('Dikey kaldırıcı (VRC) kat başı süre'), __('sn'), 15, 0, 3600, [LK + 'vlift.travelSecPerFloor']],
    // --- Doğrulama (R1)
    ['valid.overlap', 'R1.2', __('Çakışma toleransı (altı temas sayılır)'), 'm', 0.01, 0, 1, ['validation.TOL.overlap']],
    ['valid.connect', 'R1.3', __('Koridor bağlantı toleransı (bu kadar boşluk bağlı sayılır)'), 'm', 0.05, 0, 2, ['validation.TOL.connect', 'network.TOL.touch']],
    ['valid.faceProbe', 'R1.4', __('Raf yüzü–koridor yoklama mesafesi'), 'm', 0.25, 0.01, 3, ['validation.TOL.faceProbe']],
    // --- Şablon ve kapasite (R1.9, R3.2)
    ['tpl.rackLength', 'R1.9', __('Raf sırası uzunluğu'), 'm', 27, 0.5, 500, [TD + 'rackLength']],
    ['tpl.rackDepth', 'R1.9', __('Raf derinliği'), 'm', 1.1, 0.2, 10, [TD + 'rackDepth']],
    ['tpl.rackHeight', 'R1.9', __('Raf yüksekliği'), 'm', 6, 0.5, 60, [TD + 'rackHeight']],
    ['tpl.bayCount', 'R1.9', __('Göz sayısı'), __('göz'), 10, 1, 500, [TD + 'bayCount']],
    ['tpl.levels', 'R1.9', __('Raf katı sayısı'), __('kat'), 4, 1, 40, [TD + 'levels']],
    ['tpl.levelHeight', 'R1.9', __('Raf katı yüksekliği'), 'm', 1.5, 0.1, 10, [TD + 'levelHeight']],
    ['tpl.positionsPerBay', 'R1.9', __('Gözde palet pozisyonu'), __('pozisyon'), 3, 1, 20, [TD + 'positionsPerBay']],
    ['tpl.aisleWidth', 'R1.9', __('Koridor genişliği'), 'm', 3.2, 0.5, 30, [TD + 'aisleWidth']],
    ['tpl.crossAisleWidth', 'R1.9', __('Ara koridor genişliği'), 'm', 4, 0.5, 30, [TD + 'crossAisleWidth']],
    ['tpl.flueGap', 'R1.9', __('Sırt sırta raflar arası boşluk'), 'm', 0.2, 0, 5, [TD + 'flueGap']],
    ['tpl.carriers', 'R3.2', __('Yeni planda adres kapasitesi (taşıyıcı)'), __('taşıyıcı'), 1, 1, 100, ['capacity.BASE.carriers']],
    // --- 3B görünüm (R22)
    ['view.cartonLengthCm', 'R22.5', __('Varsayılan koli boyu (ürün ölçüsü ya da koli içi adet yokken)'), 'cm', 60, 1, 300, ['scene3d.CFG.cartonLengthCm']],
    ['view.cartonWidthCm', 'R22.5', __('Varsayılan koli eni'), 'cm', 40, 1, 300, ['scene3d.CFG.cartonWidthCm']],
    ['view.cartonHeightCm', 'R22.5', __('Varsayılan koli yüksekliği'), 'cm', 40, 1, 300, ['scene3d.CFG.cartonHeightCm']],
    ['view.maxCartons', 'R22.8', __('Palette tek tek çizilen en çok koli (fazlası tek blok)'), __('koli'), 16, 1, 200, ['scene3d.CFG.maxCartons']],
    ['view.labelLimit', 'R22.9', __('Bu sayıdan çok adres varsa etiket çizilmez'), __('adres'), 12000, 0, 200000, ['scene3d.CFG.labelLimit']]
  ];

  var DEFS = RAW.map(function (r) {
    var d = { key: r[0], group: r[0].split('.')[0], rule: r[1], label: r[2], unit: r[3], def: r[4], min: r[5], max: r[6], binds: r[7] };
    d.type = typeof r[4] === 'boolean' ? 'bool' : typeof r[4] === 'string' ? 'text' : 'number';
    d.nullable = r[4] === null;
    return d;
  });
  var BY = {}; DEFS.forEach(function (d) { BY[d.key] = d; });

  var values = {};   // yalnız varsayılandan farklı olanlar

  function resolve(path) {
    var parts = path.split('.'), o = WDL;
    for (var i = 0; i < parts.length - 1; i++) { o = o && o[parts[i]]; if (o === undefined || o === null) return null; }
    return { obj: o, key: parts[parts.length - 1] };
  }
  function parseList(s) { return String(s).split(/[,;\s]+/).map(Number).filter(function (x) { return isFinite(x) && String(x) !== ''; }); }

  /** Değer denetimi. Dönüş: { ok, value, error } — value normalleştirilmiş değer */
  function check(key, v) {
    var d = BY[key]; if (!d) return { ok: false, error: __('Bilinmeyen parametre: {0}', [key]) };
    if (d.type === 'bool') { if (typeof v !== 'boolean') return { ok: false, error: __('{0}: evet/hayır olmalı', [d.label]) }; return { ok: true, value: v }; }
    if (d.type === 'text') {
      var l = parseList(v); if (!l.length || l.some(function (x) { return x < 0 || x > 24; })) return { ok: false, error: __('{0}: 0–24 arası saatler, virgülle (ör. 12, 14, 16)', [d.label]) };
      return { ok: true, value: l.join(', ') };
    }
    if (v === null || v === undefined || v === '') { if (d.nullable) return { ok: true, value: null }; return { ok: false, error: __('{0}: boş bırakılamaz', [d.label]) }; }
    var n = Number(v); if (!isFinite(n)) return { ok: false, error: __('{0}: sayı olmalı', [d.label]) };
    if (d.min !== null && n < d.min) return { ok: false, error: __('{0}: en az {1} {2}', [d.label, d.min, d.unit]) };
    if (d.max !== null && n > d.max) return { ok: false, error: __('{0}: en çok {1} {2}', [d.label, d.max, d.unit]) };
    return { ok: true, value: n };
  }

  function get(key) { var d = BY[key]; if (!d) return undefined; return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : d.def; }
  function isDefault(key) { return !Object.prototype.hasOwnProperty.call(values, key); }

  /** Tüm değerleri hedeflerine yazar. Yüklü olmayan modül/ekran hedefi atlanır (Node'da ekran hedefleri yoktur). */
  function apply() {
    var written = 0;
    DEFS.forEach(function (d) {
      var v = get(d.key);
      d.binds.forEach(function (b) {
        var path = typeof b === 'string' ? b : b[0], mod = typeof b === 'string' ? null : b[1], t = resolve(path); if (!t) return;
        t.obj[t.key] = mod === 'list' ? parseList(v) : typeof mod === 'number' && v !== null ? Math.round(v * mod * 1e9) / 1e9 : v; written++;
      });
    });
    return written;
  }

  function set(key, v) {
    var c = check(key, v); if (!c.ok) throw new Error(c.error);
    var d = BY[key];
    if (c.value === d.def) delete values[key]; else values[key] = c.value;
    if (key === 'slot.aShare' || key === 'slot.bShare') { if (get('slot.aShare') >= get('slot.bShare')) { delete values[key]; throw new Error(__('A eşiği B eşiğinden küçük olmalı.')); } }
    if (key === 'calib.good' || key === 'calib.fair') { if (get('calib.good') >= get('calib.fair')) { delete values[key]; throw new Error(__('"Güvenilir" eşiği "orta" eşiğinden küçük olmalı.')); } }
    apply(); return c.value;
  }
  function reset(key) { if (key) delete values[key]; else values = {}; apply(); }

  /**
   * Değer kümesini yükler (kayıtlı ayar ya da içe aktarılan dosya). Geçersiz ve bilinmeyen anahtarlar atlanır, raporlanır.
   * Dönüş: { applied, skipped: [{ key, error }] }
   */
  function load(obj, replace) {
    var skipped = [], n = 0, next = replace === false ? Object.assign({}, values) : {};
    Object.keys(obj || {}).forEach(function (k) {
      var c = check(k, obj[k]); if (!c.ok) { skipped.push({ key: k, error: c.error }); return; }
      if (c.value === BY[k].def) delete next[k]; else next[k] = c.value; n++;
    });
    var a = next['slot.aShare'] !== undefined ? next['slot.aShare'] : BY['slot.aShare'].def, b = next['slot.bShare'] !== undefined ? next['slot.bShare'] : BY['slot.bShare'].def;
    if (a >= b) { delete next['slot.aShare']; delete next['slot.bShare']; skipped.push({ key: 'slot.aShare', error: __('A eşiği B eşiğinden küçük olmalı; ikisi de varsayılana döndü') }); }
    var g = next['calib.good'] !== undefined ? next['calib.good'] : BY['calib.good'].def, f = next['calib.fair'] !== undefined ? next['calib.fair'] : BY['calib.fair'].def;
    if (g >= f) { delete next['calib.good']; delete next['calib.fair']; skipped.push({ key: 'calib.good', error: __('"Güvenilir" eşiği "orta" eşiğinden küçük olmalı; ikisi de varsayılana döndü') }); }
    values = next; apply();
    return { applied: n, skipped: skipped };
  }

  /** Varsayılandan farklı değerler (saklama için) */
  function overrides() { return Object.assign({}, values); }

  /** Paylaşılabilir parametre seti dosyası: TÜM değerler (varsayılanlar dahil), okunur olsun diye ad ve birimle */
  function exportSet(name) {
    var all = {}; DEFS.forEach(function (d) { all[d.key] = get(d.key); });
    return { format: FORMAT, schemaVersion: SCHEMA, name: name || __('Parametre seti'), exportedAt: new Date().toISOString(), app: __('Warehouse Decision Lab'), values: all,
      legend: DEFS.map(function (d) { return { key: d.key, rule: d.rule, label: d.label, unit: d.unit, default: d.def }; }) };
  }
  /** Dosya metnini doğrular ve yükler. Dönüş: load() sonucu + name */
  function importSet(text) {
    var b; try { b = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error(__('Dosya okunamadı: geçerli JSON değil.')); }
    if (!b || b.format !== FORMAT || typeof b.values !== 'object' || !b.values) throw new Error(__('Dosya bir WDL parametre seti değil (format {0} olmalı).', [FORMAT]));
    if (b.schemaVersion > SCHEMA) throw new Error(__('Parametre seti daha yeni bir sürümle üretilmiş (şema {0}).', [b.schemaVersion]));
    var r = load(b.values, true); r.name = String(b.name || '').slice(0, 120); return r;
  }

  /**
   * Plan düzeyindeki süre ayarını (simViews.state.time) parametre setine döndürür; toplama tipleri, bölgeler ve kalibrasyon kaydı korunur.
   * Dönüş: yeni time nesnesi.
   */
  function planTime(current) {
    var TM = WDL.timeModel, fresh = TM.normalize({}), cur = current || {};
    fresh.pickTypes = cur.pickTypes || []; fresh.zones = cur.zones || []; fresh.split = cur.split || fresh.split;
    fresh.profile = cur.profile && fresh.profiles[cur.profile] ? cur.profile : fresh.profile;
    fresh.ordersPerDay = cur.ordersPerDay === undefined ? fresh.ordersPerDay : cur.ordersPerDay; fresh.pickers = cur.pickers === undefined ? fresh.pickers : cur.pickers;
    fresh.obsLinesPerShift = cur.obsLinesPerShift === undefined ? fresh.obsLinesPerShift : cur.obsLinesPerShift;
    return fresh;
  }

  WDL.params = { FORMAT: FORMAT, GROUPS: GROUPS, DEFS: DEFS, byKey: BY, get: get, set: set, reset: reset, isDefault: isDefault, check: check, load: load, apply: apply,
    overrides: overrides, exportSet: exportSet, importSet: importSet, planTime: planTime, resolve: resolve };
})(globalThis.WDL = globalThis.WDL || {});
