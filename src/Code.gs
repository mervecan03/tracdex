/**
 * TRACDEX — Akademik Süreç ve Öğrenci Takip Sistemi (v2)
 * --------------------------------------------------
 * - Ana yönetici ("admin"): her şeyi yapar ve ek yönetici hesapları (örn. hoca) tanımlar.
 * - Yönetici (hoca): kendi kullanıcı adı/şifresiyle girer; öğrenci, dönem ve ders yönetir; öğrencileri derslere atar;
 *   derslere yüklenen materyalleri dönem/ders/öğrenci/tür bazında görür;
 *   özet rapor ve e-posta gönderir; veri tablosunu başka Google hesaplarıyla paylaşır.
 * - Öğrenci: atandığı dersleri görür; her derse aylık rapor, kaynak kod, web sitesi,
 *   tez önerisi, tez (son hali) ve sunum yükler; ayrıca genel dosya yükleyebilir.
 * Veriler bağlı Google E-Tablo'da, dosyalar Drive'da tutulur.
 * Kurulum ve güncelleme adımları için KURULUM.md dosyasına bakın.
 */

const CONFIG = {
  APP_NAME: 'TRACDEX',
  SHEET_STUDENTS: 'Ogrenciler',
  SHEET_FILES: 'Dosyalar',
  SHEET_LOG: 'Log',
  SHEET_TERMS: 'Donemler',
  SHEET_COURSES: 'Dersler',
  SHEET_ENROLL: 'Kayitlar',
  SHEET_MATERIALS: 'Materyaller',
  SHEET_ADMINS: 'Yoneticiler',
  ROOT_FOLDER_NAME: 'Öğrenci Takip - Dosyalar',
  GENERAL_FOLDER_NAME: 'Genel dosyalar',
  MAX_FILE_MB: 10,      // genel dosya yükleme sınırı
  MAX_MATERIAL_MB: 20,  // ders materyali sınırı (kaynak kod / site arşivleri büyük olabilir)
  ALLOWED_EXT: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'jpg', 'jpeg', 'png', 'zip', 'rar'],
  SESSION_SECONDS: 6 * 60 * 60, // CacheService en fazla 6 saat tutar
  MAX_LOGIN_TRY: 5,
  LOCK_MINUTES: 15,
  HASH_ROUNDS: 100,
  KAYIT_SAATLIK_LIMIT: 40,   // "Üye ol" ile saatte en fazla bu kadar kayıt alınır (istenmeyen toplu kayıtlara karşı)
  KAYIT_BILDIRIM: true,      // yeni kayıtta ana yönetici e-postasına bildirim gitsin mi
  ICE_AKTARMA_LIMIT: 300     // JSON ile tek seferde eklenebilecek en fazla öğrenci
};

/** Ders materyali türleri. Uzantı listelerini buradan değiştirebilirsiniz. */
const MATERIAL_TYPES = {
  rapor: { ad: 'Aylık rapor', ext: ['pdf', 'doc', 'docx'], ayli: true },
  kod:   { ad: 'Kaynak kod', ext: ['zip', 'rar', '7z', 'tar', 'gz'] },
  web:   { ad: 'Web sitesi', ext: ['zip', 'rar', '7z'], link: true },
  oneri: { ad: 'Tez önerisi', ext: ['pdf', 'doc', 'docx'] },
  tez:   { ad: 'Tez (son hali)', ext: ['pdf', 'doc', 'docx'] },
  sunum: { ad: 'Sunum', ext: ['pdf', 'ppt', 'pptx'] }
};

const STUDENT_HEADERS = ['id', 'numara', 'ad', 'soyad', 'email', 'sinif', 'sifreHash', 'salt', 'aktif', 'klasorId', 'olusturma', 'sonGiris', 'onay', 'kayitTuru'];
const FILE_HEADERS = ['id', 'ogrenciId', 'dosyaAdi', 'mimeType', 'boyut', 'driveId', 'aciklama', 'yuklenme'];
const LOG_HEADERS = ['tarih', 'kullanici', 'islem', 'detay'];
const TERM_HEADERS = ['id', 'ad', 'baslangic', 'bitis', 'aktif', 'klasorId', 'olusturma'];
const COURSE_HEADERS = ['id', 'donemId', 'kod', 'ad', 'aciklama', 'klasorId', 'olusturma'];
const ENROLL_HEADERS = ['id', 'dersId', 'ogrenciId', 'tarih'];
const MATERIAL_HEADERS = ['id', 'dersId', 'ogrenciId', 'tur', 'ay', 'aciklama', 'dosyaAdi', 'mimeType', 'boyut', 'driveId', 'link', 'yuklenme'];

const ADMIN_HEADERS = ['id', 'kullaniciAdi', 'ad', 'email', 'sifreHash', 'salt', 'aktif', 'olusturma', 'sonGiris'];

const SCHEMA = {};
SCHEMA[CONFIG.SHEET_STUDENTS] = STUDENT_HEADERS;
SCHEMA[CONFIG.SHEET_FILES] = FILE_HEADERS;
SCHEMA[CONFIG.SHEET_LOG] = LOG_HEADERS;
SCHEMA[CONFIG.SHEET_TERMS] = TERM_HEADERS;
SCHEMA[CONFIG.SHEET_COURSES] = COURSE_HEADERS;
SCHEMA[CONFIG.SHEET_ENROLL] = ENROLL_HEADERS;
SCHEMA[CONFIG.SHEET_MATERIALS] = MATERIAL_HEADERS;
SCHEMA[CONFIG.SHEET_ADMINS] = ADMIN_HEADERS;

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/* =====================================================================
 * WEB APP
 * ===================================================================== */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* =====================================================================
 * EDİTÖRDEN ÇALIŞTIRILACAK FONKSİYONLAR
 * ===================================================================== */

/** İlk kurulum_ / güncelleme: sayfaları, Drive klasörünü ve admin şifresini oluşturur. */
function kurulum_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Bu script bir Google E-Tablo'ya bağlı olmalı (E-Tablo > Uzantılar > Apps Script).");
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SPREADSHEET_ID', ss.getId());

  Object.keys(SCHEMA).forEach(name => ensureSheet_(ss, name, SCHEMA[name]));
  getRootFolder_();

  if (!props.getProperty('ADMIN_EMAIL')) {
    props.setProperty('ADMIN_EMAIL', Session.getEffectiveUser().getEmail());
  }
  if (!props.getProperty('ADMIN_HASH')) {
    const pass = randomPassword_(10);
    setAdminPassword_(pass);
    Logger.log('Kurulum tamam. Kullanıcı adı: admin | Geçici şifre: ' + pass);
    Logger.log('Giriş yaptıktan sonra Hesap sekmesinden şifrenizi değiştirin.');
  } else {
    Logger.log('Kurulum güncellendi. Yeni sayfalar eklendi, admin şifresi değişmedi.');
  }
}

/** Admin şifresini unutursanız çalıştırın; yeni geçici şifre Yürütme günlüğüne yazılır. */
function adminSifresiniSifirla_() {
  const pass = randomPassword_(10);
  setAdminPassword_(pass);
  Logger.log('Yeni admin şifresi: ' + pass);
}

/** Her Pazartesi 09:00'da admin'e özet rapor gönderen zamanlayıcıyı kurar. */
function haftalikRaporuKur_() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['haftalikRaporGonder', 'haftalikRaporGonder_'].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('haftalikRaporGonder_')
    .timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).create();
  Logger.log('Haftalık rapor zamanlayıcısı kuruldu.');
}

/** Zamanlayıcının çağırdığı fonksiyon. */
function haftalikRaporGonder_() {
  sendReport_(PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL'));
}

/* =====================================================================
 * OTURUM
 * ===================================================================== */

function login(kullanici, sifre) {
  kullanici = String(kullanici || '').trim();
  sifre = String(sifre || '');
  if (!kullanici || !sifre) throw new Error('Kullanıcı adı ve şifre gerekli.');

  const cache = CacheService.getScriptCache();
  const failKey = 'fail_' + kullanici.toLowerCase();
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= CONFIG.MAX_LOGIN_TRY) {
    throw new Error('Çok fazla hatalı deneme. ' + CONFIG.LOCK_MINUTES + ' dakika sonra tekrar deneyin.');
  }

  let session = null;
  if (kullanici.toLowerCase() === 'admin') {
    const p = PropertiesService.getScriptProperties();
    const salt = p.getProperty('ADMIN_SALT');
    if (salt && hash_(sifre, salt) === p.getProperty('ADMIN_HASH')) {
      session = { role: 'admin', id: 'admin', name: 'Ana yönetici', owner: true };
    }
  } else if (findAdmin_(kullanici)) {
    const a = findAdmin_(kullanici);
    if (isTrue_(a.aktif) && a.salt && hash_(sifre, a.salt) === a.sifreHash) {
      session = { role: 'admin', id: a.id, name: String(a.ad), owner: false };
      updateRow_(CONFIG.SHEET_ADMINS, a._row, { sonGiris: new Date() });
    }
  } else {
    const st = findStudent_('numara', kullanici);
    if (st && isPending_(st)) {
      throw new Error('Kaydınız henüz onaylanmadı. Onaylandığında giriş bilgileriniz e-posta adresinize gönderilecek.');
    }
    if (st && isTrue_(st.aktif) && st.salt && hash_(sifre, st.salt) === st.sifreHash) {
      session = { role: 'student', id: st.id, name: st.ad + ' ' + st.soyad };
      updateRow_(CONFIG.SHEET_STUDENTS, st._row, { sonGiris: new Date() });
    }
  }

  if (!session) {
    cache.put(failKey, String(fails + 1), CONFIG.LOCK_MINUTES * 60);
    throw new Error('Kullanıcı adı veya şifre hatalı.');
  }
  cache.remove(failKey);

  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('s_' + token, JSON.stringify(session), CONFIG.SESSION_SECONDS);
  log_(session.name, 'Giriş', '');
  return Object.assign({ token: token, role: session.role, name: session.name, owner: !!session.owner }, publicConfig_());
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove('s_' + token);
  return true;
}

/** Sayfa yenilendiğinde oturumun hâlâ geçerli olup olmadığını kontrol eder. */
function getSession(token) {
  const s = session_(token, true);
  if (s && s.role === 'admin' && !s.owner && !activeAdmin_(s.id)) { logout(token); return null; }
  return s ? Object.assign({ role: s.role, name: s.name, owner: !!s.owner }, publicConfig_()) : null;
}

function changePassword(token, eski, yeni) {
  const s = session_(token);
  yeni = String(yeni || '');
  if (yeni.length < 6) throw new Error('Yeni şifre en az 6 karakter olmalı.');

  if (s.role === 'admin' && s.owner) {
    const p = PropertiesService.getScriptProperties();
    if (hash_(String(eski || ''), p.getProperty('ADMIN_SALT')) !== p.getProperty('ADMIN_HASH')) {
      throw new Error('Mevcut şifre hatalı.');
    }
    setAdminPassword_(yeni);
  } else if (s.role === 'admin') {
    const a = requireAdmin_(token) && activeAdmin_(s.id);
    if (hash_(String(eski || ''), a.salt) !== a.sifreHash) throw new Error('Mevcut şifre hatalı.');
    const salt = Utilities.getUuid();
    updateRow_(CONFIG.SHEET_ADMINS, a._row, { salt: salt, sifreHash: hash_(yeni, salt) });
  } else {
    const st = getStudent_(s.id);
    if (hash_(String(eski || ''), st.salt) !== st.sifreHash) throw new Error('Mevcut şifre hatalı.');
    const salt = Utilities.getUuid();
    updateRow_(CONFIG.SHEET_STUDENTS, st._row, { salt: salt, sifreHash: hash_(yeni, salt) });
  }
  log_(s.name, 'Şifre değiştirdi', '');
  return true;
}

/* =====================================================================
 * ADMIN — GENEL
 * ===================================================================== */

function adminGetStats(token) {
  requireAdmin_(token);
  const students = readAll_(CONFIG.SHEET_STUDENTS);
  const files = readAll_(CONFIG.SHEET_FILES);
  const materials = readAll_(CONFIG.SHEET_MATERIALS);
  const term = activeTerm_();
  const courses = term ? readAll_(CONFIG.SHEET_COURSES).filter(c => c.donemId === term.id) : [];
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const recent = files.concat(materials).filter(x => new Date(x.yuklenme).getTime() >= weekAgo).length;
  return {
    toplam: students.length,
    aktif: students.filter(s => isTrue_(s.aktif)).length,
    ders: courses.length,
    materyal: materials.length,
    dosya: files.length,
    son7: recent,
    kota: MailApp.getRemainingDailyQuota(),
    aktifDonem: term ? String(term.ad) : '',
    bekleyen: students.filter(isPending_).length,
    kayitAcik: registrationOpen_(),
    adminEmail: PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL') || ''
  };
}

/* =====================================================================
 * ADMIN — GENEL BAKIŞ (ana sayfa panosu)
 * ===================================================================== */

/** Ana sayfadaki kartlar, grafikler, ders tamamlanma, son yüklemeler ve yapılacaklar için tek seferde veri döndürür. */
function adminDashboard(token) {
  requireAdmin_(token);
  const students = readAll_(CONFIG.SHEET_STUDENTS);
  const mats = readAll_(CONFIG.SHEET_MATERIALS);
  const files = readAll_(CONFIG.SHEET_FILES);
  const allCourses = readAll_(CONFIG.SHEET_COURSES);
  const enroll = readAll_(CONFIG.SHEET_ENROLL);
  const term = activeTerm_();
  const courses = term ? allCourses.filter(c => c.donemId === term.id) : [];
  const sIdx = indexBy_(students), cIdx = indexBy_(allCourses);
  const typeKeys = Object.keys(MATERIAL_TYPES);
  const ts = v => { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; };

  // Haftalar (Pazartesi başlangıçlı), son 8 hafta
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const start = new Date(monday); start.setDate(start.getDate() - i * 7);
    const end = new Date(start); end.setDate(end.getDate() + 7);
    weeks.push({ start: start.getTime(), end: end.getTime(), etiket: Utilities.formatDate(start, Session.getScriptTimeZone(), 'dd.MM'), rapor: 0, kod: 0, tez: 0, dosya: 0 });
  }
  const group = t => t === 'rapor' ? 'rapor' : (t === 'kod' || t === 'web') ? 'kod' : 'tez';
  mats.forEach(m => { const t = ts(m.yuklenme); const w = weeks.find(x => t >= x.start && t < x.end); if (w) w[group(m.tur)]++; });
  files.forEach(f => { const t = ts(f.yuklenme); const w = weeks.find(x => t >= x.start && t < x.end); if (w) w.dosya++; });
  const thisWeek = weeks[7], lastWeek = weeks[6];
  const sumW = w => w.rapor + w.kod + w.tez + w.dosya;

  // Materyal türü dağılımı (aktif dönem varsa yalnız onun dersleri)
  const termMats = term ? mats.filter(m => cIdx[m.dersId] && cIdx[m.dersId].donemId === term.id) : mats;
  const dagilim = typeKeys.map(k => ({ tur: k, ad: MATERIAL_TYPES[k].ad, sayi: termMats.filter(m => m.tur === k).length }));

  // Ders tamamlanma (aktif dönem)
  const ay = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM');
  let raporBekleyen = 0, raporToplam = 0;
  const dersler = courses.map(c => {
    const ids = enroll.filter(k => k.dersId === c.id).map(k => k.ogrenciId).filter(id => sIdx[id]);
    const cm = mats.filter(m => m.dersId === c.id);
    let tamam = 0, turToplam = 0, raporYok = 0;
    ids.forEach(id => {
      const mine = cm.filter(m => m.ogrenciId === id);
      const n = typeKeys.filter(k => mine.some(m => m.tur === k)).length;
      turToplam += n;
      if (n === typeKeys.length) tamam++;
      if (!mine.some(m => m.tur === 'rapor' && ayStr_(m.ay) === ay)) raporYok++;
    });
    raporBekleyen += raporYok; raporToplam += ids.length;
    return {
      id: c.id, kod: String(c.kod), ad: String(c.ad), ogrenci: ids.length, tamam: tamam,
      oran: ids.length ? Math.round(turToplam / (ids.length * typeKeys.length) * 100) : 0,
      raporYok: raporYok
    };
  });
  const ortalama = dersler.length ? Math.round(dersler.reduce((a, d) => a + d.oran, 0) / dersler.length) : 0;

  // Son yüklemeler
  const akis = mats.map(m => ({ t: ts(m.yuklenme), ogrenciId: m.ogrenciId, tur: String(m.tur), turAd: MATERIAL_TYPES[m.tur] ? MATERIAL_TYPES[m.tur].ad : String(m.tur), ders: cIdx[m.dersId] ? String(cIdx[m.dersId].kod) : '', ad: String(m.dosyaAdi || m.link || ''), ay: ayTxt_(ayStr_(m.ay)) }))
    .concat(files.map(f => ({ t: ts(f.yuklenme), ogrenciId: f.ogrenciId, tur: 'genel', turAd: 'Genel dosya', ders: '', ad: String(f.dosyaAdi), ay: '' })))
    .sort((a, b) => b.t - a.t).slice(0, 8)
    .map(x => { const s = sIdx[x.ogrenciId]; return Object.assign(x, { ogrenci: s ? s.ad + ' ' + s.soyad : '(silinmiş)', zaman: fmt_(new Date(x.t)), dk: Math.max(0, Math.round((now.getTime() - x.t) / 60000)) }); });

  // Yapılacaklar
  const pending = students.filter(isPending_);
  const uploaders = {};
  mats.forEach(m => { uploaders[m.ogrenciId] = true; });
  files.forEach(f => { uploaders[f.ogrenciId] = true; });
  const quota = MailApp.getRemainingDailyQuota();
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const gunKaldi = monthEnd.getDate() - now.getDate();
  const isler = [];
  if (pending.length) isler.push({ tip: 'onay', baslik: pending.length + ' kayıt onay bekliyor',
    metin: pending.slice(0, 2).map(s => s.ad + ' ' + s.soyad).join(', ') + (pending.length > 2 ? ' ve ' + (pending.length - 2) + ' öğrenci daha' : ''), eylem: 'Onayla' });
  if (raporBekleyen) isler.push({ tip: 'rapor', baslik: raporBekleyen + ' öğrenci ' + AYLAR[now.getMonth()] + ' raporunu yüklemedi',
    metin: dersler.filter(d => d.raporYok).map(d => d.kod + ': ' + d.raporYok).join(' · ') + ' · ' + (gunKaldi ? 'ayın bitmesine ' + gunKaldi + ' gün' : 'bugün ayın son günü'), eylem: 'Hatırlat' });
  if (!term) isler.push({ tip: 'donem', baslik: 'Aktif dönem yok', metin: 'Dersler ve materyaller için bir dönem ekleyin.', eylem: 'Dönem ekle' });
  const bos = courses.filter(c => !enroll.some(k => k.dersId === c.id));
  if (bos.length) isler.push({ tip: 'ders', baslik: bos.length + ' derste öğrenci yok', metin: bos.slice(0, 3).map(c => c.kod).join(', '), eylem: 'Öğrenci ata' });
  const hic = students.filter(s => isTrue_(s.aktif) && !uploaders[s.id]).length;
  if (hic) isler.push({ tip: 'sessiz', baslik: hic + ' öğrenci hiç yükleme yapmadı', metin: 'Henüz hiçbir dosya ya da materyal yok', eylem: 'E-posta gönder' });
  if (quota < 30) isler.push({ tip: 'kota', baslik: 'E-posta kotası azaldı', metin: 'Bugün ' + quota + ' e-posta hakkı kaldı', eylem: 'Gör' });

  const ayBasi = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return {
    donem: term ? { ad: String(term.ad), oran: termProgress_(term, now), kalanHafta: termWeeksLeft_(term, now), hafta: termWeek_(term, now) } : null,
    kpi: {
      buHafta: sumW(thisWeek), gecenHafta: sumW(lastWeek),
      ogrenci: students.filter(s => !isPending_(s)).length,
      yeniBuAy: students.filter(s => !isPending_(s) && ts(s.olusturma) >= ayBasi).length,
      ders: courses.length, ortalama: ortalama,
      materyal: termMats.length, bekleyen: pending.length, kota: quota
    },
    haftalar: weeks.map(w => ({ etiket: w.etiket, rapor: w.rapor, kod: w.kod, tez: w.tez, dosya: w.dosya, toplam: sumW(w) })),
    dagilim: dagilim, dersler: dersler, akis: akis, isler: isler,
    rapor: { ay: AYLAR[now.getMonth()], toplam: raporToplam, yuklenen: raporToplam - raporBekleyen }
  };
}

function termProgress_(t, now) {
  const a = t.baslangic instanceof Date ? t.baslangic.getTime() : 0, b = t.bitis instanceof Date ? t.bitis.getTime() : 0;
  if (!a || !b || b <= a) return null;
  return Math.max(0, Math.min(100, Math.round((now.getTime() - a) / (b - a) * 100)));
}
function termWeek_(t, now) {
  const a = t.baslangic instanceof Date ? t.baslangic.getTime() : 0;
  return a && now.getTime() >= a ? Math.floor((now.getTime() - a) / (7 * 864e5)) + 1 : null;
}
function termWeeksLeft_(t, now) {
  const b = t.bitis instanceof Date ? t.bitis.getTime() : 0;
  return b ? Math.max(0, Math.ceil((b - now.getTime()) / (7 * 864e5))) : null;
}

/* =====================================================================
 * ADMIN — ÖĞRENCİ İŞLEMLERİ
 * ===================================================================== */

function adminListStudents(token) {
  requireAdmin_(token);
  const files = readAll_(CONFIG.SHEET_FILES).concat(readAll_(CONFIG.SHEET_MATERIALS));
  const counts = {}, last = {};
  files.forEach(f => {
    counts[f.ogrenciId] = (counts[f.ogrenciId] || 0) + 1;
    const t = new Date(f.yuklenme).getTime();
    if (!last[f.ogrenciId] || t > last[f.ogrenciId]) last[f.ogrenciId] = t;
  });
  return readAll_(CONFIG.SHEET_STUDENTS).map(s => ({
    id: s.id,
    numara: String(s.numara),
    ad: String(s.ad),
    soyad: String(s.soyad),
    email: String(s.email),
    sinif: String(s.sinif),
    aktif: isTrue_(s.aktif),
    bekliyor: isPending_(s),
    kayitTuru: String(s.kayitTuru || ''),
    olusturma: fmt_(s.olusturma),
    sonGiris: fmt_(s.sonGiris),
    dosyaSayisi: counts[s.id] || 0,
    sonYukleme: last[s.id] ? fmt_(new Date(last[s.id])) : ''
  }));
}

function adminAddStudent(token, d) {
  const admin = requireAdmin_(token);
  const data = cleanStudent_(d);
  const sendMail = d && (d.mail === true || d.mail === 'on');
  return withLock_(() => {
    if (findStudent_('numara', data.numara)) throw new Error('Bu numarayla kayıtlı bir öğrenci zaten var.');
    if (findAdmin_(data.numara)) throw new Error('Bu numara bir yöneticinin kullanıcı adı olarak kullanılıyor.');
    const pass = randomPassword_(8);
    const salt = Utilities.getUuid();
    appendRow_(CONFIG.SHEET_STUDENTS, Object.assign({}, data, {
      id: Utilities.getUuid(),
      sifreHash: hash_(pass, salt),
      salt: salt,
      aktif: true,
      klasorId: '',
      olusturma: new Date(),
      sonGiris: ''
    }), ['numara']);
    let mailed = false;
    if (sendMail && data.email) { sendCredentials_(data, pass, false); mailed = true; }
    log_(admin.name, 'Öğrenci ekledi', data.numara + ' ' + data.ad + ' ' + data.soyad);
    return { sifre: pass, mailGonderildi: mailed, numara: data.numara };
  });
}

function adminUpdateStudent(token, id, d) {
  const admin = requireAdmin_(token);
  const data = cleanStudent_(d);
  return withLock_(() => {
    const st = getStudent_(id);
    const other = findStudent_('numara', data.numara);
    if (other && other.id !== id) throw new Error('Bu numara başka bir öğrenciye ait.');
    if (findAdmin_(data.numara)) throw new Error('Bu numara bir yöneticinin kullanıcı adı olarak kullanılıyor.');
    updateRow_(CONFIG.SHEET_STUDENTS, st._row, data);
    if (st.klasorId) {
      try { DriveApp.getFolderById(st.klasorId).setName(folderName_(data)); } catch (e) { /* klasör yoksa sorun değil */ }
    }
    log_(admin.name, 'Öğrenci güncelledi', data.numara);
    return true;
  });
}

function adminSetActive(token, id, aktif) {
  const admin = requireAdmin_(token);
  const st = getStudent_(id);
  updateRow_(CONFIG.SHEET_STUDENTS, st._row, { aktif: !!aktif });
  log_(admin.name, aktif ? 'Aktifleştirdi' : 'Pasifleştirdi', String(st.numara));
  return true;
}

function adminResetPassword(token, id, mailGonder) {
  const admin = requireAdmin_(token);
  const st = getStudent_(id);
  const pass = randomPassword_(8);
  const salt = Utilities.getUuid();
  updateRow_(CONFIG.SHEET_STUDENTS, st._row, { salt: salt, sifreHash: hash_(pass, salt) });
  let mailed = false;
  if (mailGonder && st.email) { sendCredentials_(st, pass, true); mailed = true; }
  log_(admin.name, 'Şifre sıfırladı', String(st.numara));
  return { sifre: pass, mailGonderildi: mailed, numara: String(st.numara) };
}

/** Öğrenciyi, dosyalarını, materyallerini ve ders kayıtlarını siler (dosyalar çöp kutusuna gider). */
function adminDeleteStudent(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const st = getStudent_(id);
    deleteRowsWhere_(CONFIG.SHEET_FILES, f => f.ogrenciId === id, f => trashFile_(f.driveId));
    deleteRowsWhere_(CONFIG.SHEET_MATERIALS, m => m.ogrenciId === id, m => trashFile_(m.driveId));
    deleteRowsWhere_(CONFIG.SHEET_ENROLL, k => k.ogrenciId === id);
    if (st.klasorId) {
      try { DriveApp.getFolderById(st.klasorId).setTrashed(true); } catch (e) { /* yok */ }
    }
    sheet_(CONFIG.SHEET_STUDENTS).deleteRow(st._row);
    log_(admin.name, 'Öğrenci sildi', st.numara + ' ' + st.ad + ' ' + st.soyad);
    return true;
  });
}

/* =====================================================================
 * ÜYE OL (giriş ekranından öğrenci kaydı — yönetici onayıyla)
 * ===================================================================== */

/** Giriş ekranının ihtiyaç duyduğu herkese açık bilgi. */
function getPublicInfo() {
  return { kayitAcik: registrationOpen_() };
}

/** d: { numara, ad, soyad, email, sinif?, website? (bot tuzağı) } */
function registerStudent(d) {
  d = d || {};
  if (!registrationOpen_()) throw new Error('Şu anda yeni kayıt alınmıyor. Hocanızla iletişime geçin.');
  if (String(d.website || '').trim()) return { ok: true }; // bot tuzağı: sessizce yok say
  const data = cleanStudent_(d);
  if (!data.email) throw new Error('E-posta adresi gerekli; giriş bilgileriniz bu adrese gönderilecek.');
  if (!/^[0-9A-Za-z]{3,20}$/.test(data.numara)) throw new Error('Öğrenci numarası yalnızca harf ve rakamlardan oluşmalı.');

  const cache = CacheService.getScriptCache();
  const hourKey = 'reg_' + Utilities.formatDate(new Date(), 'GMT', 'yyyyMMddHH');
  const count = Number(cache.get(hourKey) || 0);
  if (count >= CONFIG.KAYIT_SAATLIK_LIMIT) throw new Error('Şu anda çok fazla kayıt isteği var. Lütfen bir saat sonra tekrar deneyin.');

  return withLock_(() => {
    const existing = findStudent_('numara', data.numara);
    if (existing && isPending_(existing)) throw new Error('Bu numarayla yapılmış bir kayıt zaten onay bekliyor.');
    if (existing) throw new Error('Bu numarayla zaten bir hesap var. Şifrenizi bilmiyorsanız hocanızdan sıfırlamasını isteyin.');
    if (findAdmin_(data.numara)) throw new Error('Bu numara kullanılamaz.');
    if (readAll_(CONFIG.SHEET_STUDENTS).some(s => String(s.email).trim().toLowerCase() === data.email)) {
      throw new Error('Bu e-posta adresiyle zaten bir kayıt var.');
    }
    appendRow_(CONFIG.SHEET_STUDENTS, Object.assign({}, data, {
      id: Utilities.getUuid(), sifreHash: '', salt: '', aktif: false, klasorId: '',
      olusturma: new Date(), sonGiris: '', onay: 'bekliyor', kayitTuru: 'uye-ol'
    }), ['numara']);
    cache.put(hourKey, String(count + 1), 3600);
    log_(data.ad + ' ' + data.soyad, 'Üye ol (onay bekliyor)', data.numara);

    try {
      MailApp.sendEmail({
        to: data.email,
        subject: CONFIG.APP_NAME + ' — Kaydınız alındı',
        name: CONFIG.APP_NAME,
        htmlBody: mailWrap_('Merhaba ' + esc_(data.ad) + ',',
          'Kaydınız alındı ve yönetici onayı bekliyor.<br><br><b>Öğrenci no:</b> ' + esc_(data.numara) +
          '<br><br>Onaylandığında giriş şifreniz bu adrese ayrı bir e-postayla gönderilecek.')
      });
      if (CONFIG.KAYIT_BILDIRIM) {
        const adminEmail = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL');
        const url = ScriptApp.getService().getUrl();
        if (adminEmail) MailApp.sendEmail({
          to: adminEmail,
          subject: CONFIG.APP_NAME + ' — Yeni kayıt onay bekliyor: ' + data.numara,
          name: CONFIG.APP_NAME,
          htmlBody: mailWrap_('Yeni öğrenci kaydı',
            esc_(data.numara + ' · ' + data.ad + ' ' + data.soyad) + ' (' + esc_(data.email) + ') kayıt oldu.<br><br>' +
            'Onaylamak için sisteme yönetici olarak girip Öğrenciler sekmesine bakın.' +
            (url ? '<br><a href="' + url + '">' + url + '</a>' : ''))
        });
      }
    } catch (e) { /* e-posta kotası dolu olsa da kayıt alınır */ }
    return { ok: true, email: data.email };
  });
}

/** Bekleyen kaydı onaylar: şifre oluşturur, hesabı açar, bilgileri e-postayla gönderir. */
function adminApproveStudent(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const st = getStudent_(id);
    if (!isPending_(st)) throw new Error('Bu öğrenci zaten onaylanmış.');
    const pass = randomPassword_(8);
    const salt = Utilities.getUuid();
    updateRow_(CONFIG.SHEET_STUDENTS, st._row, { salt: salt, sifreHash: hash_(pass, salt), aktif: true, onay: '' });
    let mailed = false;
    if (st.email) {
      try { sendCredentials_(st, pass, false); mailed = true; } catch (e) { /* kota dolu olabilir */ }
    }
    log_(admin.name, 'Kaydı onayladı', String(st.numara));
    return { numara: String(st.numara), sifre: pass, mailGonderildi: mailed };
  });
}

/** Bekleyen kaydı siler. */
function adminRejectStudent(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const st = getStudent_(id);
    if (!isPending_(st)) throw new Error('Yalnızca onay bekleyen kayıtlar reddedilebilir.');
    sheet_(CONFIG.SHEET_STUDENTS).deleteRow(st._row);
    log_(admin.name, 'Kaydı reddetti', st.numara + ' ' + st.ad + ' ' + st.soyad);
    return true;
  });
}

function adminSetRegistration(token, acik) {
  const admin = requireAdmin_(token);
  PropertiesService.getScriptProperties().setProperty('KAYIT_ACIK', acik ? 'evet' : 'hayir');
  log_(admin.name, acik ? 'Üye ol açıldı' : 'Üye ol kapatıldı', '');
  return !!acik;
}

/* =====================================================================
 * ŞİFREMİ UNUTTUM (e-postaya 6 haneli kod)
 * ===================================================================== */

const RESET_MINUTES = 15, RESET_MAX_TRY = 5;

/** Kullanıcı adı/numara ile hesabı bulur: { tip, row?, email, ad } ya da null */
function resetTarget_(kullanici) {
  const k = String(kullanici || '').trim();
  if (!k) return null;
  if (k.toLowerCase() === 'admin') {
    return { tip: 'owner', email: PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL') || '', ad: 'Ana yönetici', kullanici: 'admin' };
  }
  const a = findAdmin_(k);
  if (a) return isTrue_(a.aktif) ? { tip: 'admin', row: a, email: String(a.email || ''), ad: String(a.ad), kullanici: String(a.kullaniciAdi) } : null;
  const st = findStudent_('numara', k);
  if (st && !isPending_(st) && isTrue_(st.aktif)) return { tip: 'student', row: st, email: String(st.email || ''), ad: String(st.ad), kullanici: String(st.numara) };
  return null;
}

/** Kayıtlı e-postaya sıfırlama kodu gönderir. Hesabın var olup olmadığını dışarı belli etmez. */
function requestPasswordReset(kullanici) {
  const key = String(kullanici || '').trim().toLowerCase();
  if (!key) throw new Error('Öğrenci numaranızı veya kullanıcı adınızı yazın.');
  const cache = CacheService.getScriptCache();
  if (cache.get('rwait_' + key)) throw new Error('Kod az önce gönderildi. Yeni kod için bir dakika bekleyin.');
  cache.put('rwait_' + key, '1', 60);
  const t = resetTarget_(kullanici);
  if (t && isEmail_(t.email)) {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    const salt = Utilities.getUuid();
    cache.put('reset_' + key, JSON.stringify({ h: hash_(code, salt), s: salt, n: 0 }), RESET_MINUTES * 60);
    try {
      MailApp.sendEmail({
        to: t.email,
        subject: CONFIG.APP_NAME + ' — Şifre sıfırlama kodunuz: ' + code,
        name: CONFIG.APP_NAME,
        htmlBody: mailWrap_('Merhaba ' + esc_(t.ad) + ',',
          'Şifrenizi sıfırlamak için kodunuz:<br><br><span style="font-size:28px;font-weight:700;letter-spacing:6px">' + code + '</span><br><br>' +
          'Kod ' + RESET_MINUTES + ' dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı yok sayın; şifreniz değişmez.')
      });
    } catch (e) { /* kota dolu olabilir */ }
    log_(t.ad, 'Şifre sıfırlama kodu istedi', t.kullanici);
  }
  return { ok: true };
}

/** Kod doğruysa yeni şifreyi kaydeder. */
function confirmPasswordReset(kullanici, kod, yeni) {
  const key = String(kullanici || '').trim().toLowerCase();
  kod = String(kod || '').replace(/\s+/g, '');
  yeni = String(yeni || '');
  if (yeni.length < 6) throw new Error('Yeni şifre en az 6 karakter olmalı.');
  const cache = CacheService.getScriptCache();
  const raw = cache.get('reset_' + key);
  if (!raw) throw new Error('Kodun süresi dolmuş ya da hiç istenmemiş. Yeni kod isteyin.');
  const r = JSON.parse(raw);
  if (r.n >= RESET_MAX_TRY) { cache.remove('reset_' + key); throw new Error('Çok fazla hatalı deneme. Yeni kod isteyin.'); }
  if (hash_(kod, r.s) !== r.h) {
    r.n++; cache.put('reset_' + key, JSON.stringify(r), RESET_MINUTES * 60);
    throw new Error('Kod hatalı. Kalan deneme: ' + (RESET_MAX_TRY - r.n));
  }
  const t = resetTarget_(kullanici);
  if (!t) throw new Error('Hesap bulunamadı.');
  if (t.tip === 'owner') setAdminPassword_(yeni);
  else {
    const salt = Utilities.getUuid();
    updateRow_(t.tip === 'admin' ? CONFIG.SHEET_ADMINS : CONFIG.SHEET_STUDENTS, t.row._row, { salt: salt, sifreHash: hash_(yeni, salt) });
  }
  cache.remove('reset_' + key);
  cache.remove('fail_' + key); // giriş kilidini de kaldır
  log_(t.ad, 'Şifresini kodla sıfırladı', t.kullanici);
  return { ok: true, kullanici: t.kullanici };
}

/* =====================================================================
 * DÖNEM RAPORU (Excel'de açılan dosya için veri)
 * ===================================================================== */

/** Seçilen (ya da aktif) dönemdeki her ders × öğrenci için materyal durumu. */
function adminTermReport(token, donemId) {
  requireAdmin_(token);
  const terms = readAll_(CONFIG.SHEET_TERMS);
  const term = donemId ? terms.find(t => t.id === donemId) : activeTerm_();
  if (!term) throw new Error(donemId ? 'Dönem bulunamadı.' : 'Aktif dönem yok. Önce bir dönem ekleyin ya da dönem seçin.');
  const courses = readAll_(CONFIG.SHEET_COURSES).filter(c => c.donemId === term.id)
    .sort((a, b) => String(a.kod).localeCompare(String(b.kod), 'tr'));
  const students = indexBy_(readAll_(CONFIG.SHEET_STUDENTS));
  const enroll = readAll_(CONFIG.SHEET_ENROLL);
  const mats = readAll_(CONFIG.SHEET_MATERIALS);
  const keys = Object.keys(MATERIAL_TYPES);
  const ts = v => { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; };
  const sutunlar = ['Ders kodu', 'Ders adı', 'Öğrenci no', 'Ad soyad', 'E-posta', 'Sınıf']
    .concat(keys.map(k => MATERIAL_TYPES[k].ad), ['Tamamlanan tür', 'Toplam yükleme', 'Son yükleme']);
  const satirlar = [];
  courses.forEach(c => {
    const ids = enroll.filter(k => k.dersId === c.id).map(k => k.ogrenciId);
    mats.filter(m => m.dersId === c.id && ids.indexOf(m.ogrenciId) === -1).forEach(m => ids.push(m.ogrenciId));
    ids.filter(id => students[id])
      .sort((a, b) => String(students[a].numara).localeCompare(String(students[b].numara)))
      .forEach(id => {
        const s = students[id], mine = mats.filter(m => m.dersId === c.id && m.ogrenciId === id);
        let last = 0;
        mine.forEach(m => { last = Math.max(last, ts(m.yuklenme)); });
        const cells = keys.map(k => {
          const list = mine.filter(m => m.tur === k);
          if (!list.length) return 'Yok';
          if (MATERIAL_TYPES[k].ayli) {
            const months = Array.from(new Set(list.map(m => ayStr_(m.ay)).filter(Boolean))).sort();
            return months.length + ' ay: ' + months.map(ayTxt_).join(', ');
          }
          const t = Math.max.apply(null, list.map(m => ts(m.yuklenme)));
          return fmt_(new Date(t)) + (list.length > 1 ? ' (' + list.length + ' yükleme)' : '');
        });
        const done = keys.filter(k => mine.some(m => m.tur === k)).length;
        satirlar.push([String(c.kod), String(c.ad), String(s.numara), s.ad + ' ' + s.soyad, String(s.email || ''), String(s.sinif || '')]
          .concat(cells, [done + ' / ' + keys.length, mine.length, last ? fmt_(new Date(last)) : '—']));
      });
  });
  return { donem: String(term.ad), olusturma: fmt_(new Date()), sutunlar: sutunlar, satirlar: satirlar };
}

/* =====================================================================
 * JSON İLE TOPLU ÖĞRENCİ EKLEME
 * ===================================================================== */

/**
 * list: [{ numara, ad, soyad, email?, sinif? }] (tarayıcı JSON'u bu biçime çevirir)
 * opts: { mail: bool } — e-postası olanlara giriş bilgilerini gönder
 * Var olan numaralar ve hatalı satırlar atlanır; eklenenlerin geçici şifreleri döndürülür.
 */
function adminImportStudents(token, list, opts) {
  const admin = requireAdmin_(token);
  list = Array.isArray(list) ? list : [];
  opts = opts || {};
  if (!list.length) throw new Error('Dosyada eklenecek öğrenci bulunamadı.');
  if (list.length > CONFIG.ICE_AKTARMA_LIMIT) {
    throw new Error('Tek seferde en fazla ' + CONFIG.ICE_AKTARMA_LIMIT + ' öğrenci eklenebilir. Dosyayı parçalara bölün.');
  }

  return withLock_(() => {
    const existing = {};
    readAll_(CONFIG.SHEET_STUDENTS).forEach(s => { existing[String(s.numara).trim()] = true; });
    const added = [], skipped = [], rows = [], seen = {};
    list.forEach((raw, i) => {
      let data;
      try { data = cleanStudent_(raw); } catch (e) { skipped.push({ sira: i + 1, numara: String((raw || {}).numara || ''), sebep: e.message }); return; }
      if (existing[data.numara]) { skipped.push({ sira: i + 1, numara: data.numara, sebep: 'Zaten kayıtlı' }); return; }
      if (seen[data.numara]) { skipped.push({ sira: i + 1, numara: data.numara, sebep: 'Dosyada iki kez geçiyor' }); return; }
      if (findAdmin_(data.numara)) { skipped.push({ sira: i + 1, numara: data.numara, sebep: 'Yönetici kullanıcı adıyla çakışıyor' }); return; }
      seen[data.numara] = true;
      const pass = randomPassword_(8), salt = Utilities.getUuid();
      rows.push(Object.assign({}, data, {
        id: Utilities.getUuid(), sifreHash: hash_(pass, salt), salt: salt, aktif: true, klasorId: '',
        olusturma: new Date(), sonGiris: '', onay: '', kayitTuru: 'json'
      }));
      added.push({ numara: data.numara, ad: data.ad, soyad: data.soyad, email: data.email, sinif: data.sinif, sifre: pass, mail: false });
    });
    appendRows_(CONFIG.SHEET_STUDENTS, rows, ['numara']);

    if (opts.mail) {
      let quota = MailApp.getRemainingDailyQuota();
      added.forEach(a => {
        if (!a.email || quota <= 0) return;
        try { sendCredentials_(a, a.sifre, false); a.mail = true; quota--; } catch (e) { /* devam */ }
      });
    }
    log_(admin.name, 'JSON ile öğrenci ekledi', added.length + ' eklendi, ' + skipped.length + ' atlandı');
    return { eklenen: added, atlanan: skipped };
  });
}

/* =====================================================================
 * ADMIN — DÖNEMLER
 * ===================================================================== */

function adminListTerms(token) {
  requireAdmin_(token);
  const counts = {};
  readAll_(CONFIG.SHEET_COURSES).forEach(c => { counts[c.donemId] = (counts[c.donemId] || 0) + 1; });
  return readAll_(CONFIG.SHEET_TERMS)
    .sort((a, b) => termSortKey_(b) - termSortKey_(a))
    .map(t => ({
      id: t.id,
      ad: String(t.ad),
      baslangic: isoDate_(t.baslangic),
      bitis: isoDate_(t.bitis),
      baslangicTxt: fmtDate_(t.baslangic),
      bitisTxt: fmtDate_(t.bitis),
      aktif: isTrue_(t.aktif),
      dersSayisi: counts[t.id] || 0
    }));
}

/** d: { id?, ad, baslangic: 'yyyy-mm-dd', bitis: 'yyyy-mm-dd' } */
function adminSaveTerm(token, d) {
  const admin = requireAdmin_(token);
  d = d || {};
  const data = {
    ad: String(d.ad || '').trim(),
    baslangic: parseDate_(d.baslangic),
    bitis: parseDate_(d.bitis)
  };
  if (!data.ad) throw new Error('Dönem adı gerekli. Örnek: 2026-2027 Güz');
  if (data.baslangic && data.bitis && data.bitis < data.baslangic) throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');

  return withLock_(() => {
    const terms = readAll_(CONFIG.SHEET_TERMS);
    const same = terms.find(t => norm_(t.ad) === norm_(data.ad));
    if (d.id) {
      const t = terms.find(x => x.id === d.id);
      if (!t) throw new Error('Dönem bulunamadı.');
      if (same && same.id !== d.id) throw new Error('Bu adla bir dönem zaten var.');
      updateRow_(CONFIG.SHEET_TERMS, t._row, data);
      if (t.klasorId) { try { DriveApp.getFolderById(t.klasorId).setName(data.ad); } catch (e) { /* yok */ } }
      log_(admin.name, 'Dönem güncelledi', data.ad);
      return d.id;
    }
    if (same) throw new Error('Bu adla bir dönem zaten var.');
    const id = Utilities.getUuid();
    appendRow_(CONFIG.SHEET_TERMS, Object.assign({}, data, {
      id: id,
      aktif: terms.length === 0, // ilk dönem otomatik aktif olur
      klasorId: '',
      olusturma: new Date()
    }));
    log_(admin.name, 'Dönem ekledi', data.ad);
    return id;
  });
}

function adminSetActiveTerm(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const terms = readAll_(CONFIG.SHEET_TERMS);
    const t = terms.find(x => x.id === id);
    if (!t) throw new Error('Dönem bulunamadı.');
    terms.forEach(x => {
      const on = x.id === id;
      if (isTrue_(x.aktif) !== on) updateRow_(CONFIG.SHEET_TERMS, x._row, { aktif: on });
    });
    log_(admin.name, 'Aktif dönem', String(t.ad));
    return true;
  });
}

function adminDeleteTerm(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const t = readAll_(CONFIG.SHEET_TERMS).find(x => x.id === id);
    if (!t) throw new Error('Dönem bulunamadı.');
    if (readAll_(CONFIG.SHEET_COURSES).some(c => c.donemId === id)) {
      throw new Error('Bu dönemde ders var. Önce dönemdeki dersleri silin.');
    }
    if (t.klasorId) { try { DriveApp.getFolderById(t.klasorId).setTrashed(true); } catch (e) { /* yok */ } }
    sheet_(CONFIG.SHEET_TERMS).deleteRow(t._row);
    log_(admin.name, 'Dönem sildi', String(t.ad));
    return true;
  });
}

/* =====================================================================
 * ADMIN — DERSLER VE ÖĞRENCİ ATAMA
 * ===================================================================== */

function adminListCourses(token, donemId) {
  requireAdmin_(token);
  const enrolled = {}, mats = {};
  readAll_(CONFIG.SHEET_ENROLL).forEach(k => { enrolled[k.dersId] = (enrolled[k.dersId] || 0) + 1; });
  readAll_(CONFIG.SHEET_MATERIALS).forEach(m => { mats[m.dersId] = (mats[m.dersId] || 0) + 1; });
  return readAll_(CONFIG.SHEET_COURSES)
    .filter(c => !donemId || c.donemId === donemId)
    .sort((a, b) => String(a.kod).localeCompare(String(b.kod), 'tr'))
    .map(c => ({
      id: c.id,
      donemId: c.donemId,
      kod: String(c.kod),
      ad: String(c.ad),
      aciklama: String(c.aciklama || ''),
      ogrenciSayisi: enrolled[c.id] || 0,
      materyalSayisi: mats[c.id] || 0
    }));
}

/** d: { id?, donemId, kod, ad, aciklama } */
function adminSaveCourse(token, d) {
  const admin = requireAdmin_(token);
  d = d || {};
  const data = {
    donemId: String(d.donemId || ''),
    kod: String(d.kod || '').trim(),
    ad: String(d.ad || '').trim(),
    aciklama: String(d.aciklama || '').trim().slice(0, 500)
  };
  if (!data.kod || !data.ad) throw new Error('Ders kodu ve ders adı gerekli.');

  return withLock_(() => {
    const courses = readAll_(CONFIG.SHEET_COURSES);
    if (d.id) {
      const c = courses.find(x => x.id === d.id);
      if (!c) throw new Error('Ders bulunamadı.');
      data.donemId = c.donemId; // ders başka döneme taşınmaz
      const same = courses.find(x => x.donemId === c.donemId && norm_(x.kod) === norm_(data.kod));
      if (same && same.id !== d.id) throw new Error('Bu dönemde aynı kodla bir ders zaten var.');
      updateRow_(CONFIG.SHEET_COURSES, c._row, data);
      if (c.klasorId) { try { DriveApp.getFolderById(c.klasorId).setName(data.kod + ' - ' + data.ad); } catch (e) { /* yok */ } }
      log_(admin.name, 'Ders güncelledi', data.kod);
      return d.id;
    }
    if (!readAll_(CONFIG.SHEET_TERMS).some(t => t.id === data.donemId)) throw new Error('Önce bir dönem seçin.');
    const same = courses.find(x => x.donemId === data.donemId && norm_(x.kod) === norm_(data.kod));
    if (same) throw new Error('Bu dönemde aynı kodla bir ders zaten var.');
    const id = Utilities.getUuid();
    appendRow_(CONFIG.SHEET_COURSES, Object.assign({}, data, { id: id, klasorId: '', olusturma: new Date() }), ['kod']);
    log_(admin.name, 'Ders ekledi', data.kod + ' ' + data.ad);
    return id;
  });
}

/** Dersi, ders kayıtlarını ve derse yüklenen tüm materyalleri siler (dosyalar çöp kutusuna gider). */
function adminDeleteCourse(token, id) {
  const admin = requireAdmin_(token);
  return withLock_(() => {
    const c = getCourse_(id);
    deleteRowsWhere_(CONFIG.SHEET_MATERIALS, m => m.dersId === id, m => trashFile_(m.driveId));
    deleteRowsWhere_(CONFIG.SHEET_ENROLL, k => k.dersId === id);
    if (c.klasorId) { try { DriveApp.getFolderById(c.klasorId).setTrashed(true); } catch (e) { /* yok */ } }
    sheet_(CONFIG.SHEET_COURSES).deleteRow(c._row);
    log_(admin.name, 'Ders sildi', c.kod + ' ' + c.ad);
    return true;
  });
}

function adminGetEnrollment(token, dersId) {
  requireAdmin_(token);
  getCourse_(dersId);
  return readAll_(CONFIG.SHEET_ENROLL).filter(k => k.dersId === dersId).map(k => k.ogrenciId);
}

/** Derse kayıtlı öğrencileri verilen listeyle eşitler. Kaydı silinen öğrencinin materyalleri silinmez. */
function adminSetEnrollment(token, dersId, ogrenciIds) {
  const admin = requireAdmin_(token);
  const wanted = {};
  (ogrenciIds || []).forEach(x => { wanted[String(x)] = true; });
  return withLock_(() => {
    const c = getCourse_(dersId);
    const validStudents = {};
    readAll_(CONFIG.SHEET_STUDENTS).forEach(s => { if (!isPending_(s)) validStudents[s.id] = true; });
    const current = readAll_(CONFIG.SHEET_ENROLL).filter(k => k.dersId === dersId);
    const have = {};
    current.forEach(k => { have[k.ogrenciId] = true; });

    deleteRowsWhere_(CONFIG.SHEET_ENROLL, k => k.dersId === dersId && !wanted[k.ogrenciId]);
    const now = new Date();
    const rows = Object.keys(wanted)
      .filter(sid => validStudents[sid] && !have[sid])
      .map(sid => ({ id: Utilities.getUuid(), dersId: dersId, ogrenciId: sid, tarih: now }));
    appendRows_(CONFIG.SHEET_ENROLL, rows);

    const total = Object.keys(wanted).filter(sid => validStudents[sid]).length;
    log_(admin.name, 'Ders öğrencileri', c.kod + ': ' + total + ' öğrenci');
    return total;
  });
}

/* =====================================================================
 * ADMIN — MATERYALLER
 * ===================================================================== */

/** f: { donemId, dersId, ogrenciId, tur } — hepsi isteğe bağlı */
function adminListMaterials(token, f) {
  requireAdmin_(token);
  f = f || {};
  const courses = indexBy_(readAll_(CONFIG.SHEET_COURSES));
  const terms = indexBy_(readAll_(CONFIG.SHEET_TERMS));
  const students = indexBy_(readAll_(CONFIG.SHEET_STUDENTS));
  return readAll_(CONFIG.SHEET_MATERIALS)
    .filter(m => {
      const c = courses[m.dersId];
      if (f.dersId && m.dersId !== f.dersId) return false;
      if (f.donemId && (!c || c.donemId !== f.donemId)) return false;
      if (f.ogrenciId && m.ogrenciId !== f.ogrenciId) return false;
      if (f.tur && m.tur !== f.tur) return false;
      return true;
    })
    .sort((a, b) => new Date(b.yuklenme) - new Date(a.yuklenme))
    .map(m => {
      const c = courses[m.dersId], s = students[m.ogrenciId], t = c ? terms[c.donemId] : null;
      return Object.assign(materialDto_(m), {
        ogrenci: s ? s.ad + ' ' + s.soyad : '(silinmiş öğrenci)',
        numara: s ? String(s.numara) : '',
        ders: c ? c.kod + ' · ' + c.ad : '(silinmiş ders)',
        dersKod: c ? String(c.kod) : '',
        donem: t ? String(t.ad) : '',
        url: m.driveId ? 'https://drive.google.com/file/d/' + m.driveId + '/view' : String(m.link || '')
      });
    });
}

/** Bir dersteki her öğrencinin hangi materyal türlerini yüklediğini gösteren takip tablosu. */
function adminCourseTracker(token, dersId) {
  requireAdmin_(token);
  getCourse_(dersId);
  const students = indexBy_(readAll_(CONFIG.SHEET_STUDENTS));
  const mats = readAll_(CONFIG.SHEET_MATERIALS).filter(m => m.dersId === dersId);
  const ids = readAll_(CONFIG.SHEET_ENROLL).filter(k => k.dersId === dersId).map(k => k.ogrenciId);
  const enrolled = {};
  ids.forEach(id => { enrolled[id] = true; });
  // Kaydı silinmiş ama materyali olan öğrenciler de tabloda görünsün
  mats.forEach(m => { if (ids.indexOf(m.ogrenciId) === -1) ids.push(m.ogrenciId); });

  return ids
    .filter(id => students[id])
    .map(id => {
      const s = students[id];
      const cells = {};
      Object.keys(MATERIAL_TYPES).forEach(k => { cells[k] = { sayi: 0, son: '', aylar: [] }; });
      mats.filter(m => m.ogrenciId === id).forEach(m => {
        const c = cells[m.tur];
        if (!c) return;
        c.sayi++;
        const t = new Date(m.yuklenme).getTime();
        if (!c._t || t > c._t) { c._t = t; c.son = fmt_(m.yuklenme); }
        const ay = ayStr_(m.ay);
        if (ay && c.aylar.indexOf(ay) === -1) c.aylar.push(ay);
      });
      Object.keys(cells).forEach(k => { delete cells[k]._t; cells[k].aylar.sort(); });
      return {
        id: id,
        ad: s.ad + ' ' + s.soyad,
        numara: String(s.numara),
        kayitli: !!enrolled[id],
        hucreler: cells
      };
    })
    .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
}

/* =====================================================================
 * ANA YÖNETİCİ — YÖNETİCİ HESAPLARI (örn. hoca)
 * ===================================================================== */

function adminListAdmins(token) {
  requireOwner_(token);
  return readAll_(CONFIG.SHEET_ADMINS)
    .sort((a, b) => String(a.ad).localeCompare(String(b.ad), 'tr'))
    .map(a => ({
      id: a.id,
      kullaniciAdi: String(a.kullaniciAdi),
      ad: String(a.ad),
      email: String(a.email || ''),
      aktif: isTrue_(a.aktif),
      olusturma: fmt_(a.olusturma),
      sonGiris: fmt_(a.sonGiris)
    }));
}

/** d: { ad, kullaniciAdi, email?, mail?: bool, paylas?: bool } — oluşturulan geçici şifreyi döndürür. */
function adminAddAdmin(token, d) {
  const owner = requireOwner_(token);
  d = d || {};
  const data = {
    ad: String(d.ad || '').trim(),
    kullaniciAdi: String(d.kullaniciAdi || '').trim().toLowerCase(),
    email: String(d.email || '').trim().toLowerCase()
  };
  if (!data.ad) throw new Error('Yöneticinin adını yazın. Örnek: Prof. Dr. İbrahim Taner Okumuş');
  if (!/^[a-z0-9._-]{3,30}$/.test(data.kullaniciAdi)) {
    throw new Error('Kullanıcı adı 3-30 karakter olmalı; yalnızca İngilizce küçük harf, rakam, nokta, tire ve alt çizgi içerebilir.');
  }
  if (data.kullaniciAdi === 'admin') throw new Error('"admin" kullanıcı adı ana yöneticiye ayrılmıştır.');
  if (data.email && !isEmail_(data.email)) throw new Error('E-posta adresi geçersiz.');
  const wantMail = d.mail === true || d.mail === 'on';
  const wantShare = d.paylas === true || d.paylas === 'on';
  if ((wantMail || wantShare) && !data.email) throw new Error('E-posta göndermek veya E-Tabloyu paylaşmak için e-posta adresi gerekli.');

  return withLock_(() => {
    if (findAdmin_(data.kullaniciAdi)) throw new Error('Bu kullanıcı adı zaten kullanılıyor.');
    if (findStudent_('numara', data.kullaniciAdi)) throw new Error('Bu kullanıcı adı bir öğrencinin numarasıyla aynı.');
    const pass = randomPassword_(10);
    const salt = Utilities.getUuid();
    appendRow_(CONFIG.SHEET_ADMINS, Object.assign({}, data, {
      id: Utilities.getUuid(), sifreHash: hash_(pass, salt), salt: salt, aktif: true,
      olusturma: new Date(), sonGiris: ''
    }), ['kullaniciAdi']);
    let shared = false, mailed = false;
    if (wantShare) {
      try { ss_().addEditor(data.email); getRootFolder_().addEditor(data.email); shared = true; } catch (e) { /* paylaşım başarısız olsa da hesap oluşur */ }
    }
    if (wantMail) { sendAdminCredentials_(data, pass, false); mailed = true; }
    log_(owner.name, 'Yönetici ekledi', data.kullaniciAdi + ' (' + data.ad + ')');
    return { kullaniciAdi: data.kullaniciAdi, sifre: pass, mailGonderildi: mailed, paylasildi: shared };
  });
}

function adminResetAdminPassword(token, id, mailGonder) {
  const owner = requireOwner_(token);
  const a = getAdmin_(id);
  const pass = randomPassword_(10);
  const salt = Utilities.getUuid();
  updateRow_(CONFIG.SHEET_ADMINS, a._row, { salt: salt, sifreHash: hash_(pass, salt) });
  let mailed = false;
  if (mailGonder && a.email) { sendAdminCredentials_(a, pass, true); mailed = true; }
  log_(owner.name, 'Yönetici şifresi sıfırladı', String(a.kullaniciAdi));
  return { kullaniciAdi: String(a.kullaniciAdi), sifre: pass, mailGonderildi: mailed };
}

function adminSetAdminActive(token, id, aktif) {
  const owner = requireOwner_(token);
  const a = getAdmin_(id);
  updateRow_(CONFIG.SHEET_ADMINS, a._row, { aktif: !!aktif });
  log_(owner.name, aktif ? 'Yönetici aktifleştirdi' : 'Yönetici pasifleştirdi', String(a.kullaniciAdi));
  return true;
}

/** Yönetici hesabını siler. E-Tablo paylaşımı ayrıca "Veri tablosunu paylaş" bölümünden kaldırılır. */
function adminDeleteAdmin(token, id) {
  const owner = requireOwner_(token);
  return withLock_(() => {
    const a = getAdmin_(id);
    sheet_(CONFIG.SHEET_ADMINS).deleteRow(a._row);
    log_(owner.name, 'Yönetici sildi', a.kullaniciAdi + ' (' + a.ad + ')');
    return true;
  });
}

function sendAdminCredentials_(a, pass, isReset) {
  const url = ScriptApp.getService().getUrl();
  const body =
    (isReset ? 'Yönetici şifreniz sıfırlandı.' : CONFIG.APP_NAME + ' için size bir yönetici hesabı açıldı.') + '<br><br>' +
    '<b>Kullanıcı adı:</b> ' + esc_(a.kullaniciAdi) + '<br>' +
    '<b>Geçici şifre:</b> ' + esc_(pass) + '<br><br>' +
    (url ? 'Giriş adresi: <a href="' + url + '">' + url + '</a><br><br>' : '') +
    'İlk girişten sonra "Hesap ve paylaşım" sekmesinden şifrenizi değiştirmeniz önerilir.';
  MailApp.sendEmail({
    to: String(a.email),
    subject: CONFIG.APP_NAME + (isReset ? ' — Yeni yönetici şifreniz' : ' — Yönetici hesabınız'),
    name: CONFIG.APP_NAME,
    htmlBody: mailWrap_('Merhaba ' + esc_(a.ad) + ',', body)
  });
}

/* =====================================================================
 * ADMIN — VERİ PAYLAŞIMI (hocanın kendi Google hesabıyla E-Tabloya erişimi)
 * ===================================================================== */

function adminListEditors(token) {
  requireAdmin_(token);
  const ss = ss_();
  const owner = ss.getOwner() ? ss.getOwner().getEmail() : '';
  return {
    url: ss.getUrl(),
    klasorUrl: getRootFolder_().getUrl(),
    sahip: owner,
    editorler: ss.getEditors().map(u => u.getEmail()).filter(e => e && e !== owner)
  };
}

/** E-Tabloyu ve Drive dosya klasörünü verilen Google hesabıyla düzenleyici olarak paylaşır. */
function adminShareData(token, email) {
  const admin = requireAdmin_(token);
  email = String(email || '').trim().toLowerCase();
  if (!isEmail_(email)) throw new Error('Geçerli bir Google hesabı e-postası girin.');
  ss_().addEditor(email);
  getRootFolder_().addEditor(email);
  log_(admin.name, 'Veri paylaştı', email);
  return adminListEditors(token);
}

function adminUnshareData(token, email) {
  const admin = requireAdmin_(token);
  email = String(email || '').trim().toLowerCase();
  try { ss_().removeEditor(email); } catch (e) { /* zaten yok */ }
  try { getRootFolder_().removeEditor(email); } catch (e) { /* zaten yok */ }
  log_(admin.name, 'Paylaşımı kaldırdı', email);
  return adminListEditors(token);
}

/* =====================================================================
 * ÖĞRENCİ — DERSLER VE MATERYALLER
 * ===================================================================== */

function studentListCourses(token) {
  const s = requireStudent_(token);
  const myCourseIds = readAll_(CONFIG.SHEET_ENROLL).filter(k => k.ogrenciId === s.id).map(k => k.dersId);
  const terms = indexBy_(readAll_(CONFIG.SHEET_TERMS));
  const mats = readAll_(CONFIG.SHEET_MATERIALS).filter(m => m.ogrenciId === s.id);
  return readAll_(CONFIG.SHEET_COURSES)
    .filter(c => myCourseIds.indexOf(c.id) > -1)
    .map(c => {
      const t = terms[c.donemId];
      const mine = mats.filter(m => m.dersId === c.id);
      const turler = {};
      mine.forEach(m => { turler[m.tur] = true; });
      return {
        id: c.id,
        kod: String(c.kod),
        ad: String(c.ad),
        aciklama: String(c.aciklama || ''),
        donem: t ? String(t.ad) : '',
        donemAktif: t ? isTrue_(t.aktif) : false,
        _sort: t ? termSortKey_(t) : 0,
        materyalSayisi: mine.length,
        tamamlananTur: Object.keys(turler).length,
        turler: Object.keys(turler)
      };
    })
    .sort((a, b) => (b.donemAktif - a.donemAktif) || (b._sort - a._sort) || a.kod.localeCompare(b.kod, 'tr'))
    .map(c => { delete c._sort; return c; });
}

function studentCourseMaterials(token, dersId) {
  const s = requireStudent_(token);
  requireEnrolled_(dersId, s.id);
  return readAll_(CONFIG.SHEET_MATERIALS)
    .filter(m => m.dersId === dersId && m.ogrenciId === s.id)
    .sort((a, b) => new Date(b.yuklenme) - new Date(a.yuklenme))
    .map(materialDto_);
}

/** p: { dersId, tur, ay?, aciklama?, link?, name?, mimeType?, base64? } */
function studentUploadMaterial(token, p) {
  const s = requireStudent_(token);
  p = p || {};
  const type = MATERIAL_TYPES[p.tur];
  if (!type) throw new Error('Materyal türü seçin.');
  requireEnrolled_(p.dersId, s.id);

  let ay = '';
  if (type.ayli) {
    ay = String(p.ay || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ay)) throw new Error('Aylık rapor için hangi aya ait olduğunu seçin.');
  }
  const aciklama = String(p.aciklama || '').trim().slice(0, 500);
  const link = String(p.link || '').trim();
  if (link && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(link)) {
    throw new Error('Geçerli bir HTTP veya HTTPS adresi girin.');
  }

  // Web sitesi için sadece link verilebilir
  if (type.link && link && !p.base64) {
    return withLock_(() => {
      appendRow_(CONFIG.SHEET_MATERIALS, {
        id: Utilities.getUuid(), dersId: p.dersId, ogrenciId: s.id, tur: p.tur, ay: ay,
        aciklama: aciklama, dosyaAdi: '', mimeType: '', boyut: 0, driveId: '', link: link.slice(0, 500),
        yuklenme: new Date()
      }, ['ay']);
      log_(s.name, 'Materyal ekledi', type.ad + ' (link)');
      return true;
    });
  }

  if (!p.base64) throw new Error(type.link ? 'Site adresini yazın ya da sitenin arşiv dosyasını seçin.' : 'Dosya seçin.');
  const name = sanitizeName_(p.name);
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (type.ext.indexOf(ext) === -1) {
    throw new Error(type.ad + ' için şu türler yüklenebilir: ' + type.ext.join(', '));
  }
  const bytes = Utilities.base64Decode(p.base64);
  if (bytes.length > CONFIG.MAX_MATERIAL_MB * 1024 * 1024) {
    throw new Error('Dosya en fazla ' + CONFIG.MAX_MATERIAL_MB + ' MB olabilir.');
  }

  return withLock_(() => {
    const st = getStudent_(s.id);
    const folder = getMaterialFolder_(getCourse_(p.dersId), st);
    const prefix = type.ayli ? ay + ' ' : '';
    const blob = Utilities.newBlob(bytes, p.mimeType || 'application/octet-stream', prefix + type.ad + ' - ' + name);
    const file = folder.createFile(blob);
    if (aciklama) file.setDescription(aciklama);
    appendRow_(CONFIG.SHEET_MATERIALS, {
      id: Utilities.getUuid(), dersId: p.dersId, ogrenciId: s.id, tur: p.tur, ay: ay,
      aciklama: aciklama, dosyaAdi: name, mimeType: blob.getContentType(), boyut: bytes.length,
      driveId: file.getId(), link: type.link ? link.slice(0, 500) : '', yuklenme: new Date()
    }, ['ay']);
    log_(s.name, 'Materyal yükledi', type.ad + ': ' + name);
    return true;
  });
}

/** Admin her materyali, öğrenci yalnızca kendi materyalini indirebilir. */
function downloadMaterial(token, id) {
  const s = session_(token);
  if (s.role === 'admin') requireAdmin_(token);
  else requireStudent_(token);
  const m = getMaterialRow_(id);
  if (s.role !== 'admin' && m.ogrenciId !== s.id) throw new Error('Bu dosyaya erişim yetkiniz yok.');
  if (!m.driveId) throw new Error('Bu kayıt bir bağlantı; indirilecek dosya yok.');
  const blob = DriveApp.getFileById(m.driveId).getBlob();
  return { name: String(m.dosyaAdi), mimeType: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

/** Admin her materyali, öğrenci yalnızca kendi materyalini silebilir. */
function deleteMaterial(token, id) {
  const s = session_(token);
  if (s.role === 'admin') requireAdmin_(token);
  else requireStudent_(token);
  return withLock_(() => {
    const m = getMaterialRow_(id);
    if (s.role !== 'admin' && m.ogrenciId !== s.id) throw new Error('Bu materyali silme yetkiniz yok.');
    trashFile_(m.driveId);
    sheet_(CONFIG.SHEET_MATERIALS).deleteRow(m._row);
    log_(s.name, 'Materyal sildi', (MATERIAL_TYPES[m.tur] ? MATERIAL_TYPES[m.tur].ad : m.tur) + ' ' + (m.dosyaAdi || m.link));
    return true;
  });
}

/* =====================================================================
 * GENEL DOSYALAR (derse bağlı olmayan yüklemeler)
 * ===================================================================== */

/** Admin: tüm dosyalar ya da tek öğrencinin dosyaları. */
function adminListFiles(token, ogrenciId) {
  requireAdmin_(token);
  const students = indexBy_(readAll_(CONFIG.SHEET_STUDENTS));
  return readAll_(CONFIG.SHEET_FILES)
    .filter(f => !ogrenciId || f.ogrenciId === ogrenciId)
    .sort((a, b) => new Date(b.yuklenme) - new Date(a.yuklenme))
    .map(f => {
      const s = students[f.ogrenciId];
      return Object.assign(fileDto_(f), {
        ogrenci: s ? s.ad + ' ' + s.soyad : '(silinmiş)',
        numara: s ? String(s.numara) : '',
        url: 'https://drive.google.com/file/d/' + f.driveId + '/view'
      });
    });
}

function studentListFiles(token) {
  const s = requireStudent_(token);
  return readAll_(CONFIG.SHEET_FILES)
    .filter(f => f.ogrenciId === s.id)
    .sort((a, b) => new Date(b.yuklenme) - new Date(a.yuklenme))
    .map(fileDto_);
}

/** payload: { name, mimeType, base64, aciklama } */
function studentUpload(token, payload) {
  const s = requireStudent_(token);
  if (!payload || !payload.base64) throw new Error('Dosya bulunamadı.');

  const name = sanitizeName_(payload.name);
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (CONFIG.ALLOWED_EXT.indexOf(ext) === -1) {
    throw new Error('Bu dosya türüne izin verilmiyor. İzin verilenler: ' + CONFIG.ALLOWED_EXT.join(', '));
  }
  const bytes = Utilities.base64Decode(payload.base64);
  if (bytes.length > CONFIG.MAX_FILE_MB * 1024 * 1024) {
    throw new Error('Dosya en fazla ' + CONFIG.MAX_FILE_MB + ' MB olabilir.');
  }
  const aciklama = String(payload.aciklama || '').trim().slice(0, 500);

  return withLock_(() => {
    const st = getStudent_(s.id);
    const folder = getStudentFolder_(st);
    const blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', name);
    const file = folder.createFile(blob);
    if (aciklama) file.setDescription(aciklama);
    appendRow_(CONFIG.SHEET_FILES, {
      id: Utilities.getUuid(),
      ogrenciId: s.id,
      dosyaAdi: name,
      mimeType: blob.getContentType(),
      boyut: bytes.length,
      driveId: file.getId(),
      aciklama: aciklama,
      yuklenme: new Date()
    });
    log_(s.name, 'Dosya yükledi', name);
    return true;
  });
}

/** Admin her dosyayı, öğrenci sadece kendi dosyasını indirebilir. */
function downloadFile(token, fileId) {
  const s = session_(token);
  if (s.role === 'admin') requireAdmin_(token);
  else requireStudent_(token);
  const f = getFileRow_(fileId);
  if (s.role !== 'admin' && f.ogrenciId !== s.id) throw new Error('Bu dosyaya erişim yetkiniz yok.');
  const blob = DriveApp.getFileById(f.driveId).getBlob();
  return { name: String(f.dosyaAdi), mimeType: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

/** Admin her dosyayı, öğrenci sadece kendi dosyasını silebilir. */
function deleteFile(token, fileId) {
  const s = session_(token);
  if (s.role === 'admin') requireAdmin_(token);
  else requireStudent_(token);
  return withLock_(() => {
    const f = getFileRow_(fileId);
    if (s.role !== 'admin' && f.ogrenciId !== s.id) throw new Error('Bu dosyayı silme yetkiniz yok.');
    trashFile_(f.driveId);
    sheet_(CONFIG.SHEET_FILES).deleteRow(f._row);
    log_(s.name, 'Dosya sildi', String(f.dosyaAdi));
    return true;
  });
}

/* =====================================================================
 * RAPOR & E-POSTA
 * ===================================================================== */

function adminSendReport(token, email) {
  requireAdmin_(token);
  const to = String(email || '').trim() || PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL');
  if (!isEmail_(to)) throw new Error('Geçerli bir e-posta adresi girin.');
  sendReport_(to);
  return to;
}

/** opts: { hedef: 'tum' | 'dosyasiz' | 'tek', ogrenciId, konu, mesaj } */
function adminSendEmail(token, opts) {
  const admin = requireAdmin_(token);
  const konu = String(opts.konu || '').trim();
  const mesaj = String(opts.mesaj || '').trim();
  if (!konu || !mesaj) throw new Error('Konu ve mesaj gerekli.');

  let list = readAll_(CONFIG.SHEET_STUDENTS).filter(s => isTrue_(s.aktif) && isEmail_(String(s.email)));
  if (opts.hedef === 'dosyasiz') {
    const has = uploadersMap_();
    list = list.filter(s => !has[s.id]);
  } else if (opts.hedef === 'raporsuz') {
    // Aktif dönemdeki derslerine bu ayın raporunu yüklememiş öğrenciler
    const term = activeTerm_();
    const ay = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
    const courseIds = term ? readAll_(CONFIG.SHEET_COURSES).filter(c => c.donemId === term.id).map(c => c.id) : [];
    const enrolled = readAll_(CONFIG.SHEET_ENROLL).filter(k => courseIds.indexOf(k.dersId) > -1);
    const mats = readAll_(CONFIG.SHEET_MATERIALS).filter(m => m.tur === 'rapor' && ayStr_(m.ay) === ay);
    const missing = {};
    enrolled.forEach(k => { if (!mats.some(m => m.dersId === k.dersId && m.ogrenciId === k.ogrenciId)) missing[k.ogrenciId] = true; });
    list = list.filter(s => missing[s.id]);
  } else if (opts.hedef === 'tek') {
    list = list.filter(s => s.id === opts.ogrenciId);
  } else if (opts.hedef === 'ders') {
    const course = getCourse_(String(opts.dersId || ''));
    const enrolled = {};
    readAll_(CONFIG.SHEET_ENROLL).filter(k => k.dersId === course.id).forEach(k => { enrolled[k.ogrenciId] = true; });
    list = list.filter(s => !!enrolled[s.id]);
  }
  if (!list.length) throw new Error('Bu seçime uyan, e-postası kayıtlı aktif öğrenci yok.');
  if (list.length > MailApp.getRemainingDailyQuota()) {
    throw new Error('Günlük e-posta kotası yetersiz. Kalan: ' + MailApp.getRemainingDailyQuota());
  }

  const appUrl = ScriptApp.getService().getUrl() || '';
  const body = esc_(mesaj).replace(/\n/g, '<br>') + (appUrl
    ? '<p style=\"margin:18px 0\"><a href=\"' + esc_(appUrl) + '\" style=\"display:inline-block;background:#315BFF;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold\">TRACDEX\'e giriş yap</a></p>'
    : '<p>TRACDEX uygulamasına giriş yapın.</p>');
  list.forEach(s => {
    MailApp.sendEmail({
      to: String(s.email),
      subject: konu,
      name: CONFIG.APP_NAME,
      body: mesaj + (appUrl ? '\n\nTRACDEX giriş adresi: ' + appUrl : ''),
      htmlBody: mailWrap_('Merhaba ' + esc_(s.ad) + ',', body)
    });
  });
  log_(admin.name, 'Toplu e-posta', konu + ' (' + list.length + ' kişi)');
  return list.length;
}

function sendReport_(to) {
  const students = readAll_(CONFIG.SHEET_STUDENTS);
  const files = readAll_(CONFIG.SHEET_FILES);
  const mats = readAll_(CONFIG.SHEET_MATERIALS);
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const fCount = {}, mCount = {}, last = {};
  const bump = (map, f) => {
    map[f.ogrenciId] = (map[f.ogrenciId] || 0) + 1;
    const t = new Date(f.yuklenme).getTime();
    if (!last[f.ogrenciId] || t > last[f.ogrenciId]) last[f.ogrenciId] = t;
  };
  files.forEach(f => bump(fCount, f));
  mats.forEach(m => bump(mCount, m));
  const active = students.filter(s => isTrue_(s.aktif));
  const recent = files.concat(mats).filter(f => new Date(f.yuklenme).getTime() >= weekAgo).length;
  const noFile = active.filter(s => !fCount[s.id] && !mCount[s.id]);
  const term = activeTerm_();

  const td = 'style="padding:6px 10px;border-bottom:1px solid #e5e7eb"';
  const rows = students
    .sort((a, b) => String(a.numara).localeCompare(String(b.numara)))
    .map(s => '<tr><td ' + td + '>' + esc_(s.numara) + '</td><td ' + td + '>' + esc_(s.ad + ' ' + s.soyad) +
      '</td><td ' + td + '>' + esc_(s.sinif) + '</td><td ' + td + '>' + (mCount[s.id] || 0) +
      '</td><td ' + td + '>' + (fCount[s.id] || 0) +
      '</td><td ' + td + '>' + (last[s.id] ? fmt_(new Date(last[s.id])) : '—') +
      '</td><td ' + td + '>' + (isTrue_(s.aktif) ? 'Aktif' : 'Pasif') + '</td></tr>').join('');

  const summary =
    (term ? '<p><b>Aktif dönem:</b> ' + esc_(term.ad) + '</p>' : '') +
    '<p><b>Toplam öğrenci:</b> ' + students.length + ' &nbsp; <b>Aktif:</b> ' + active.length + '<br>' +
    '<b>Ders materyali:</b> ' + mats.length + ' &nbsp; <b>Genel dosya:</b> ' + files.length +
    ' &nbsp; <b>Son 7 günde yüklenen:</b> ' + recent + '<br>' +
    '<b>Hiç yükleme yapmayan aktif öğrenci:</b> ' + noFile.length + '</p>' +
    (noFile.length ? '<p><b>Yükleme yapmayanlar:</b> ' + noFile.map(s => esc_(s.numara + ' ' + s.ad + ' ' + s.soyad)).join(', ') + '</p>' : '') +
    '<table style="border-collapse:collapse;font-size:13px;width:100%"><thead><tr style="background:#f3f4f6;text-align:left">' +
    '<th ' + td + '>No</th><th ' + td + '>Ad Soyad</th><th ' + td + '>Sınıf</th><th ' + td + '>Materyal</th><th ' + td + '>Genel dosya</th><th ' + td + '>Son yükleme</th><th ' + td + '>Durum</th>' +
    '</tr></thead><tbody>' + (rows || '<tr><td ' + td + ' colspan="7">Kayıt yok</td></tr>') + '</tbody></table>';

  MailApp.sendEmail({
    to: to,
    subject: CONFIG.APP_NAME + ' — Özet Rapor (' + fmt_(new Date()).split(' ')[0] + ')',
    name: CONFIG.APP_NAME,
    htmlBody: mailWrap_('Özet Rapor', summary)
  });
  log_('Sistem', 'Rapor gönderildi', to);
}

function sendCredentials_(st, pass, isReset) {
  const url = ScriptApp.getService().getUrl();
  const body =
    (isReset ? 'Şifreniz sıfırlandı.' : CONFIG.APP_NAME + ' hesabınız oluşturuldu.') + '<br><br>' +
    '<b>Kullanıcı adı (öğrenci no):</b> ' + esc_(st.numara) + '<br>' +
    '<b>Geçici şifre:</b> ' + esc_(pass) + '<br><br>' +
    (url ? 'Giriş adresi: <a href="' + url + '">' + url + '</a><br><br>' : '') +
    'İlk girişten sonra "Şifre" bölümünden şifrenizi değiştirmeniz önerilir.';
  MailApp.sendEmail({
    to: String(st.email),
    subject: CONFIG.APP_NAME + (isReset ? ' — Yeni şifreniz' : ' — Giriş bilgileriniz'),
    name: CONFIG.APP_NAME,
    htmlBody: mailWrap_('Merhaba ' + esc_(st.ad) + ',', body)
  });
}

function mailWrap_(title, body) {
  return '<div style="font-family:Arial,sans-serif;max-width:720px;color:#111827">' +
    '<h2 style="color:#14213D;margin:0 0 12px">' + title + '</h2>' +
    '<div style="font-size:14px;line-height:1.6">' + body + '</div>' +
    '<p style="color:#6b7280;font-size:12px;margin-top:24px">' + CONFIG.APP_NAME + '</p></div>';
}

/* =====================================================================
 * YARDIMCILAR
 * ===================================================================== */

function publicConfig_() {
  return {
    maxMb: CONFIG.MAX_FILE_MB,
    ext: CONFIG.ALLOWED_EXT,
    matMaxMb: CONFIG.MAX_MATERIAL_MB,
    types: Object.keys(MATERIAL_TYPES).map(k => ({
      key: k, ad: MATERIAL_TYPES[k].ad, ext: MATERIAL_TYPES[k].ext,
      ayli: !!MATERIAL_TYPES[k].ayli, link: !!MATERIAL_TYPES[k].link
    }))
  };
}

function session_(token, optional) {
  const raw = token ? CacheService.getScriptCache().get('s_' + token) : null;
  if (!raw) {
    if (optional) return null;
    throw new Error('OTURUM_SONA_ERDI');
  }
  return JSON.parse(raw);
}

function requireAdmin_(token) {
  const s = session_(token);
  if (s.role !== 'admin') throw new Error('Bu işlem için yetkiniz yok.');
  if (!s.owner && !activeAdmin_(s.id)) {
    logout(token);
    throw new Error('OTURUM_SONA_ERDI');
  }
  return s;
}

/** Yalnızca ana yönetici ("admin") yapabilir. */
function requireOwner_(token) {
  const s = requireAdmin_(token);
  if (!s.owner) throw new Error('Bu işlemi yalnızca ana yönetici yapabilir.');
  return s;
}

function requireStudent_(token) {
  const s = session_(token);
  if (s.role !== 'student') throw new Error('Bu işlem yalnızca öğrenciler içindir.');
  const st = findStudent_('id', s.id);
  if (!st || !isTrue_(st.aktif)) {
    logout(token);
    throw new Error('OTURUM_SONA_ERDI');
  }
  return s;
}

function requireEnrolled_(dersId, ogrenciId) {
  if (!dersId || !readAll_(CONFIG.SHEET_ENROLL).some(k => k.dersId === dersId && k.ogrenciId === ogrenciId)) {
    throw new Error('Bu derse kayıtlı değilsiniz.');
  }
}

function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Sistem kurulmamış. Editörden önce kurulum_() fonksiyonunu çalıştırın.');
  return SpreadsheetApp.openById(id);
}

/** Sayfayı döndürür; şemada tanımlı bir sayfa eksikse otomatik oluşturur. */
const CHECKED_SHEETS_ = {};

function sheet_(name) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh && SCHEMA[name]) {
    ensureSheet_(ss, name, SCHEMA[name]);
    sh = ss.getSheetByName(name);
  }
  if (!sh) throw new Error('"' + name + '" sayfası bulunamadı. kurulum_() fonksiyonunu tekrar çalıştırın.');
  // Yeni sürümde eklenen sütunlar eski sayfada yoksa sona ekle (her çalıştırmada bir kez kontrol edilir)
  if (SCHEMA[name] && !CHECKED_SHEETS_[name]) {
    CHECKED_SHEETS_[name] = true;
    const have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    const missing = SCHEMA[name].filter(h => have.indexOf(h) === -1);
    if (missing.length) {
      sh.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e0e7ff');
    }
  }
  return sh;
}

function ensureSheet_(ss, name, headers) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const existing = sh.getLastColumn()
    ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].filter(String)
    : [];
  headers.forEach(h => { if (existing.indexOf(h) === -1) existing.push(h); });
  sh.getRange(1, 1, 1, existing.length).setValues([existing]).setFontWeight('bold').setBackground('#e0e7ff');
  sh.setFrozenRows(1);
  // Metin olarak kalması gereken sütunlar (baştaki 0'lar ve "2026-10" gibi değerler bozulmasın)
  ['numara', 'kod', 'ay', 'kullaniciAdi'].forEach(col => {
    const idx = existing.indexOf(col);
    if (idx > -1 && headers.indexOf(col) > -1) {
      sh.getRange(2, idx + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    }
  });
}

function headers_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

/** Sayfadaki tüm kayıtları başlık adlarıyla nesne olarak döndürür. "id" sütunu boş olan satırlar atlanır. */
function readAll_(name) {
  const sh = sheet_(name);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const h = values[0];
  const idIdx = Math.max(h.indexOf('id'), 0);
  const out = [];
  for (let i = 1; i < values.length; i++) {
    if (!values[i][idIdx]) continue;
    const o = { _row: i + 1 };
    h.forEach((k, j) => { if (k) o[k] = values[i][j]; });
    out.push(o);
  }
  return out;
}

function appendRow_(name, obj, textCols) {
  appendRows_(name, [obj], textCols);
}

function appendRows_(name, objs, textCols) {
  if (!objs || !objs.length) return;
  const sh = sheet_(name);
  const h = headers_(sh);
  const row = sh.getLastRow() + 1;
  (textCols || []).forEach(c => {
    const idx = h.indexOf(c);
    if (idx > -1) sh.getRange(row, idx + 1, objs.length, 1).setNumberFormat('@');
  });
  sh.getRange(row, 1, objs.length, h.length)
    .setValues(objs.map(obj => h.map(k => (obj[k] !== undefined ? obj[k] : ''))));
}

function updateRow_(name, rowNum, obj) {
  const sh = sheet_(name);
  const h = headers_(sh);
  Object.keys(obj).forEach(k => {
    const idx = h.indexOf(k);
    if (idx > -1) {
      const cell = sh.getRange(rowNum, idx + 1);
      if (k === 'numara' || k === 'kod' || k === 'ay') cell.setNumberFormat('@');
      cell.setValue(obj[k]);
    }
  });
}

/** Koşula uyan satırları alttan yukarı siler; her satır için isteğe bağlı bir işlem çalıştırır. */
function deleteRowsWhere_(name, pred, each) {
  const sh = sheet_(name);
  readAll_(name)
    .filter(pred)
    .sort((a, b) => b._row - a._row)
    .forEach(r => {
      if (each) each(r);
      sh.deleteRow(r._row);
    });
}

function indexBy_(rows) {
  const o = {};
  rows.forEach(r => { o[r.id] = r; });
  return o;
}

function findStudent_(field, value) {
  value = String(value).trim();
  return readAll_(CONFIG.SHEET_STUDENTS).find(s => String(s[field]).trim() === value) || null;
}

function getStudent_(id) {
  const st = findStudent_('id', id);
  if (!st) throw new Error('Öğrenci bulunamadı.');
  return st;
}

function findAdmin_(kullaniciAdi) {
  const k = String(kullaniciAdi || '').trim().toLowerCase();
  if (!k) return null;
  return readAll_(CONFIG.SHEET_ADMINS).find(a => String(a.kullaniciAdi).trim().toLowerCase() === k) || null;
}

function getAdmin_(id) {
  const a = readAll_(CONFIG.SHEET_ADMINS).find(x => x.id === id);
  if (!a) throw new Error('Yönetici bulunamadı.');
  return a;
}

/** Ek yönetici hesabı hâlâ var ve aktifse satırını döndürür. */
function activeAdmin_(id) {
  const a = readAll_(CONFIG.SHEET_ADMINS).find(x => x.id === id);
  return a && isTrue_(a.aktif) ? a : null;
}

function getCourse_(id) {
  const c = readAll_(CONFIG.SHEET_COURSES).find(x => x.id === id);
  if (!c) throw new Error('Ders bulunamadı.');
  return c;
}

function activeTerm_() {
  return readAll_(CONFIG.SHEET_TERMS).find(t => isTrue_(t.aktif)) || null;
}

function getFileRow_(id) {
  const f = readAll_(CONFIG.SHEET_FILES).find(x => x.id === id);
  if (!f) throw new Error('Dosya bulunamadı.');
  return f;
}

function getMaterialRow_(id) {
  const m = readAll_(CONFIG.SHEET_MATERIALS).find(x => x.id === id);
  if (!m) throw new Error('Materyal bulunamadı.');
  return m;
}

function uploadersMap_() {
  const has = {};
  readAll_(CONFIG.SHEET_FILES).forEach(f => { has[f.ogrenciId] = true; });
  readAll_(CONFIG.SHEET_MATERIALS).forEach(m => { has[m.ogrenciId] = true; });
  return has;
}

function fileDto_(f) {
  return {
    id: f.id,
    ogrenciId: f.ogrenciId,
    dosyaAdi: String(f.dosyaAdi),
    aciklama: String(f.aciklama || ''),
    boyut: Number(f.boyut) || 0,
    yuklenme: fmt_(f.yuklenme)
  };
}

function materialDto_(m) {
  const ay = ayStr_(m.ay);
  return {
    id: m.id,
    dersId: m.dersId,
    ogrenciId: m.ogrenciId,
    tur: String(m.tur),
    turAd: MATERIAL_TYPES[m.tur] ? MATERIAL_TYPES[m.tur].ad : String(m.tur),
    ay: ay,
    ayTxt: ayTxt_(ay),
    aciklama: String(m.aciklama || ''),
    dosyaAdi: String(m.dosyaAdi || ''),
    boyut: Number(m.boyut) || 0,
    dosyaVar: !!m.driveId,
    link: String(m.link || ''),
    yuklenme: fmt_(m.yuklenme)
  };
}

function cleanStudent_(d) {
  d = d || {};
  const out = {
    numara: String(d.numara || '').trim(),
    ad: String(d.ad || '').trim(),
    soyad: String(d.soyad || '').trim(),
    email: String(d.email || '').trim().toLowerCase(),
    sinif: String(d.sinif || '').trim()
  };
  if (!out.numara || !out.ad || !out.soyad) throw new Error('Numara, ad ve soyad zorunludur.');
  if (out.numara.toLowerCase() === 'admin') throw new Error('"admin" öğrenci numarası olarak kullanılamaz.');
  if (out.email && !isEmail_(out.email)) throw new Error('E-posta adresi geçersiz.');
  return out;
}

/** Türkçe I/ı/İ/i farkını yok sayan karşılaştırma anahtarı. */
function norm_(v) {
  return String(v == null ? '' : v).trim().toLocaleLowerCase('tr').replace(/ı/g, 'i');
}

function isPending_(s) {
  return String(s.onay || '').trim().toLowerCase() === 'bekliyor';
}

function registrationOpen_() {
  return PropertiesService.getScriptProperties().getProperty('KAYIT_ACIK') !== 'hayir';
}

function isTrue_(v) {
  return v === true || String(v).toUpperCase() === 'TRUE';
}

function isEmail_(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function trashFile_(driveId) {
  if (!driveId) return;
  try { DriveApp.getFileById(driveId).setTrashed(true); } catch (e) { /* zaten silinmiş */ }
}

/* ---------- Drive klasörleri ---------- */

function getRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_FOLDER_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* yeniden oluştur */ }
  }
  const folder = DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);
  props.setProperty('ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function folderName_(st) {
  return st.numara + ' - ' + st.ad + ' ' + st.soyad;
}

/** Klasör kimliği satırda kayıtlıysa onu, değilse üst klasörde yenisini oluşturup döndürür. */
function storedFolder_(sheetName, row, parent, name) {
  if (row.klasorId) {
    try {
      const f = DriveApp.getFolderById(row.klasorId);
      if (!f.isTrashed()) return f;
    } catch (e) { /* yeniden oluştur */ }
  }
  const folder = parent.createFolder(name);
  updateRow_(sheetName, row._row, { klasorId: folder.getId() });
  return folder;
}

function childFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

/** Genel dosyalar: Kök / Genel dosyalar / <öğrenci> (eski kurulumlarda doğrudan Kök / <öğrenci>) */
function getStudentFolder_(st) {
  return storedFolder_(CONFIG.SHEET_STUDENTS, st, childFolder_(getRootFolder_(), CONFIG.GENERAL_FOLDER_NAME), folderName_(st));
}

/** Ders materyalleri: Kök / <dönem> / <ders> / <öğrenci> */
function getMaterialFolder_(course, st) {
  const term = readAll_(CONFIG.SHEET_TERMS).find(t => t.id === course.donemId);
  if (!term) throw new Error('Dersin dönemi bulunamadı.');
  const termFolder = storedFolder_(CONFIG.SHEET_TERMS, term, getRootFolder_(), String(term.ad));
  const courseFolder = storedFolder_(CONFIG.SHEET_COURSES, course, termFolder, course.kod + ' - ' + course.ad);
  return childFolder_(courseFolder, folderName_(st));
}

/* ---------- tarih / metin ---------- */

function hash_(pass, salt) {
  let h = salt + '|' + pass;
  for (let i = 0; i < CONFIG.HASH_ROUNDS; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function setAdminPassword_(pass) {
  const salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperties({ ADMIN_SALT: salt, ADMIN_HASH: hash_(pass, salt) });
}

function randomPassword_(len) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  let out = '';
  for (let i = 0; i < len; i++) out += chars[(bytes[i] + 256) % chars.length];
  return out;
}

function sanitizeName_(n) {
  const s = String(n || 'dosya').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return (s || 'dosya').slice(0, 150);
}

function fmt_(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return '';
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
}

function fmtDate_(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return '';
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd.MM.yyyy');
}

function isoDate_(d) {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return '';
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** 'yyyy-mm-dd' → Date (yerel gece yarısı); boşsa '' */
function parseDate_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : '';
}

/** Sayfa "2026-10" değerini tarihe çevirmişse bile 'yyyy-MM' olarak geri verir. */
function ayStr_(v) {
  if (!v) return '';
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM');
  const m = /^(\d{4})-(\d{1,2})/.exec(String(v));
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : String(v);
}

function ayTxt_(ay) {
  const m = /^(\d{4})-(\d{2})$/.exec(ay || '');
  return m ? AYLAR[Number(m[2]) - 1] + ' ' + m[1] : '';
}

function termSortKey_(t) {
  const d = t.baslangic instanceof Date ? t.baslangic : (t.olusturma instanceof Date ? t.olusturma : null);
  return d ? d.getTime() : 0;
}

function esc_(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Sistem şu an meşgul, lütfen tekrar deneyin.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function log_(kim, islem, detay) {
  try {
    sheet_(CONFIG.SHEET_LOG).appendRow([new Date(), kim, islem, detay]);
  } catch (e) { /* log hatası işlemi durdurmasın */ }
}
function adminSifresiniSifirla() {
  setAdminPassword_('200744241');
  Logger.log('Yönetici şifresi güncellendi.');
}