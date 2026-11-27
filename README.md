# TRACDEX

**Akademik süreç ve öğrenci takip sistemi.** Öğrenciler derslerine aylık rapor, kaynak kod, web sitesi,
tez önerisi, tez ve sunum yükler; öğretim üyesi bunların hepsini dönem ve ders bazında tek ekrandan takip eder.

Kahramanmaraş Sütçü İmam Üniversitesi Bilgisayar Mühendisliği Bölümü'nde kullanılmak üzere geliştirildi.
Google Apps Script ile yazıldı; veriler Google E-Tablo'da, dosyalar Google Drive'da tutulur.
Ayrı bir sunucu, veritabanı ya da barındırma ücreti gerektirmez.

![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2020-F7DF1E)
![Lisans](https://img.shields.io/badge/lisans-tüm%20hakları%20saklıdır-lightgrey)

## Özellikler

### Yönetici (öğretim üyesi)
- **Genel bakış paneli:** haftalık yükleme grafiği, ders tamamlanma oranları, son yüklemeler akışı,
  materyal türü dağılımı ve yapılacaklar listesi (onay bekleyen kayıtlar, bu ayın raporunu yüklemeyenler vb.)
- **Öğrenci yönetimi:** ekleme, düzenleme, pasifleştirme, şifre sıfırlama; JSON dosyasından toplu aktarma
  (alan adları anlamsız olsa bile değerlerden otomatik tanıma ve alan eşleştirme)
- **Üye ol onayı:** öğrencilerin kendi kayıtlarını onaylama ya da reddetme; kaydı açıp kapatma
- **Dönem ve ders yönetimi:** dönem tanımlama, aktif dönem seçme, ders açma, öğrencileri derslere atama
- **Materyal takibi:** dönem / ders / tür / öğrenci filtresi ve öğrenci × materyal türü takip tablosu
- **Raporlama:** dönem raporunu Excel'de açılan dosya olarak indirme, özet raporu e-postayla gönderme,
  haftalık otomatik rapor
- **Toplu e-posta:** tüm öğrencilere, hiç yükleme yapmayanlara, bu ayın raporunu yüklemeyenlere ya da tek öğrenciye
- **Paylaşım ve yetki:** E-Tabloyu ve Drive klasörünü Google hesaplarıyla paylaşma; ek yönetici hesapları

### Öğrenci
- Atandığı dersleri görme ve her derse 6 tür materyal yükleme (aylık rapor, kaynak kod, web sitesi,
  tez önerisi, tez, sunum); web sitesi için bağlantı ya da .zip
- Sürükle-bırak dosya yükleme, yüklenenleri indirme ve silme
- **Üye ol** (yönetici onaylı) ve **Şifremi unuttum** (e-postaya 6 haneli kod)

### Güvenlik
- Şifreler tuzlanmış SHA-256 özeti olarak saklanır, açık metin tutulmaz
- 5 hatalı girişte 15 dakikalık kilit, 6 saatlik oturum süresi
- Şifre sıfırlama kodu 15 dakika geçerli, en fazla 5 deneme
- Üye ol için saatlik kayıt sınırı ve bot tuzağı
- Öğrenciler yalnızca kendi dosyalarına ve atandıkları derslere erişebilir

## Mimari

```
Tarayıcı (Index.html)  ──google.script.run──▶  Apps Script (Code.gs)
                                                  │
                         ┌────────────────────────┼────────────────────────┐
                         ▼                        ▼                        ▼
                 Google E-Tablo            Google Drive               Gmail (MailApp)
        (öğrenci, dönem, ders, kayıt,   Dönem / Ders / Öğrenci     (giriş bilgileri, kodlar,
         materyal, yönetici, log)          klasör düzeni           hatırlatma ve raporlar)
```

| Dosya | Açıklama |
|---|---|
| [`src/Code.gs`](src/Code.gs) | Sunucu tarafı: oturum, yetki, öğrenci/dönem/ders/materyal işlemleri, e-posta, raporlama |
| [`src/Index.html`](src/Index.html) | Arayüz: giriş ekranı, yönetici ve öğrenci panelleri (HTML, CSS ve JavaScript tek dosyada) |
| [`src/appsscript.json`](src/appsscript.json) | Apps Script proje ayarları (saat dilimi, çalışma ortamı, web uygulaması erişimi) |
| [`docs/KURULUM.md`](docs/KURULUM.md) | Adım adım kurulum, güncelleme ve ayarlar |
| [`ornekler/ornek-ogrenciler.json`](ornekler/ornek-ogrenciler.json) | JSON ile toplu öğrenci ekleme için örnek dosya |

## Hızlı kurulum

1. Yeni bir Google E-Tablo açın ve **Uzantılar → Apps Script**'e girin.
2. `Kod.gs` içine `src/Code.gs`'yi yapıştırın; **+ → HTML** ile `Index` adlı dosya açıp `src/Index.html`'i yapıştırın.
3. `kurulum` fonksiyonunu çalıştırın; Yürütme günlüğünde ana yönetici şifresi görünür.
4. **Dağıt → Yeni dağıtım → Web uygulaması** (Ben olarak yürüt, erişim: Herkes) ile yayınlayın.

Ayrıntılar ve sık karşılaşılan sorunlar için [docs/KURULUM.md](docs/KURULUM.md).

## Geliştirici

**Mervecan Cengiz** — Kahramanmaraş Sütçü İmam Üniversitesi, Bilgisayar Mühendisliği

© 2026 Mervecan Cengiz. Tüm hakları saklıdır.
