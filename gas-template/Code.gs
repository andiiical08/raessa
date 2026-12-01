/**
 * Raessa Wedding Organizer - Backend (Google Apps Script)
 *
 * DEPLOY: Deploy > New deployment > Web app
 *   Execute as : Me
 *   Who has access : Anyone
 * Setiap mengubah kode, buat "New version" pada deployment yang sama
 * (Manage deployments > Edit > Version: New version) agar URL /exec tetap.
 *
 * Kontrak respons (SELALU HTTP 200 dari Apps Script, jadi frontend WAJIB
 * memeriksa field "ok" di body):
 *   sukses : { ok: true,  data: {...} }
 *   gagal  : { ok: false, error: { code, message } }
 *
 * Tab spreadsheet yang dipakai (nama harus persis, huruf besar/kecil):
 *   Config, Visitors, Bookings, Clients, Tasks, ChangeLog
 * Kolom dibaca berdasarkan NAMA HEADER, bukan urutan, sehingga aman bila
 * urutan kolom berubah.
 */

// ===========================================================
// KONFIGURASI - satu-satunya tempat yang diganti saat pindah ke data asli
// ===========================================================
const SPREADSHEET_ID = '10fei2pEWnH0g9dpxMJRPdT3itdsng_2vwrREt3CvuJE';

const SHEET = {
  CONFIG: 'Config',
  VISITORS: 'Visitors',
  BOOKINGS: 'Bookings',
  CLIENTS: 'Clients',
  TASKS: 'Tasks',
  CHANGELOG: 'ChangeLog'
};

const EXPECTED_HEADERS = {
  Visitors: ['visitor_id', 'created_at', 'idempotency_key', 'name', 'email', 'phone', 'city', 'purpose', 'consent', 'consent_text_version', 'source_page', 'followup_status', 'followup_note'],
  Bookings: ['booking_no', 'created_at', 'idempotency_key', 'name', 'whatsapp', 'email', 'package', 'concept', 'event_date', 'city', 'venue', 'guests', 'budget', 'notes', 'consent', 'status', 'status_updated_at', 'client_id', 'admin_note'],
  Clients: ['client_id', 'login_name', 'display_name', 'pin_salt', 'pin_hash', 'booking_no', 'event_date', 'event_location', 'active', 'created_at'],
  Tasks: ['task_id', 'client_id', 'job', 'parent_task_id', 'title', 'description', 'weight', 'status', 'client_note', 'internal_note', 'sort_order', 'updated_at', 'updated_by']
};

// Nilai bawaan bila baris di tab Config kosong / tidak ada
const CONFIG_DEFAULTS = {
  CAPACITY_MAX: '50',
  CAPACITY_MODE: 'rolling',
  CAPACITY_WINDOW_DAYS: '30',
  CAPACITY_COUNT_STATUSES: 'CONFIRMED,ON GOING',
  ONGOING_WINDOW_DAYS: '30',
  ONGOING_NAME_MODE: 'masked',
  PACKAGES: 'Perencanaan Menyeluruh,Perencanaan Sebagian,Koordinasi Hari Pernikahan,Perencanaan Sesuai Kebutuhan',
  VISITOR_PURPOSES: 'Mencari layanan Wedding Organizer,Mencari layanan dekorasi,Mencari layanan makeup,Mencari busana pengantin,Mencari layanan katering,Mencari inspirasi pernikahan,Lainnya',
  POPUP_EMAIL_REQUIRED: 'true',
  POLL_INTERVAL_SEC: '30',
  SESSION_TTL_MIN: '120',
  PROGRESS_IN_PROGRESS_CREDIT: '0',
  CONSENT_TEXT_VERSION: 'v1',
  WHATSAPP_NUMBER: '6285173271242'
};

const LOGIN_MAX_FAILS = 5;          // gagal login berturut-turut per identitas
const LOGIN_LOCK_SEC = 15 * 60;     // lama pemblokiran (detik)
const MAX_BODY_CHARS = 20000;
const TZ = Session.getScriptTimeZone() || 'Asia/Makassar';

// ===========================================================
// ENTRY POINTS
// ===========================================================
function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action;
    if (action === 'availability.get') return ok_(getAvailability_());
    return fail_('INVALID_ACTION', 'Aksi tidak valid.');
  } catch (err) {
    return serverError_('doGet', err);
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents;
    if (!raw) return fail_('BAD_REQUEST', 'Permintaan kosong.');
    if (raw.length > MAX_BODY_CHARS) return fail_('BAD_REQUEST', 'Permintaan terlalu besar.');

    let p;
    try { p = JSON.parse(raw); } catch (_) { return fail_('BAD_REQUEST', 'Format permintaan tidak valid.'); }
    if (!p || typeof p !== 'object') return fail_('BAD_REQUEST', 'Format permintaan tidak valid.');

    switch (p.action) {
      case 'visitor.create':  return handleVisitorCreate_(p);
      case 'booking.create':  return handleBookingCreate_(p);
      case 'progress.login':  return handleProgressLogin_(p);
      case 'progress.get':    return handleProgressGet_(p);
      case 'progress.logout': return handleProgressLogout_(p);
      default: return fail_('INVALID_ACTION', 'Aksi tidak valid.');
    }
  } catch (err) {
    return serverError_('doPost', err);
  }
}

// ===========================================================
// HANDLER: VISITOR
// ===========================================================
function handleVisitorCreate_(p) {
  // Honeypot: bot diberi respons "sukses" palsu agar tidak tahu terdeteksi.
  if (str_(p.website, 200) !== '') return ok_({ visitorId: 'V-IGNORED', duplicate: false });

  const cfg = getConfig_();
  const name = str_(p.name, 100);
  const email = str_(p.email, 120).toLowerCase();
  const phone = normalizePhone_(p.phone);
  const city = str_(p.city, 80);
  const purpose = str_(p.purpose, 120);
  const key = str_(p.idempotencyKey, 80);
  const emailRequired = isTrue_(cfg.POPUP_EMAIL_REQUIRED);

  const errors = {};
  if (name.length < 2) errors.name = 'Nama wajib diisi.';
  if (emailRequired && !email) errors.email = 'Email wajib diisi.';
  if (email && !EMAIL_RE.test(email)) errors.email = 'Format email tidak valid.';
  if (!phone) errors.phone = 'Nomor telepon tidak valid.';
  if (!city) errors.city = 'Kota wajib diisi.';
  if (list_(cfg.VISITOR_PURPOSES).indexOf(purpose) === -1) errors.purpose = 'Tujuan kunjungan tidak valid.';
  if (!isTrue_(p.consent)) errors.consent = 'Persetujuan wajib dicentang.';
  if (Object.keys(errors).length) return failFields_(errors);

  const lock = acquireLock_();
  if (!lock) return fail_('BUSY', 'Server sibuk, silakan coba lagi.');
  try {
    const sheet = getSheet_(SHEET.VISITORS);
    if (key) {
      const dup = findByKey_(sheet, 'idempotency_key', key);
      if (dup) return ok_({ visitorId: String(dup.visitor_id), duplicate: true });
    }
    const visitorId = 'V-' + randomId_(8);
    appendRow_(sheet, {
      visitor_id: visitorId,
      created_at: new Date().toISOString(),
      idempotency_key: key,
      name: cell_(name),
      email: cell_(email),
      phone: phone,
      city: cell_(city),
      purpose: purpose,
      consent: 'TRUE',
      consent_text_version: cfg.CONSENT_TEXT_VERSION,
      source_page: cell_(str_(p.sourcePage, 200)),
      followup_status: 'Baru',
      followup_note: ''
    });
    return ok_({ visitorId: visitorId, duplicate: false });
  } finally {
    lock.releaseLock();
  }
}

// ===========================================================
// HANDLER: BOOKING
// ===========================================================
function handleBookingCreate_(p) {
  const cfg = getConfig_();
  const name = str_(p.name, 100);
  const whatsapp = normalizePhone_(p.whatsapp);
  const email = str_(p.email, 120).toLowerCase();
  const pkg = str_(p.package, 80);
  const concept = str_(p.concept, 100);
  const eventDate = str_(p.eventDate, 10);
  const city = str_(p.city, 80);
  const venue = str_(p.venue, 160);
  const guests = Math.floor(Number(p.guests));
  const budget = str_(p.budget, 60);
  const notes = str_(p.notes, 1000);
  const key = str_(p.idempotencyKey, 80);

  const errors = {};
  if (name.length < 2) errors.name = 'Nama wajib diisi.';
  if (!whatsapp) errors.whatsapp = 'Nomor WhatsApp tidak valid.';
  if (email && !EMAIL_RE.test(email)) errors.email = 'Format email tidak valid.';
  if (list_(cfg.PACKAGES).indexOf(pkg) === -1) errors.package = 'Paket tidak valid.';
  if (!concept) errors.concept = 'Konsep wajib diisi.';
  if (!isValidFutureDate_(eventDate)) errors.eventDate = 'Tanggal acara tidak valid atau sudah lewat.';
  if (!city) errors.city = 'Kota wajib diisi.';
  if (!isFinite(guests) || guests < 1 || guests > 5000) errors.guests = 'Jumlah tamu tidak valid.';
  if (!isTrue_(p.consent)) errors.consent = 'Persetujuan wajib dicentang.';
  if (Object.keys(errors).length) return failFields_(errors);

  const lock = acquireLock_();
  if (!lock) return fail_('BUSY', 'Server sibuk, silakan coba lagi.');
  try {
    const sheet = getSheet_(SHEET.BOOKINGS);
    if (key) {
      const dup = findByKey_(sheet, 'idempotency_key', key);
      if (dup) return ok_({ bookingNo: String(dup.booking_no), duplicate: true, whatsappUrl: '' });
    }

    const bookingNo = nextBookingNo_(sheet);
    const now = new Date().toISOString();
    appendRow_(sheet, {
      booking_no: bookingNo,
      created_at: now,
      idempotency_key: key,
      name: cell_(name),
      whatsapp: whatsapp,
      email: cell_(email),
      package: pkg,
      concept: cell_(concept),
      event_date: eventDate,
      city: cell_(city),
      venue: cell_(venue),
      guests: String(guests),
      budget: cell_(budget),
      notes: cell_(notes),
      consent: 'TRUE',
      status: 'PENDING',
      status_updated_at: now,
      client_id: '',
      admin_note: ''
    });

    const waText = [
      'Halo Raessa Wedding Organizer, saya ingin mengajukan booking.',
      '',
      'Detail booking:',
      '- Nama: ' + name,
      '- WhatsApp: ' + whatsapp,
      '- Email: ' + (email || 'Belum diisi'),
      '- Paket: ' + pkg,
      '- Konsep: ' + concept,
      '- Tanggal Acara: ' + eventDate,
      '- Kota: ' + city,
      '- Venue: ' + (venue || 'Belum ditentukan'),
      '- Jumlah Tamu: ' + guests,
      '- Anggaran: ' + (budget || 'Belum diisi'),
      '- Catatan: ' + (notes || 'Belum ada'),
      '',
      'Nomor Booking: ' + bookingNo,
      '',
      'Saya memahami bahwa booking baru dikonfirmasi setelah transaksi disetujui bersama Owner Raessa. Mohon informasi lanjutnya. Terima kasih.'
    ].join('\n');
    const waUrl = 'https://wa.me/' + cfg.WHATSAPP_NUMBER + '?text=' + encodeURIComponent(waText);

    return ok_({ bookingNo: bookingNo, duplicate: false, whatsappUrl: waUrl });
  } finally {
    lock.releaseLock();
  }
}

/** Nomor urut berdasarkan nomor tertinggi bulan ini (bukan acak -> tidak bentrok). Panggil di dalam lock. */
function nextBookingNo_(sheet) {
  const prefix = 'RWO-' + Utilities.formatDate(new Date(), TZ, 'yyMM') + '-';
  const t = readTable_(sheet);
  let max = 0;
  t.rows.forEach(function (r) {
    const no = String(r.booking_no || '');
    if (no.indexOf(prefix) === 0) {
      const n = parseInt(no.substring(prefix.length), 10);
      if (n > max) max = n;
    }
  });
  return prefix + String(max + 1).padStart(4, '0');
}

// ===========================================================
// HANDLER: LOGIN & PROGRESS CLIENT
// ===========================================================
function handleProgressLogin_(p) {
  const name = str_(p.name, 100);
  const id = str_(p.clientId, 60);
  const pin = String(p.pin == null ? '' : p.pin).trim();

  if (!name || !id || !pin) {
    return fail_('VALIDATION', 'Nama, ID Booking, dan Password wajib diisi.');
  }
  if (pin.length > 100) return fail_('AUTH_FAILED', GENERIC_AUTH_MSG);

  const cfg = getConfig_();
  const limitKey = 'fail:' + norm_(id);
  if (getFailCount_(limitKey) >= LOGIN_MAX_FAILS) {
    return fail_('TOO_MANY_ATTEMPTS', 'Terlalu banyak percobaan gagal. Silakan coba lagi dalam 15 menit.');
  }

  const client = verifyClient_(name, id, pin);
  if (!client) {
    addFail_(limitKey);
    Utilities.sleep(400); // memperlambat tebak-tebakan
    return fail_('AUTH_FAILED', GENERIC_AUTH_MSG);
  }
  clearFails_(limitKey);

  const ttlMin = Math.min(Math.max(parseInt(cfg.SESSION_TTL_MIN, 10) || 120, 5), 360);
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const expiresAt = new Date(Date.now() + ttlMin * 60 * 1000).toISOString();
  // Sesi hanya menyimpan client_id. Semua data lain dibaca ulang dari sheet.
  CacheService.getScriptCache().put('sess:' + token, JSON.stringify({ clientId: client.client_id }), ttlMin * 60);

  return ok_({
    token: token,
    expiresAt: expiresAt,
    pollIntervalSec: pollInterval_(cfg),
    progress: buildProgress_(client, cfg)
  });
}

function handleProgressGet_(p) {
  const token = str_(p.token, 200);
  if (!token) return fail_('SESSION_EXPIRED', 'Sesi tidak valid. Silakan masuk kembali.');

  const sess = CacheService.getScriptCache().get('sess:' + token);
  if (!sess) return fail_('SESSION_EXPIRED', 'Sesi telah berakhir. Silakan masuk kembali.');

  const cfg = getConfig_();
  const clientId = JSON.parse(sess).clientId;
  const client = findActiveClientById_(clientId);
  if (!client) {
    // klien dinonaktifkan/dihapus setelah login
    CacheService.getScriptCache().remove('sess:' + token);
    return fail_('SESSION_EXPIRED', 'Sesi telah berakhir. Silakan masuk kembali.');
  }

  const progress = buildProgress_(client, cfg);
  if (p.since && String(p.since) === progress.version) {
    return ok_({ changed: false, version: progress.version, pollIntervalSec: pollInterval_(cfg) });
  }
  progress.pollIntervalSec = pollInterval_(cfg);
  return ok_(progress);
}

function handleProgressLogout_(p) {
  const token = str_(p.token, 200);
  if (token) CacheService.getScriptCache().remove('sess:' + token);
  return ok_({ loggedOut: true });
}

const GENERIC_AUTH_MSG = 'Nama, ID booking, atau password tidak cocok.';

/** Cocokkan nama + (client_id ATAU booking_no) + PIN. Pesan gagal selalu sama. */
function verifyClient_(name, id, pin) {
  const rows = readTable_(getSheet_(SHEET.CLIENTS)).rows;
  const wantName = norm_(name);
  const wantId = id.trim().toUpperCase();
  let found = null;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!isTrue_(r.active)) continue;
    const cid = String(r.client_id || '').trim().toUpperCase();
    const bno = String(r.booking_no || '').trim().toUpperCase();
    if (!cid) continue;
    if (norm_(r.login_name) === wantName && (cid === wantId || (bno && bno === wantId))) {
      found = r;
      break;
    }
  }

  // Selalu hitung hash (walau klien tidak ketemu) agar waktu respons seragam.
  const salt = found ? String(found.pin_salt || '') : 'dummy-salt';
  const stored = found ? String(found.pin_hash || '').trim().toLowerCase() : '0'.repeat(64);
  const computed = hashPin_(salt, pin);
  const pinOk = constantTimeEquals_(computed, stored);

  if (!found || !pinOk) return null;
  if (!String(found.pin_salt || '').trim() || !stored) return null; // PIN belum di-set
  return found;
}

function findActiveClientById_(clientId) {
  const want = String(clientId || '').trim().toUpperCase();
  const rows = readTable_(getSheet_(SHEET.CLIENTS)).rows;
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].client_id || '').trim().toUpperCase() === want && isTrue_(rows[i].active)) return rows[i];
  }
  return null;
}

/** Hash PIN: SHA-256( salt + pin ) heksadesimal huruf kecil. */
function hashPin_(salt, pin) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + pin, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getFailCount_(key) { return parseInt(CacheService.getScriptCache().get(key) || '0', 10); }
function addFail_(key) { CacheService.getScriptCache().put(key, String(getFailCount_(key) + 1), LOGIN_LOCK_SEC); }
function clearFails_(key) { CacheService.getScriptCache().remove(key); }

function pollInterval_(cfg) {
  return Math.max(15, parseInt(cfg.POLL_INTERVAL_SEC, 10) || 30); // minimum server 15 dtk (sesuai Config)
}

// ---- Membangun data progress dari tab Tasks ----
var STATUS_LABEL_ = { 'selesai': 'Selesai', 'dalam proses': 'Sedang Dikerjakan', 'sedang dikerjakan': 'Sedang Dikerjakan' };

function buildProgress_(client, cfg) {
  const clientId = String(client.client_id).trim().toUpperCase();
  const inProgressCredit = Math.min(1, Math.max(0, parseFloat(cfg.PROGRESS_IN_PROGRESS_CREDIT) || 0));

  const tasks = readTable_(getSheet_(SHEET.TASKS)).rows
    .filter(function (t) { return String(t.client_id || '').trim().toUpperCase() === clientId; })
    .sort(function (a, b) { return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0); });

  const jobsMap = {};
  const jobOrder = [];
  let totalW = 0, doneW = 0, latest = 0;

  tasks.forEach(function (t) {
    const label = STATUS_LABEL_[norm_(t.status)] || 'Belum Dimulai';
    const credit = label === 'Selesai' ? 1 : (label === 'Sedang Dikerjakan' ? inProgressCredit : 0);
    const w = Math.max(0, Number(t.weight) || 0) || 1; // bobot kosong/0 dianggap 1
    const jobName = String(t.job || 'Lainnya').trim() || 'Lainnya';
    const upd = toIso_(t.updated_at);
    const updMs = upd ? new Date(upd).getTime() : 0;
    if (updMs > latest) latest = updMs;

    if (!jobsMap[jobName]) { jobsMap[jobName] = { job: jobName, w: 0, done: 0, tasks: [] }; jobOrder.push(jobName); }
    const j = jobsMap[jobName];
    j.w += w; j.done += w * credit;
    totalW += w; doneW += w * credit;

    // HANYA field aman untuk klien. internal_note, updated_by TIDAK dikirim.
    j.tasks.push({
      id: String(t.task_id),
      title: String(t.title || ''),
      description: String(t.description || ''),
      note: String(t.client_note || ''),
      schedule: '',
      status: label,
      completedAt: label === 'Selesai' ? upd : null,
      estimatedFinish: null,
      updatedAt: upd,
      progress: Math.round(credit * 100),
      pic: ''
    });
  });

  const jobs = jobOrder.map(function (name) {
    const j = jobsMap[name];
    return {
      job: j.job,
      weight: totalW ? Math.round((j.w / totalW) * 100) : 0,
      pct: j.w ? Math.round((j.done / j.w) * 100) : 0,
      tasks: j.tasks
    };
  });

  const overallPct = totalW ? Math.round((doneW / totalW) * 100) : 0;
  const lastUpdated = latest ? new Date(latest).toISOString() : new Date().toISOString();

  return {
    changed: true,
    client: {
      displayName: String(client.display_name || client.login_name || ''),
      eventDate: ymd_(client.event_date),
      eventLocation: String(client.event_location || '')
    },
    overallPct: overallPct,
    jobs: jobs,
    lastUpdated: lastUpdated,
    // version berubah bila ada task diubah/ditambah/dihapus atau status berubah
    version: [latest, tasks.length, overallPct].join('-')
  };
}

// ===========================================================
// AVAILABILITY (kapasitas & daftar On Going) - dihitung dari Bookings + Config
// ===========================================================
function getAvailability_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('availability');
  if (hit) return JSON.parse(hit);

  const cfg = getConfig_();
  const max = Math.max(1, parseInt(cfg.CAPACITY_MAX, 10) || 50);
  const counted = list_(cfg.CAPACITY_COUNT_STATUSES).map(function (s) { return s.toUpperCase(); });
  const mode = String(cfg.CAPACITY_MODE).trim().toLowerCase();
  const windowDays = parseInt(cfg.CAPACITY_WINDOW_DAYS, 10) || 30;
  const ongoingDays = parseInt(cfg.ONGOING_WINDOW_DAYS, 10) || 30;
  const nameMode = String(cfg.ONGOING_NAME_MODE).trim().toLowerCase();

  const todayStr = ymd_(new Date());
  const today = dayNum_(todayStr);
  let from, to, windowLabel;
  if (mode === 'calendar_month') {
    const y = parseInt(todayStr.substr(0, 4), 10), m = parseInt(todayStr.substr(5, 2), 10);
    from = dayNum_(y + '-' + pad2_(m) + '-01');
    to = dayNum_(new Date(Date.UTC(y, m, 0)).toISOString().substr(0, 10));
    windowLabel = 'bulan ini';
  } else {
    from = today; to = today + windowDays;
    windowLabel = windowDays + ' hari ke depan';
  }

  const rows = readTable_(getSheet_(SHEET.BOOKINGS)).rows;
  let used = 0;
  const ongoing = [];
  rows.forEach(function (r) {
    const status = String(r.status || '').trim().toUpperCase();
    const d = ymd_(r.event_date);
    if (!d) return;
    const dn = dayNum_(d);
    if (counted.indexOf(status) !== -1 && dn >= from && dn <= to) used++;
    if (status === 'ON GOING' && Math.abs(dn - today) <= ongoingDays) {
      ongoing.push({ dn: dn, label: maskName_(r.name, nameMode, ongoing.length + 1), eventDate: d, city: String(r.city || ''), jobSummary: String(r.package || '') });
    }
  });
  ongoing.sort(function (a, b) { return a.dn - b.dn; });

  const remaining = Math.max(0, max - used);
  const state = remaining === 0 ? 'full' : (remaining <= Math.ceil(max * 0.2) ? 'limited' : 'available');
  const out = {
    capacityMax: max, used: used, remaining: remaining, state: state, mode: mode, windowLabel: windowLabel,
    ongoing: ongoing.map(function (o) { return { label: o.label, eventDate: o.eventDate, city: o.city, jobSummary: o.jobSummary }; }),
    asOf: new Date().toISOString()
  };
  cache.put('availability', JSON.stringify(out), 30);
  return out;
}

function maskName_(name, mode, n) {
  const full = String(name || '').trim();
  if (mode === 'full') return full;
  if (mode === 'hidden' || !full) return 'Acara #' + n;
  const parts = full.split(/\s+/);
  return parts.length === 1 ? parts[0] : parts[0] + ' ' + parts[1].charAt(0).toUpperCase() + '.';
}

// ===========================================================
// UTILITAS UMUM
// ===========================================================
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function ok_(data) { return json_({ ok: true, data: data }); }
function fail_(code, message) { return json_({ ok: false, error: { code: code, message: message } }); }
function failFields_(fields) {
  const first = Object.keys(fields)[0];
  return json_({ ok: false, error: { code: 'VALIDATION', message: fields[first], fields: fields } });
}
function serverError_(where, err) {
  console.error(where + ' error: ' + (err && err.stack ? err.stack : err)); // detail hanya di log
  return fail_('SERVER_ERROR', 'Terjadi kesalahan pada server. Silakan coba lagi nanti.');
}

function str_(v, max) {
  let s = (v == null ? '' : String(v)).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (max && s.length > max) s = s.substring(0, max);
  return s;
}
function norm_(v) {
  return String(v == null ? '' : v).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}
function isTrue_(v) { return v === true || String(v).trim().toLowerCase() === 'true'; }
function list_(csv) { return String(csv || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
function pad2_(n) { return ('0' + n).slice(-2); }
function randomId_(len) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

/** Cegah formula injection di Sheets (=, +, -, @ di awal sel). */
function cell_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }

/** 0812..., +62812..., 812... -> 62812... (hanya digit, 9-15 digit) */
function normalizePhone_(v) {
  let d = String(v == null ? '' : v).replace(/[^\d]/g, '');
  if (d.indexOf('0') === 0) d = '62' + d.substring(1);
  else if (d.indexOf('8') === 0) d = '62' + d;
  return (d.length >= 9 && d.length <= 15 && d.indexOf('62') === 0) ? d : '';
}

function isValidFutureDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const dt = new Date(s + 'T00:00:00Z');
  if (isNaN(dt) || dt.toISOString().substr(0, 10) !== s) return false; // mis. 2027-02-31
  const dn = dayNum_(s), today = dayNum_(ymd_(new Date()));
  return dn >= today && dn <= today + 365 * 5;
}

/** Date | string -> 'yyyy-MM-dd' ('' bila tidak dikenali). */
function ymd_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = String(v == null ? '' : v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
function dayNum_(ymdStr) {
  const p = ymdStr.split('-').map(Number);
  return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
}
function toIso_(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString();
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const d = new Date(s);
  return isNaN(d) ? '' : d.toISOString();
}

function acquireLock_() {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); return lock; } catch (_) { return null; }
}

// ---- Akses sheet berdasarkan NAMA HEADER ----
function getSpreadsheet_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

/** Tidak lagi membuat tab otomatis: tab yang salah nama harus ketahuan, bukan diam-diam dibuat. */
function getSheet_(name) {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(name);
  if (!sh) { // toleransi beda huruf besar/kecil
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) if (all[i].getName().toLowerCase() === name.toLowerCase()) { sh = all[i]; break; }
  }
  if (!sh) throw new Error('Tab "' + name + '" tidak ditemukan di spreadsheet.');
  return sh;
}

function readTable_(sheet) {
  const lr = sheet.getLastRow(), lc = sheet.getLastColumn();
  if (lr < 1 || lc < 1) return { headers: [], rows: [] };
  const v = sheet.getRange(1, 1, lr, lc).getValues();
  const headers = v[0].map(function (h) { return String(h).trim(); });
  const rows = [];
  for (let i = 1; i < v.length; i++) {
    const o = { _row: i + 1 };
    let any = false;
    headers.forEach(function (h, j) {
      if (!h) return;
      o[h] = v[i][j];
      if (String(v[i][j]).trim() !== '') any = true;
    });
    if (any) rows.push(o);
  }
  return { headers: headers, rows: rows };
}

function findByKey_(sheet, col, value) {
  const rows = readTable_(sheet).rows;
  for (let i = 0; i < rows.length; i++) if (String(rows[i][col]).trim() === value) return rows[i];
  return null;
}

function appendRow_(sheet, obj) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  const row = headers.map(function (h) { return Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : ''; });
  const range = sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length);
  range.setNumberFormat('@'); // simpan sebagai teks: nol di depan nomor HP & tanggal tidak berubah
  range.setValues([row]);
}

function getConfig_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('config');
  if (hit) return JSON.parse(hit);
  const cfg = {};
  Object.keys(CONFIG_DEFAULTS).forEach(function (k) { cfg[k] = CONFIG_DEFAULTS[k]; });
  try {
    readTable_(getSheet_(SHEET.CONFIG)).rows.forEach(function (r) {
      const k = String(r.key || '').trim();
      const v = String(r.value == null ? '' : r.value).trim();
      if (k && v !== '') cfg[k] = v;
    });
  } catch (err) {
    console.error('Config gagal dibaca, memakai nilai bawaan: ' + err);
  }
  cache.put('config', JSON.stringify(cfg), 60);
  return cfg;
}

// ===========================================================
// FUNGSI ADMIN - dijalankan MANUAL dari editor Apps Script (bukan dari web)
// ===========================================================

/** 1) Jalankan dulu: memeriksa nama tab & header, tanpa mengubah data. Lihat hasilnya di Execution log. */
function checkSetup() {
  const ss = getSpreadsheet_();
  const report = [];
  Object.keys(SHEET).forEach(function (k) {
    const name = SHEET[k];
    const sh = ss.getSheetByName(name);
    if (!sh) { report.push('X  Tab "' + name + '" TIDAK ADA'); return; }
    const exp = EXPECTED_HEADERS[name];
    if (!exp) { report.push('OK Tab "' + name + '" ada'); return; }
    const have = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(function (h) { return String(h).trim(); });
    const missing = exp.filter(function (h) { return have.indexOf(h) === -1; });
    report.push((missing.length ? 'X  ' : 'OK ') + 'Tab "' + name + '"' + (missing.length ? ' - header hilang: ' + missing.join(', ') : ' - header lengkap'));
  });

  // Peringatan data
  try {
    const clients = readTable_(getSheet_(SHEET.CLIENTS)).rows;
    const tasks = readTable_(getSheet_(SHEET.TASKS)).rows;
    const ids = {};
    clients.forEach(function (c) { ids[String(c.client_id).trim().toUpperCase()] = true; });
    const orphan = tasks.filter(function (t) { return !ids[String(t.client_id).trim().toUpperCase()]; });
    if (orphan.length) report.push('!  ' + orphan.length + ' task memakai client_id yang tidak ada di tab Clients (baris: ' + orphan.map(function (t) { return t._row; }).join(', ') + ')');
    clients.forEach(function (c) {
      if (!String(c.pin_salt || '').trim() || !String(c.pin_hash || '').trim()) report.push('!  Client ' + c.client_id + ' belum punya PIN. Jalankan setClientPin.');
    });
  } catch (err) { report.push('X  ' + err); }

  console.log(report.join('\n'));
}

/**
 * 2) Atur PIN klien (ber-hash + salt acak). Ubah 2 konstanta di bawah, jalankan,
 *    LALU HAPUS PIN dari kode. PIN minimal 6 karakter; sebaiknya acak 8+ karakter.
 */
function setClientPin() {
  const CLIENT_ID = 'RWO-271202';
  const NEW_PIN = 'GANTI-DENGAN-PIN-BARU';

  if (NEW_PIN === 'GANTI-DENGAN-PIN-BARU' || NEW_PIN.length < 6) throw new Error('Isi NEW_PIN (min 6 karakter) dulu.');
  const sh = getSheet_(SHEET.CLIENTS);
  const t = readTable_(sh);
  const row = t.rows.filter(function (r) { return String(r.client_id).trim().toUpperCase() === CLIENT_ID.toUpperCase(); })[0];
  if (!row) throw new Error('client_id tidak ditemukan: ' + CLIENT_ID);

  const salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  const hash = hashPin_(salt, NEW_PIN);
  sh.getRange(row._row, t.headers.indexOf('pin_salt') + 1).setNumberFormat('@').setValue(salt);
  sh.getRange(row._row, t.headers.indexOf('pin_hash') + 1).setNumberFormat('@').setValue(hash);
  CacheService.getScriptCache().remove('fail:' + norm_(CLIENT_ID));
  console.log('PIN untuk ' + CLIENT_ID + ' berhasil diatur. Hapus NEW_PIN dari kode sekarang.');
}
