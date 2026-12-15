# AgroKahoot

GitHub Pages üzerinde çalışan, QR kodla katılınan canlı quiz. Sunucu, üyelik ve derleme adımı yok.

- `index.html`: oyuncuların telefondan açtığı sayfa (QR buraya gider)
- `admin.html`: soru hazırlama, oyunu yönetme, sonuçlar

## Yayınlama

1. Bu klasörü bir GitHub deposuna gönder.
2. Depoda Settings > Pages > Source: "Deploy from a branch", dal `main`, klasör `/ (root)`.
3. `https://agrokahoot.vercel.app/admin.html` (ya da GitHub Pages adresi) aç, quiz hazırla, Başlat'a bas.

### Vercel

1. vercel.com'da GitHub hesabınla giriş yap, **Add New > Project** ile `AgroKahoot` deposunu içe aktar.
2. Framework Preset: **Other**. Build Command ve Output Directory boş kalır, derleme adımı yok.
3. **Deploy**. Bundan sonra her push'ta site kendiliğinden güncellenir. Ayarlar `vercel.json` içinde.

GitHub Pages ve Vercel aynı anda açık kalabilir: iki adres de aynı odalara bağlanır.

Yerelde denemek için: `python -m http.server 8123` ve `http://localhost:8123/admin.html`.
Yerelde açılan oyunun QR kodu canlı siteye gider (`js/host.js` içindeki `SITE_URL`). Telefonlar katılabilir, ama önce son değişiklikler push'lanmış olmalı.

## Nasıl çalışıyor

- Oyunun durumu `admin.html` açık olan tarayıcıdadır. O sekme oyun boyunca açık kalmalı. Yenilenirse oyun kaldığı yerden sürer.
- Mesajlar `js/net.js` içindeki (istemci: `js/mqtt-lite.js`) iki açık MQTT aktarıcısından (EMQX ve HiveMQ) aynı anda geçer. Ücretsizdirler ama çalışma garantisi vermezler. Kendi aktarıcını kullanmak için `BROKERS` listesini değiştir.
- Okul veya şirket ağı 8084 ve 8884 portlarını engelliyorsa telefon interneti (hotspot) kullan.
- Sorular ve sonuçlar yalnızca o tarayıcıda saklanır. Tarayıcı verisi silinirse gider; quizleri JSON, sonuçları CSV olarak indir.

## Sınırlar

Mesajlar 6 haneli oda kodundan türetilen anahtarla şifrelenir. Bu, sınıf ve etkinlik için yeterlidir, ama oda kodunu bilen teknik biri sahte mesaj gönderebilir. Notlu sınav veya hassas bilgi için kullanma.
