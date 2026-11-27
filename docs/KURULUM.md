# TRACDEX — Kurulum ve Kullanım Rehberi

## 1. Kurulum

1. Google Drive'da yeni bir **Google E-Tablo** açın.
2. **Uzantılar → Apps Script**'e tıklayın.
3. `Kod.gs` dosyasının içeriğini silip `src/Code.gs`'nin tamamını yapıştırın.
4. Sol menüde **+ → HTML** ile `Index` adında bir dosya oluşturun ve `src/Index.html`'in tamamını yapıştırın.
   Yapıştırdıktan sonra Ctrl+End ile en alta inin: dosya `</html>` ile bitmeli.
5. **Ctrl+S** ile kaydedin.
6. **Kod.gs** açıkken üstteki listeden **`kurulum`** fonksiyonunu seçip **▶ Çalıştır**'a basın ve izinleri onaylayın
   (Gelişmiş → "... projesine git" → Tümünü seç → Devam).
7. **Yürütme günlüğü**'nde ana yönetici şifresi görünür: `Kullanıcı adı: admin | Geçici şifre: ...`
8. **Dağıt → Yeni dağıtım → ⚙️ → Web uygulaması**:
   - Şu kullanıcı olarak yürüt: **Ben**
   - Erişimi olan kullanıcılar: **Herkes**
9. Verilen `.../exec` adresi sistemin giriş adresidir. Öğrencilere bu adresi gönderin.

### clasp ile kurulum (isteğe bağlı)

Komut satırını tercih edenler [clasp](https://github.com/google/clasp) ile `src/` klasörünü doğrudan gönderebilir:

```bash
npm install -g @google/clasp
clasp login
clasp create --type sheets --title "TRACDEX" --rootDir src
clasp push
```

`.clasp.json` proje kimliği içerdiği için depoya eklenmez (`.gitignore`).
Ardından editörde `kurulum`'u çalıştırıp web uygulaması olarak dağıtın (adım 6–9).

## 2. Güncelleme

Kodu değiştirdikten sonra değişiklik yayına kendiliğinden geçmez:
**Dağıt → Dağıtımları yönet → ✏️ → Sürüm: Yeni sürüm → Dağıt.** (URL aynı kalır.)
"Yeni dağıtım" yeni bir URL oluşturur; güncellemelerde kullanmayın.

## 3. İlk kullanım

1. `admin` ve günlükteki şifreyle girin, **Hesap ve paylaşım** sekmesinden şifrenizi değiştirin.
2. **Yönetici hesapları** bölümünden öğretim üyesine kendi kullanıcı adı ve şifresiyle bir hesap açın.
   "E-Tabloyu paylaş" işaretliyse E-Tablo ve dosya klasörü de onun Google hesabıyla paylaşılır.
3. **Dönem ve dersler** sekmesinden dönemi ve dersleri ekleyin.
4. **Öğrenciler** sekmesinden öğrenci ekleyin (tek tek, JSON ile toplu ya da "Üye ol" kayıtlarını onaylayarak).
5. Dersin **Öğrenciler** düğmesiyle öğrencileri derslere atayın.

## 4. Veri yapısı

E-Tablodaki sayfalar ilk kullanımda otomatik oluşur; yeni sürümde eklenen sütunlar kendiliğinden eklenir.

| Sayfa | İçerik |
|---|---|
| `Ogrenciler` | Öğrenci bilgileri, şifre özeti (açık şifre değil), onay durumu |
| `Donemler` | Dönem adı, başlangıç/bitiş, aktif dönem |
| `Dersler` | Ders kodu, adı, bağlı olduğu dönem |
| `Kayitlar` | Hangi öğrencinin hangi derse atandığı |
| `Materyaller` | Derslere yüklenen materyaller (tür, ay, dosya ya da bağlantı) |
| `Dosyalar` | Derse bağlı olmayan genel dosyalar |
| `Yoneticiler` | Ek yönetici hesapları |
| `Log` | İşlem kayıtları |

Drive'daki dosyalar **Öğrenci Takip - Dosyalar** klasöründe `Dönem / Ders / Öğrenci` düzeninde tutulur.
Bir ders klasörüne sağ tıklayıp **İndir** denirse o dersin bütün dosyaları zip olarak iner.

**Önemli:** E-Tabloda değer düzenlemek sorun değildir, ancak sütun başlıklarının adını değiştirmek
ya da sütun silmek sistemi bozar.

## 5. Ayarlar (`src/Code.gs` başı, `CONFIG`)

| Ayar | Varsayılan | Açıklama |
|---|---|---|
| `MAX_MATERIAL_MB` | 20 | Ders materyali boyut sınırı |
| `MAX_FILE_MB` | 10 | Genel dosya boyut sınırı |
| `KAYIT_SAATLIK_LIMIT` | 40 | "Üye ol" ile saatte alınabilecek en fazla kayıt |
| `KAYIT_BILDIRIM` | true | Yeni kayıtta ana yöneticiye e-posta gitsin mi |
| `ICE_AKTARMA_LIMIT` | 300 | JSON ile tek seferde eklenebilecek en fazla öğrenci |

Materyal türleri ve kabul edilen uzantılar `MATERIAL_TYPES` içinde tanımlıdır.

## 6. Editörden çalıştırılabilecek fonksiyonlar

- `kurulum`: ilk kurulum (sayfalar, Drive klasörü, ana yönetici şifresi)
- `adminSifresiniSifirla`: ana yönetici şifresi unutulursa yeni şifre üretir (Yürütme günlüğünde görünür)
- `haftalikRaporuKur`: her Pazartesi 09:00'da özet raporu ana yönetici e-postasına gönderir

## 7. JSON ile toplu öğrenci ekleme

Öğrenciler sekmesindeki "JSON ile toplu öğrenci ekle" alanına dosya sürüklenir. Alan adları esnek okunur
(`numara/no/ogrenciNo`, `ad/adi`, `soyad/soyadi`, `adSoyad`, `email/eposta`, `sinif/grup`). Alan adları anlamsızsa
(ör. okul bilgi sisteminin `Text12`, `Text14` çıktısı) sistem alanları değerlerinden tanır; tahmin
"Alan eşleştirme" bölümünden elle düzeltilebilir. Tekrar eden kayıtlar otomatik atlanır.
Örnek: [`ornekler/ornek-ogrenciler.json`](../ornekler/ornek-ogrenciler.json).

Numaraları tırnak içinde yazın (`"0231..."`); tırnaksız sayılarda baştaki sıfırlar kaybolur.

## 8. Sık karşılaşılan sorunlar

| Belirti | Sebep ve çözüm |
|---|---|
| `SyntaxError: Unexpected token '<'` (Kod.gs) | Kod.gs'ye HTML yapıştırılmış. Kod.gs `/**` ile, Index.html `<!DOCTYPE html>` ile başlamalı. |
| Girişten sonra boş beyaz sayfa, adres `userCodeAppPanel` | Index.html eksik yapıştırılmış ya da yanlış adres açılmış. Sayfanın üstündeki kırmızı kutu sebebi gösterir; giriş adresi `/exec` ile bitmeli. |
| Değişiklikler görünmüyor | Yeni sürüm dağıtılmamış: Dağıtımları yönet → Yeni sürüm. |
| Öğrenci "bulunamadı" | `Ogrenciler` sayfasının başına elle sütun eklenmiş olabilir; fazladan sütunları silin. |

## 9. Sınırlar

- E-posta kotası: Gmail hesabında günde yaklaşık 100, Google Workspace'te yaklaşık 1500 e-posta.
- Tarayıcıdan yükleme nedeniyle 20 MB'tan büyük dosyalar sorun çıkarabilir; büyük projeler için kodun
  GitHub'a konup bağlantı paylaşılması önerilir.
