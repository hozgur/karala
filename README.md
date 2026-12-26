# Karala

Tarayıcıda oynanan bir nonogram (kare karalamaca) oyunu. Bulmacaların resimleri yerelde çalışan bir görsel üretim modeliyle çizilir, tasarımcı ekranında seviyeye dönüştürülür.

## Özellikler

- 10×10, 15×15, 20×20 ve 25×25 ebatlarında 50'şer bulmacalık 12 paket (toplam 600 bulmaca).
- Her bulmacanın tek çözümü vardır; çözücü bunu üretim sırasında doğrular.
- Bir satır ya da sütun tamamlanınca kalan hücrelere otomatik × konur.
- Geri al / yinele, ipucu ve denetleme.
- **Challenge modu:** boş olması gereken hücreyi doldurmak bir hak götürür; 5 hak bitince oyun biter.
- **İstatistikler:** günlük seri, çözüm takvimi, ebat ve zorluğa göre süreler, rekorlar, challenge sonuçları.
- İlerleme tarayıcıda (`localStorage`) saklanır.
- **Tasarımcı:** yeni paket üretme, beğenilmeyen resmi yeniden üretme ya da başka konuyla değiştirme, elle düzenleme.

## Çalıştırma

```bash
npm install
npm run dev
```

Ardından terminalde yazan adresi tarayıcıda aç. Hazır 600 bulmaca `levels/` klasöründen gelir; oynamak için başka bir şey gerekmez.

Diğer komutlar:

```bash
npm test          # birim testleri
npm run typecheck # tip denetimi
npm run build     # üretim derlemesi
```

## Yeni bulmaca üretme

Tasarımcıdaki üretim düğmeleri, PATH üzerinde `qwen-image` adlı yerel bir komut bekler (Qwen-Image ile 1024×1024 PNG üreten bir sarmalayıcı). Bu komut yoksa oyun ve elle düzenleme çalışır, yalnızca yeni resim üretilemez.

Yöntem: tek bir 1024×1024 görsele 16'ya kadar siluet ızgara halinde çizdirilir, görsel hücrelere bölünür, her simge hedef ebada küçültülüp eşiklenir ve tek çözümlü olana kadar onarılır.

## Yapı

| Klasör | İçerik |
|---|---|
| `src/core` | İpucu hesabı, çözücü, görselden ızgaraya dönüşüm |
| `src/game` | Oyun ekranı, seviye seçimi, ilerleme |
| `src/designer` | Tasarımcı ve paket yönetimi |
| `server` | Vite eklentisi olarak çalışan API ve üretim hattı |
| `levels` | Bulmacalar, paketler (`_packs`) ve kaynak görseller (`_sheets`) |

Ayrı bir arka uç yoktur; API, Vite geliştirme sunucusunun içinde `/api` altında çalışır.
