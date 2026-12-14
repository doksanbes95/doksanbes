# DOKSANBES

Maç analiz & tahmin uygulaması — **kişisel kullanım PWA** (kullanıcı: doksanbes).

Siyah/lacivert/zazmiran paletli, iOS kalitesinde animasyonlara sahip, tamamen
istemci tarafında çalışan (IndexedDB + Service Worker) bir uygulamadır.

## Çalıştırma

```bat
baslat.bat          ← Windows: sunucuyu başlatır ve tarayıcıda açar
```

veya elle:

```bash
cd doksanbes
python -m http.server 8010
# → http://localhost:8010
```

> PWA/Service Worker yalnızca `http://` veya `https://` üzerinde çalışır;
> dosyayı `file://` ile açmak yeterli değildir.

## Giriş (kişisel)

| Alan | Değer |
|------|-------|
| Kullanıcı adı | `doksanbes` |
| Şifre | `414005` |

**HESAP** sekmesinden giriş yapılır. Giriş sonrası yönetim paneli açılır:
maç ekleme/düzenleme/silme, yayınla/taslak/arşiv, tahmin başına sonuçlandırma
(Kazandı/Kaybetti/İptal/Beklemede), gerçek istatistik, değişim geçmişi,
duyuru bildirimi ve etkinlik yönetimi.

## Özellikler

- **Maçlar** — filtre çipleri, arama, lig seçici, detay sayfası; favoriler
  kalıcıdır (IndexedDB).
- **Cüzdan** — toplam bakiye (elle artır/azalt), maç bazlı bahis analizi:
  her maç için yatırılan tutar, oran ve kazanç/kayıp. Sonuçlar **maç
  tahminlerinin gerçek sonuçlandırmasından türetilir**; bakiye bağımsızdır.
- **Etkinlik** — admin'in adım adım tahmin yarışmaları (ör. 1.20/10 adım,
  1.50/15 adım); kullanıcı katılır, dikey nokta-zaman çizelgesinde her adımın
  durumunu (kazandı/kayıp/bekliyor) görür. Etkinliklerde **giriş ücreti** var
  (yalnızca 1. adımda gösterilir, paradan tahsil edilmez) ve admin adım
  ilerledikçe **Toplam Kazanç** tutarını kart üzerindeki hızlı alandan
  (veya etkinlik formundan) günceller; tutar kullanıcı kartında ve etkinlik
  detayında görünür.
- **Bildirimler** — tercih edilebilir (yeni maç / sonuç / duyuru / maç saati).
- **Şeffaflık** — başarı oranı = kazanan ÷ (kazanan + kaybeden); iptal ve
  beklemedekiler hariç. Hiçbir tahmin kesin tutma garantisi vermez.
- **Beta karşılaması** — ilk açılışta beta + şeffaflık duyurusu gösterilir.
- **Veri yönetimi (Yedekleme)** — HESAP → *Veri*: tüm tabloların (maçlar,
  tahminler, favoriler, cüzdan, bahisler, etkinlikler, ayarlar) tek dosyalık
  **JSON yedeği** indirilir ve aynı dosyayla **geri yüklenir** (mevcut veriler
  silinir, önizleme + onay istenir). Ayrıca bahisler ve maçlar **Excel uyumlu
  CSV** olarak dışa aktarılır. Yedekler yalnızca cihazda üretilir.

## Teknik yapı

```
doksanbes/
├── index.html          arayüz iskeleti (sekmeler, sayfalar, sheet'ler)
├── style.css           tasarım sistemi + tüm bileşen stilleri
├── app.js              kullanıcı arayüzü (Maçlar/Favoriler/Cüzdan/Etkinlik)
├── admin.js            giriş + yönetim paneli (kişisel: doksanbes/414005)
├── db.js               IndexedDB katmanı (doksanbes v3) + BroadcastChannel
├── sw.js               Service Worker (önbellek: doksanbes-v4)
├── manifest.webmanifest PWA manifesti
├── logo.png / icon-192 / icon-512 / apple-touch-icon / favicon
└── baslat.bat          tek tıkla yerel sunucu
```

**IndexedDB tabloları (v3):** `matches`, `predictions`, `favorites`,
`notifications`, `result_history`, `admin_logs`, `settings`, `events`,
`event_joins`, `bets`.

**Veri akışı:** `DB.*` → `Bus` (BroadcastChannel `doksanbes`) → görünüm
yenileme. Aynı sekmede mesaj kendine gelmediği için işlemler sonrası manuel
`refresh()` çağrılır.

**Demo veriler:** Yönetim paneli → **↺ Demo** butonu sabit ID'lerle yeniden
yüker (idempotent; kişisel maçlar silinmez).

## Üretim notları

- Parola koda gömülüdür (kişisel prototip). Yayında **mutlaka** sunucu tarafında
  hash + rol kontrolü yapılmalıdır — kod içindeki uyarı korunmuştur.
- Tahmin/analizler olasılık yorumudur; kimse maç sonucunu önceden bilemez.
