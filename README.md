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

4. Ortak kayıt için: proje > **Storage** > **Create Database** > **Upstash for Redis** (ücretsiz plan), projeye bağla.
5. **Deployments** > son dağıtım > **Redeploy** (veritabanı ayarları ancak yeni dağıtımda devreye girer).

Yönetim şifresi `api/data.js` içinde özet olarak durur; şifrenin kendisi yalnızca yerel `YONETIM-SIFRESI.txt` dosyasında (GitHub'a gönderilmez).

GitHub Pages ve Vercel aynı anda açık kalabilir: iki adres de aynı odalara ve aynı ortak kayda bağlanır.

Yerelde denemek için: `python -m http.server 8123` ve `http://localhost:8123/admin.html`.
Yerelde açılan oyunun QR kodu canlı siteye gider (`js/host.js` içindeki `SITE_URL`). Telefonlar katılabilir, ama önce son değişiklikler push'lanmış olmalı.

## Nasıl çalışıyor

- Oyunun durumu `admin.html` açık olan tarayıcıdadır. O sekme oyun boyunca açık kalmalı. Yenilenirse oyun kaldığı yerden sürer.
- Mesajlar `js/net.js` içindeki (istemci: `js/mqtt-lite.js`) iki açık MQTT aktarıcısından (EMQX ve HiveMQ) aynı anda geçer. Ücretsizdirler ama çalışma garantisi vermezler. Kendi aktarıcını kullanmak için `BROKERS` listesini değiştir.
- Okul veya şirket ağı 8084 ve 8884 portlarını engelliyorsa telefon interneti (hotspot) kullan.
- Quizler ve sonuçlar ortak kayıtta (Vercel `api/data.js` + Upstash Redis) durur: hangi bilgisayardan girilirse girilsin aynı liste görünür, güncellemeler silmez. Yönetim paneli şifreyle korunur.
- Her değişiklik önce tarayıcıya yazılır, sonra ortak kayda gönderilir. Bağlantı yoksa bekler ve kendiliğinden yeniden dener.
- Silinen quiz ve sonuçlar yok olmaz, Redis'te `ak:trash:*` altında saklanır; gerektiğinde geri alınabilir.

## Sınırlar

Mesajlar 6 haneli oda kodundan türetilen anahtarla şifrelenir. Bu, sınıf ve etkinlik için yeterlidir, ama oda kodunu bilen teknik biri sahte mesaj gönderebilir. Notlu sınav veya hassas bilgi için kullanma.
