'use strict';
// KAWASPADA - server (Node >= 20; paket: baileys, mqtt, qrcode, pino - dipasang otomatis oleh JALANKAN.bat)
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const E = process.env;
let TIME_OFFSET = 0; const NOW = () => Date.now() + TIME_OFFSET;   // TIME_OFFSET selalu 0 kecuali uji (TEST_CLOCK=1) memajukan jam
const PORT = +E.PORT || 3002, ADMIN_PASSWORD = E.ADMIN_PASSWORD || '', DEVICE_KEY = E.DEVICE_KEY || '';
const DBF = path.join(E.DATA_DIR || __dirname, 'data.json');
const PUB = f => fs.readFileSync(path.join(__dirname, 'public', f), 'utf8'), LOGIN = PUB('login.html'), ADMIN = PUB('admin.html');
// ---- penyimpanan rahasia: token dienkripsi (AES-256-GCM); kunci dari SECRET_KEY atau berkas secret.key ----
const KEYF = path.join(E.DATA_DIR || __dirname, 'secret.key'); let SECKEY;
if (E.SECRET_KEY) SECKEY = crypto.scryptSync(E.SECRET_KEY, 'siaga-v1', 32);
else { try { SECKEY = Buffer.from(fs.readFileSync(KEYF, 'utf8').trim(), 'hex'); } catch (e) { SECKEY = crypto.randomBytes(32); fs.writeFileSync(KEYF, SECKEY.toString('hex'), { mode: 0o600 }); } }
const enc = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', SECKEY, iv), ct = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), ct].map(b => b.toString('base64')).join('.'); };
const dec = x => { const [iv, tag, ct] = x.split('.').map(v => Buffer.from(v, 'base64')), d = crypto.createDecipheriv('aes-256-gcm', SECKEY, iv); d.setAuthTag(tag); return Buffer.concat([d.update(ct), d.final()]).toString('utf8'); };
const SECRET_FIELDS = ['tg_token', 'ai_key', 'mqtt_pass'];
const sampH = () => { const c = db.config; return [c.waspada * 0.4, (c.waspada + c.siaga) / 2, (c.siaga + c.awas) / 2, c.awas * 1.1]; };   // contoh tinggi per level mengikuti ambang
const UP_N = 2;   // bacaan 1 detik: level naik dikonfirmasi 2 bacaan (2 detik)
const fmt = x => +(+x).toFixed(1);
const mmify = t => String(t).replace(/(\d+(?:\.\d+)?) cm(?![\/\w])/g, (m, n) => `${n} cm (${Math.round(+n * 10)} mm)`);   // setiap "X cm" di pesan ditambah milimeter   // tinggi/laju tampil 1 desimal (kalibrasi maket dalam cm sebenarnya, mis. 1,1 cm), 60.0 -> 60
const KB_V1 = "Tempat pengungsian utama: Balai Desa.\nTempat pengungsian cadangan: rumah di samping Balai Desa.\nTitik kumpul: halaman Balai Desa.\nJalur evakuasi: dari rumah warga menuju Balai Desa lewat jalan desa terdekat, jauhi tepi sungai, gunakan jembatan penyeberangan darurat dan ikuti arahan petugas Linmas.\nNomor Linmas desa: 0812-0000-0001.\nNomor BPBD: 0812-0000-0002.\nYang dibawa: dokumen penting, obat, senter, pakaian, dan air minum.\nArti level: NORMAL aman. WASPADA pantau sungai dan siapkan tas. SIAGA bersiap mengungsi, dahulukan lansia, bayi, ibu hamil, orang sakit, dan difabel. AWAS segera mengungsi.\nSebelum keluar rumah: matikan listrik dan gas bila aman, kunci rumah.\nSaat banjir: jangan menyeberangi arus, jauhi tiang dan kabel listrik, awasi anak-anak.\nSesudah banjir: pulang setelah petugas menyatakan aman, jangan menyalakan listrik bila instalasi masih basah, rebus air minum, periksakan diri bila demam atau diare.";
const KB_AWAL = "Tempat pengungsian utama: Balai Desa.\nTempat pengungsian cadangan: rumah di samping Balai Desa.\nTitik kumpul: halaman Balai Desa.\nJalur evakuasi: dari rumah warga menuju Balai Desa lewat jalan desa terdekat, jauhi tepi sungai, gunakan jembatan penyeberangan darurat dan ikuti arahan petugas Linmas.\nNomor Linmas desa: 0812-0000-0001.\nNomor BPBD: 0812-0000-0002.\nYang dibawa: dokumen penting, obat, senter, pakaian, dan air minum.\nArti level: NORMAL aman, beraktivitas seperti biasa. WASPADA air mulai naik, pantau sungai dan siapkan tas. SIAGA bersiap mengungsi, dahulukan lansia, bayi, ibu hamil, orang sakit, dan difabel. AWAS segera mengungsi.\nTas siaga: KTP, KK, ijazah, dan surat penting dalam plastik; obat rutin; senter dan baterai; HP dan pengisi daya; pakaian ganti; selimut; air minum; makanan siap santap; popok dan susu bila ada bayi.\nSebelum keluar rumah: matikan listrik dan gas bila aman, naikkan barang berharga, kunci rumah, beri tahu tetangga.\nLansia, sakit, difabel: berangkatkan lebih dulu, dampingi satu orang, minta bantuan Linmas sejak SIAGA.\nAnak-anak: selalu digandeng, jangan bermain di air banjir.\nTernak: pindahkan ke tempat tinggi sejak SIAGA, jangan kembali demi ternak saat AWAS.\nBila terjebak: naik ke tempat tinggi, telepon Linmas atau BPBD, beri tanda dengan senter atau kain terang, jangan nekat berenang.\nSaat banjir: jangan menyeberangi arus, jauhi tiang dan kabel listrik.\nDi pengungsian: lapor ke petugas, jaga kebersihan tangan, sampaikan bila ada anggota keluarga belum ditemukan.\nSesudah banjir: pulang setelah petugas menyatakan aman, jangan menyalakan listrik bila instalasi basah, bersihkan rumah memakai sepatu dan sarung tangan, rebus air minum, periksa ke petugas kesehatan bila demam, diare, atau luka.";
const KB_LAMA = 'Tempat pengungsian utama: Balai Desa.\nTempat pengungsian cadangan: rumah di samping Balai Desa.';
const DEF = { mqtt_url: '', mqtt_user: '', mqtt_pass: '', lokasi: 'Maket Desa', base: 12.5, waspada: 1.1, siaga: 2.1, awas: 3.6, laju: 100000, hys: 5, interval: 60, remind: 10, offline: 10,
  siren: true, pesan_tambahan: '', wa_target: '', tg_token: '', tg_chat: '',
  ai_on: true, ai_provider: 'groq', ai_model: '', ai_key: '', ai_lang: 'id', ai_label: false, emoji: true, daily_on: true, daily_time: '06:00', remind_awas: 5, qa_on: true, kb: KB_AWAL, notif_delta: 0.5, notif_gap: 1, qa_gap: 30, qa_budget: 30 };
// ---- template pesan WhatsApp (bisa diubah di dashboard > Notifikasi). {nama} diganti nilai nyata ----
const LVL_TPL = '{emoji} *{level}* - {lokasi}\nTinggi air: {tinggi} cm - {tren}, {laju} cm/jam\n{tindakan}\n{penutup}\n{waktu} WIB';
let TPLP = {}; try { TPLP = JSON.parse(fs.readFileSync(path.join(__dirname, 'template_pesan.json'), 'utf8')); } catch (e) { console.error('template_pesan.json tidak terbaca: ' + e.message); }
const FALLBACK_T = { tpl_normal: LVL_TPL, tpl_waspada: LVL_TPL, tpl_siaga: LVL_TPL, tpl_awas: LVL_TPL,
  tpl_daily: '📋 *Laporan harian* - {lokasi}\n{emoji} {level}, tinggi air {tinggi} cm\n24 jam terakhir: terendah {min24} cm, tertinggi {max24} cm\nAlat: {alat}\n{waktu} WIB',
  tpl_offline: '⚠️ Alat {lokasi} tidak mengirim data lebih dari {menit} menit. Periksa alat. Gunakan pemantauan manual. {waktu} WIB' };
const DEFT = { ...FALLBACK_T, ...(TPLP.standar || {}) };   // gaya bawaan = "standar" di template_pesan.json (divalidasi di bawah)
Object.assign(DEF, DEFT);
const PH_LVL = ['lokasi', 'level', 'emoji', 'tinggi', 'tren', 'laju', 'tindakan', 'penutup', 'waktu'];
const PH = { tpl_normal: PH_LVL, tpl_waspada: PH_LVL, tpl_siaga: PH_LVL, tpl_awas: PH_LVL,
  tpl_daily: ['lokasi', 'level', 'emoji', 'tinggi', 'min24', 'max24', 'alat', 'waktu'], tpl_offline: ['lokasi', 'menit', 'waktu'] };
function render(tpl, v) {   // baris yang hanya berisi satu isian kosong (mis. {penutup}) dibuang agar tidak ada baris kosong
  return String(tpl).split('\n').map(line => {
    const only = /^\s*\{(\w+)\}\s*$/.exec(line), r = line.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
    return only && !String(v[only[1]] === undefined ? 'x' : v[only[1]]).length ? null : r;
  }).filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function tplCheck(k, t) {   // null = valid
  if (t.length < 5) return `Template ${k.slice(4)} terlalu pendek`;
  const bad = [...new Set([...t.matchAll(/\{(\w*)\}/g)].map(m => m[1]).filter(x => !PH[k].includes(x)))];
  if (bad.length) return `Template ${k.slice(4)}: isian {${bad.join('}, {')}} tidak dikenal. Yang tersedia: ${PH[k].map(x => '{' + x + '}').join(' ')}`;
  if (k === 'tpl_awas' && !/\{tindakan\}|evakuasi/i.test(t)) return 'Template AWAS harus memuat {tindakan} atau kata "evakuasi" agar warga tahu harus berbuat apa';
  return null;
}
for (const k of Object.keys(DEFT)) { const e = tplCheck(k, DEFT[k]); if (e) { console.error('Template bawaan ' + k + ' tidak valid (' + e + '), memakai cadangan'); DEFT[k] = FALLBACK_T[k]; DEF[k] = DEFT[k]; } }
TPLP.standar = DEFT;   // gaya siap pakai di dashboard: standar (bawaan), ringkas, tegas
let db = { rev: 1, config: { ...DEF }, readings: [], hist: [], events: [], state: { level: 0, down: 0, lastMsg: 0, lastSeen: 0, offlineSent: false, errN: 0, hs: null } };
try { const j = JSON.parse(fs.readFileSync(DBF, 'utf8')); db = { ...db, ...j, config: { ...DEF, ...j.config }, state: { ...db.state, ...j.state } }; } catch (e) {}
for (const k of SECRET_FIELDS) if (db.secrets && db.secrets[k]) { try { db.config[k] = dec(db.secrets[k]); } catch (e) { console.error('Gagal membuka ' + k + ' (kunci rahasia berbeda?). Isi ulang di dashboard.'); db.config[k] = ''; } }
for (const k of Object.keys(DEFT)) if (db.config[k] === FALLBACK_T[k] && DEFT[k] !== FALLBACK_T[k]) db.config[k] = DEFT[k];   // pengguna yang belum mengubah template otomatis mendapat bawaan baru; template buatan sendiri tidak disentuh
db.auth = db.auth || {}; if (db.state.lastMsgLv === undefined) { db.state.lastMsgLv = db.state.level || 0; db.state.lastMsgH = (db.state.hs && db.state.hs.h) || 0; } db.hist = Array.isArray(db.hist) ? db.hist : [];
db.state.pumpAt = 0;
if (!db.config.kb || db.config.kb === KB_LAMA || db.config.kb === KB_V1) db.config.kb = KB_AWAL;
if (db.config.pesan_tambahan === 'Informasi pendamping, bukan pengganti peringatan resmi BPBD.') db.config.pesan_tambahan = '';
const sse = new Set(); let sseT = null;   // dashboard terhubung (Server-Sent Events): data didorong seketika, tanpa menunggu polling
function bcast() { if (sseT || !sse.size) return; sseT = setTimeout(() => { sseT = null; for (const r of sse) { try { r.write('data: {"t":' + Date.now() + '}\n\n'); } catch (e) { sse.delete(r); } } }, 100); }
setInterval(() => { for (const r of sse) { try { r.write(': ping\n\n'); } catch (e) { sse.delete(r); } } }, 20000);
let dirty = false; const save = () => { dirty = true; bcast(); };
const flush = () => {
  if (!dirty) return; const o = { ...db, config: { ...db.config }, secrets: {} };
  for (const k of SECRET_FIELDS) { if (o.config[k]) o.secrets[k] = enc(o.config[k]); o.config[k] = ''; }
  fs.writeFileSync(DBF + '.tmp', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(DBF + '.tmp', DBF); dirty = false;
};
setInterval(flush, 5000);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });
// Galat tak terduga (mis. dari pustaka WhatsApp) dicatat, server tidak ikut mati: peringatan banjir harus tetap berjalan.
process.on('unhandledRejection', e => console.error('[galat] ' + (e && e.stack || e)));
process.on('uncaughtException', e => { console.error('[galat] ' + (e && e.stack || e)); });   // sesi Baileys tersimpan di folder data, tidak perlu logout

// ---------- riwayat ketinggian air: ember 5 menit (min, maks, rata-rata), disimpan 14 hari ----------
const BK = 300000, HIST_MAX = 4032;
function addHist(t, h) {
  const b = Math.floor(t / BK) * BK, H = db.hist, last = H[H.length - 1];
  if (last && last.t === b) { last.min = Math.min(last.min, h); last.max = Math.max(last.max, h); last.sum = +(last.sum + h).toFixed(1); last.n++; }
  else { H.push({ t: b, min: +h.toFixed(1), max: +h.toFixed(1), sum: +h.toFixed(1), n: 1 }); if (H.length > HIST_MAX) H.shift(); }
}
if (!db.hist.length) for (const r of db.readings) addHist(r.t, r.h);   // isi awal dari bacaan yang sudah ada
const RANGES = { '1h': 3600000, '6h': 21600000, '24h': 86400000, '7d': 604800000, '14d': 1209600000 };
function histPoints(rg, merge) {
  const ms = RANGES[rg] || RANGES['24h'], from = NOW() - ms; let pts;
  if (rg === '1h') pts = db.readings.filter(r => r.t >= from).map(r => ({ t: r.t, min: r.h, max: r.h, avg: r.h, n: 1 }));
  else pts = db.hist.filter(b => b.t + BK >= from).map(b => ({ t: b.t + BK / 2, min: b.min, max: b.max, avg: +(b.sum / b.n).toFixed(1), n: b.n }));
  const k = merge ? Math.ceil(pts.length / 400) : 1;
  if (k > 1) { const o = []; for (let i = 0; i < pts.length; i += k) { const g = pts.slice(i, i + k), n = g.reduce((a, x) => a + x.n, 0);
    o.push({ t: Math.round(g.reduce((a, x) => a + x.t, 0) / g.length), min: Math.min(...g.map(x => x.min)), max: Math.max(...g.map(x => x.max)), avg: +(g.reduce((a, x) => a + x.avg * x.n, 0) / n).toFixed(1), n }); } pts = o; }
  return pts;
}
function histData(rg) {
  if (!RANGES[rg]) rg = '24h'; const pts = histPoints(rg, true), full = histPoints(rg, false);   // statistik dari data tidak diringkas agar jam puncak akurat
  const dts = pts.slice(1).map((p, i) => p.t - pts[i].t).sort((a, b) => a - b), step = dts.length ? dts[dts.length >> 1] : 0;
  let st = null; if (full.length) { const mx = full.reduce((a, x) => (x.max > a.max ? x : a)), mn = full.reduce((a, x) => (x.min < a.min ? x : a)), n = full.reduce((a, x) => a + x.n, 0);
    st = { max: mx.max, maxAt: mx.t, min: mn.min, minAt: mn.t, avg: +(full.reduce((a, x) => a + x.avg * x.n, 0) / n).toFixed(1), n }; }
  return { ok: true, range: rg, step, points: pts, stats: st };
}
const wib = () => new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });
function log(type, text) { db.events.push({ t: NOW(), type, text: String(text).slice(0, 400) }); if (db.events.length > 200) db.events.shift(); save(); console.log(`[${type}] ${text}`); }

// ---------- WhatsApp lewat Baileys (satu-satunya jalur WhatsApp; lihat wa_baileys.js) ----------
if ((db.config.cal_ver || 0) < 2) { db.config.base = 12.5; db.config.cal_ver = 2; }   // sekali jalan: jarak dasar maket 12,5 cm (data lama berisi 15)
const wa = require('./wa_baileys').create({ dir: E.DATA_DIR || __dirname, log, env: E, onMessage: b => incoming(b, 'baileys') });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waGroups(refresh) {
  try {
    const g = await wa.groups(refresh), seen = db.state.seenGroups || {}, ids = new Set(g.map(x => x.id)), all = g.map(x => ({ ...x }));
    for (const id in seen) if (!ids.has(id)) all.push({ id, name: seen[id].name || '(terlihat dari pesan masuk)', src: 'pesan' });
    return { ok: true, groups: all.slice(0, 100), hint: all.length ? '' : 'WhatsApp terhubung tetapi nomor ini belum ada di grup mana pun. Masukkan nomor ke grup warga, lalu klik Ambil daftar grup lagi.' };
  } catch (e) { const i = wa.info(); return { ok: false, error: i.state === 'terhubung' ? e.message : (i.err || 'WhatsApp belum terhubung. Klik Hubungkan lalu scan kode QR dengan ponsel.') }; }
}

// ---------- pengiriman pesan ----------
const EMOJI_RE = /[\u{1F000}-\u{1FFFF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu;
const plain = t => t.replace(EMOJI_RE, '').replace(/^[ \t]+|[ \t]+$/gm, '');
// Kirim ke satu atau beberapa tujuan (dipisah koma). Peringatan gagal kirim dicoba lagi (5, 15, 45 detik) selama WhatsApp belum tersambung.
async function sendWA(text, target, opts) {
  const c = db.config; if (!c.emoji) text = plain(text);
  const list = String(target || c.wa_target || '').split(',').map(x => x.trim()).filter(Boolean);
  if (!list.length) { log('dry', '[Grup WhatsApp belum diisi, pesan tidak terkirim] ' + text.replace(/\n/g, ' | ')); return 'belum diset'; }
  const once = opts && opts.once, waits = once ? [0] : [0, 5000, 15000, 45000]; let res = 'ok';
  for (const t of list) {
    let r = 'gagal';
    for (const w of waits) { if (w) await sleep(w); r = await wa.send(t, text, opts); if (r === 'ok') break; }
    if (r === 'ok') log('wa', 'WhatsApp terkirim ke ' + t.slice(0, 30)); else { log('error', `WhatsApp gagal ke ${t.slice(0, 30)}: ${r}`); if (res === 'ok') res = r; }
  }
  return res;
}
async function sendTG(text) {
  const c = db.config; if (!c.emoji) text = plain(text); if (!c.tg_token || !c.tg_chat) return 'belum diset';
  try {
    const r = await fetch(`https://api.telegram.org/bot${c.tg_token}/sendMessage`, { method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c.tg_chat, text: text.replace(/\*/g, '') }) });
    log('tg', 'Telegram ' + r.status); return r.ok ? 'ok' : 'gagal';
  } catch (e) { log('error', 'Telegram gagal: ' + e.message); return 'gagal'; }
}
const notify = (text, opts) => Promise.all([sendWA(text, undefined, opts), sendTG(text)]);
const grafik = require('./grafik');
function titikGrafik() {   // bacaan 10 menit terakhir, diringkas maksimal 90 titik agar garis halus
  const r = db.readings.filter(x => x.t >= NOW() - 600000), k = Math.max(1, Math.ceil(r.length / 90)), o = [];
  for (let i = 0; i < r.length; i += k) { const g = r.slice(i, i + k), h = g.map(x => x.h); o.push({ t: g[g.length - 1].t, min: Math.min(...h), max: Math.max(...h), avg: +(h.reduce((a, b) => a + b, 0) / h.length).toFixed(1) }); }
  return o;
}
const gambarGrafik = () => grafik.png(titikGrafik(), db.config, NOW());
async function kirimHarian() {   // teks + gambar grafik terbaru
  const text = dailyText(); let media;
  try { if (titikGrafik().length) media = { image: gambarGrafik() }; } catch (e) { log('error', 'Grafik gagal dibuat: ' + e.message); }
  const [wa] = await notify(text, media ? { media } : undefined); return { wa, gambar: !!media };
}
async function bahaya(uji, level) {   // telepon grup WhatsApp; berjalan terpisah dari pesan teks
  const nama = level >= 3 ? 'awas' : 'siaga', hasil = await wa.call(db.config.wa_target, nama);
  log('alarm', `${uji ? 'Uji telepon' : 'Telepon'} ${nama.toUpperCase()}: ${hasil}`);
  return { telepon: hasil };
}

// ---------- logika level ----------
const LBL = ['NORMAL', 'WASPADA', 'SIAGA', 'AWAS'], EMO = ['🟢', '🟡', '🟠', '🔴'];
const ACT = ['Kondisi aman.', 'Linmas memantau sungai. Warga tetap tenang dan tunggu info berikutnya.',
  'Warga bantaran siapkan tas siaga dan angkat barang ke tempat tinggi.', 'EVAKUASI SEKARANG ke titik kumpul. Jangan menunggu air masuk rumah.'];
function trend(now) {   // laju (cm/jam) dari regresi linear; 0 bila perubahan bukan hal nyata (derau sensor tidak dilaporkan sebagai naik/turun)
  const c = db.config, r = db.readings, n = r.length; if (n < 6) return 0;
  const sp = []; for (let i = Math.max(1, n - 10); i < n; i++) sp.push(r[i].t - r[i - 1].t); sp.sort((x, y) => x - y);
  const W = Math.min(900000, Math.max(20000, 8 * (sp[sp.length >> 1] || 60000))), P = r.filter(x => now - x.t <= W); if (P.length < 6) return 0;
  const tb = P.reduce((x, y) => x + y.t, 0) / P.length, hb = P.reduce((x, y) => x + y.h, 0) / P.length; let sxx = 0, sxy = 0;
  for (const x of P) { sxx += (x.t - tb) ** 2; sxy += (x.t - tb) * (x.h - hb); } if (!sxx) return 0;
  const b = sxy / sxx; let sse = 0; for (const x of P) sse += (x.h - hb - b * (x.t - tb)) ** 2;
  const se = Math.sqrt(sse / (P.length - 2) / sxx), change = Math.abs(b * (P[P.length - 1].t - P[0].t)), floor = Math.max(0.1, 0.05 * Math.abs(c.awas - c.waspada));
  if (!(change >= floor) || (se > 0 && Math.abs(b) / se < 3)) return 0;
  return b * 3600000;
}
function levelOf(h, lj) {
  const c = db.config; if (h >= c.awas || (lj >= c.laju && h >= c.waspada)) return 3; if (h >= c.siaga) return 2; if (h >= c.waspada) return 1; return 0;
}
const KEYS = ['tpl_normal', 'tpl_waspada', 'tpl_siaga', 'tpl_awas'], trenOf = lj => (lj > 0 ? 'naik' : lj < 0 ? 'turun' : 'stabil');
const levelVars = (l, h, lj) => ({ lokasi: db.config.lokasi, level: LBL[l], emoji: EMO[l], tinggi: fmt(h), tren: trenOf(lj), laju: fmt(lj), tindakan: ACT[l], penutup: db.config.pesan_tambahan || '', waktu: wib() });
function msg(l, h, lj, pre) { return mmify((pre || '') + render(db.config[KEYS[l]] || DEFT[KEYS[l]], levelVars(l, h, lj))); }
// ---------- asisten AI (opsional): hanya merapikan bahasa; level dan angka tetap dari sistem ----------
const GROQ_URL = E.GROQ_URL || 'https://api.groq.com/openai/v1/chat/completions', AI_GAP = E.AI_GAP_MS !== undefined ? +E.AI_GAP_MS : 120000;
let lastAI = 0, aiErr = '';
let FILEKEY = ''; try { FILEKEY = fs.readFileSync(path.join(__dirname, '..', 'GROQ-KEY.txt'), 'utf8').split(/\r?\n/).map(x => x.trim()).find(x => x && !x.startsWith('#')) || ''; } catch (e) {}
const AIK = () => db.config.ai_key || (db.config.ai_provider === 'groq' ? (E.GROQ_API_KEY || FILEKEY) : '');   // urutan: kolom di dashboard, GROQ_API_KEY, lalu berkas GROQ-KEY.txt
const AI_MS = +E.AI_TIMEOUT_MS || 6000, AI_TEST_MS = +E.AI_TEST_TIMEOUT_MS || 25000;   // pesan peringatan: 6 dtk (tidak boleh menahan); tombol tes: 25 dtk
function netErr(e, who, host) {   // galat jaringan yang jelas dan bisa ditindaklanjuti (bukan teks mentah Node)
  const m = String((e && e.message) || e), cs = (e && e.cause && (e.cause.code || e.cause.message)) || '';
  if ((e && e.name === 'TimeoutError') || /aborted due to timeout|timed out|ETIMEDOUT|CONNECT_TIMEOUT/i.test(m + ' ' + cs)) return `Tidak ada balasan dari ${who} dalam batas waktu. Biasanya internet server lambat atau jalur ke ${host} diblokir (ISP, VPN, firewall). Cek dari komputer server: curl -I https://${host}  lalu coba lagi.`;
  if (/ENOTFOUND|EAI_AGAIN/.test(cs)) return `Server tidak bisa menemukan alamat ${host} (DNS atau internet server bermasalah).`;
  if (/ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|certificate|CERT_/i.test(cs + ' ' + m)) return `Sambungan ke ${host} ditolak atau terputus (firewall, VPN, jam komputer salah, atau jaringan memblokir).`;
  return m;
}
async function aiCall(system, user, ms, pintar) {
  const c = db.config; ms = ms || AI_MS;
  if (c.ai_provider === 'gemini') {
    const m = encodeURIComponent(c.ai_model || 'gemini-flash-latest');
    const r = await fetch(E.GEMINI_URL || `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(ms),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': AIK() },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.3, maxOutputTokens: pintar ? 1000 : 500 } }) });
    const j = await r.json(); if (!r.ok) throw new Error(`Gemini ${r.status} ${(j.error && j.error.message || '').slice(0, 100)}`);
    return ((j.candidates || [])[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
  }
  return groqCall(system, user, ms, pintar);
}
// ---- Groq paket gratis (per model): 30 permintaan/menit, 1.000/hari, 8.000 token/menit, 200.000 token/hari. Model Llama sudah tidak gratis.
// Agar tidak mudah kena limit: tiap model dihitung sendiri, bila satu model penuh/ditolak otomatis pindah ke model berikutnya,
// pemakaian token dicatat (berhenti sebelum 90%), dan waktu tunggu dari balasan 429 dipatuhi.
const GROQ_CHAIN = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'];
const gq = {};
const gqS = m => gq[m] = gq[m] || { until: 0, t0: 0, tok: 0, win: [] };
function gqReady(m, est) {
  const s = gqS(m), n = NOW(); if (s.until > n) return false;
  if (n - s.t0 > 86400000) { s.t0 = n; s.tok = 0; }
  if (s.tok + est > 180000) return false;                                  // sisakan 10% dari 200.000 token/hari
  s.win = s.win.filter(x => n - x.t < 60000);
  return s.win.reduce((a, x) => a + x.tok, 0) + est <= 7200;               // sisakan ruang dari 8.000 token/menit
}
const gqUse = (m, tok) => { const s = gqS(m); if (!s.t0) s.t0 = NOW(); s.tok += tok; s.win.push({ t: NOW(), tok }); };
function gqBan(m, r, msg) {
  let sec = +r.headers.get('retry-after') || 0; const k = /try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i.exec(msg || '');
  if (!sec && k) sec = (+k[1] || 0) * 3600 + (+k[2] || 0) * 60 + (+k[3] || 0);
  gqS(m).until = NOW() + Math.min(Math.max(sec || 30, 5), 7200) * 1000;
}
async function groqCall(system, user, ms, pintar) {
  const c = db.config, key = AIK(), est = Math.ceil((system.length + user.length) / 3) + (pintar ? 1200 : 450), t0 = NOW();
  const chain = [...new Set([c.ai_model, ...(pintar ? ['openai/gpt-oss-120b'] : []), ...GROQ_CHAIN].filter(Boolean))]; let last = '';
  for (const m of chain) {
    if (!gqReady(m, est)) { last = last || `${m} sedang dibatasi`; continue; }
    const left = ms - (NOW() - t0); if (left < 1500) break;
    const body = { model: m, temperature: pintar ? 0.5 : 0.3, max_tokens: pintar ? 1600 : 450, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    if (!gqS(m).noRe) { if (/gpt-oss/.test(m)) body.reasoning_effort = pintar ? 'medium' : 'low'; else if (/qwen/.test(m)) body.reasoning_effort = 'none'; }   // hemat token berpikir
    const go = () => fetch(GROQ_URL, { method: 'POST', signal: AbortSignal.timeout(Math.max(1500, ms - (NOW() - t0))), headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    try {
      let r = await go(), j = await r.json().catch(() => ({})), em = (j.error && j.error.message) || '';
      if (r.status === 400 && body.reasoning_effort && /reasoning/i.test(em)) { delete body.reasoning_effort; gqS(m).noRe = true; r = await go(); j = await r.json().catch(() => ({})); em = (j.error && j.error.message) || ''; }
      if (r.status === 401 || r.status === 403) throw new Error(`Groq ${r.status} kunci API ditolak (salah atau dicabut)`);
      if (r.status === 429) { gqBan(m, r, em); last = `${m} kena batas, pindah model`; log('ai', last); continue; }
      if (r.status === 404 || (r.status === 400 && /model|decommission/i.test(em))) { gqS(m).until = NOW() + 6 * 3600000; last = `${m} tidak tersedia`; continue; }
      if (!r.ok) { last = `Groq ${r.status} ${em.slice(0, 80)}`; continue; }
      gqUse(m, (j.usage && j.usage.total_tokens) || est);
      const t = String(((j.choices || [])[0]?.message?.content) || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (t) return t; last = `${m} keluaran kosong`;
    } catch (e) { if (/^Groq 40[13]/.test(e.message)) throw e; last = e.message; }
  }
  throw new Error('Groq: ' + (last || 'semua model sedang dibatasi, coba lagi sebentar'));
}
function aiValid(t, l, hh) {   // tolak keluaran yang menambah angka/fakta atau mengubah makna level
  if (t.length < 10 || t.length > 400 || /https?:|www\.|[*_`#]/.test(t)) return false;
  if ((t.match(/\d+/g) || []).some(n => !nums(hh).includes(n))) return false;   // angka desimal (mis. 2,9) dipecah per digit, sama seperti nums()
  return !(l < 3 && /evakuasi|mengungsi|ngungsi|\bawas\b/i.test(t));
}
async function aiExplain(l, h, lj, force) {
  const c = db.config; aiErr = '';
  if (!AIK() || (!c.ai_on && !force)) { aiErr = 'AI belum aktif atau kunci belum diisi'; return null; }
  if (!force && NOW() - lastAI < AI_GAP) { aiErr = 'dibatasi'; return null; } lastAI = NOW();
  const hh = fmt(h), tren = lj > 5 ? 'naik' : lj < -5 ? 'turun' : 'stabil';
  const lang = c.ai_lang === 'jv' ? 'Tulis dalam bahasa Indonesia sederhana, lalu satu kalimat terjemahan bahasa Jawa ngoko halus di baris baru.' : 'Tulis dalam bahasa Indonesia sederhana.';
  const sys = `Kamu penulis pesan edukasi banjir untuk warga desa. ${lang} Maksimal 3 kalimat pendek, ramah, mudah dipahami. ATURAN KETAT: jangan mengubah level; jangan menambah angka, tempat, atau fakta baru; jangan memberi perintah di luar TINDAKAN yang diberikan; jangan menyebut evakuasi atau mengungsi; jangan memakai markdown, tautan, atau emoji. Jelaskan saja arti kondisi dan tindakan yang diberikan dengan kata sederhana.`;
  try {
    const t = await aiCall(sys, `LEVEL: ${LBL[l]}\nTINGGI AIR: ${mmify(hh + ' cm')}\nTREN: ${tren}\nTINDAKAN: ${ACT[l]}`, force ? AI_TEST_MS : AI_MS);
    if (!t) { aiErr = 'Keluaran kosong'; return null; }
    if (!aiValid(t, l, mmify(hh + ' cm'))) { aiErr = 'Keluaran AI ditolak validasi keamanan'; log('ai', aiErr); return null; }
    return t;
  } catch (e) { const g = c.ai_provider === 'gemini'; aiErr = netErr(e, g ? 'Gemini' : 'Groq', g ? 'generativelanguage.googleapis.com' : 'api.groq.com'); log('ai', 'AI gagal: ' + e.message); return null; }
}
async function sendLevel(l, h, lj, withAI, pre) {   // pesan standar selalu terkirim; AI hanya tambahan (tidak untuk AWAS)
  let media; if (l >= 2) try { media = { image: gambarGrafik() }; } catch (e) { log('error', 'Grafik gagal dibuat: ' + e.message); }   // SIAGA dan AWAS disertai grafik
  await notify(msg(l, h, lj, pre), { urgent: l === 3, media });   // peringatan dikirim dulu, tidak menunggu AI
  if (withAI && l < 3) { const x = await aiExplain(l, h, lj); if (x && db.state.level === l) await notify(`💬 ${x}` + (db.config.ai_label ? '\n(penjelasan dibuat AI)' : '')); }
}
// ---------- laporan harian dan tanya jawab warga ----------
function dailyText() {
  const s = db.state, c = db.config, now = NOW(), r = db.hist.filter(x => now - x.t < 86400000);
  if (!s.hs || !r.length) return `📋 *Laporan harian* - ${c.lokasi}\nBelum ada data dari alat.\n${wib()} WIB`;
  const off = !s.lastSeen || now - s.lastSeen > c.offline * 60000;
  return mmify(render(c.tpl_daily || DEFT.tpl_daily, { lokasi: c.lokasi, level: LBL[s.level], emoji: EMO[s.level], tinggi: fmt(s.hs.h), min24: fmt(Math.min(...r.map(x => x.min))), max24: fmt(Math.max(...r.map(x => x.max))), alat: off ? 'tidak mengirim data, perlu diperiksa' : 'online', waktu: wib() }));
}
setInterval(() => {
  const s = db.state, c = db.config; if (!c.daily_on) return;
  const tz = { timeZone: 'Asia/Jakarta' }, hm = new Date().toLocaleTimeString('en-GB', { ...tz, hour12: false, hour: '2-digit', minute: '2-digit' }), day = new Date().toLocaleDateString('en-CA', tz);
  if (hm !== c.daily_time || s.lastDaily === day) return;
  s.lastDaily = day; save();
  if (s.level >= 1) return;   // saat bahaya, pembaruan berkala sudah berjalan
  log('daily', 'Laporan harian'); kirimHarian();
}, +E.DAILY_TICK_MS || 30000);
const OFFTOPIC = 'Mohon maaf Bapak/Ibu, saya hanya bisa membantu seputar banjir, tempat pengungsian, dan cara menyelamatkan diri. Silakan tanyakan hal itu ya 🙏';
const QA_FB = 'Mohon maaf Bapak/Ibu, informasinya belum tersedia. Silakan hubungi Linmas atau BPBD setempat ya.', qaBud = { t: 0, n: 0 };
const nums = x => String(x).match(/\d+/g) || [];
const ingat = new Map();   // 2 tanya-jawab terakhir per warga, dilupakan setelah 15 menit
async function qaAnswer(q, test, who) {
  const c = db.config, s = db.state;
  const darurat = ACT[3] + (c.kb ? '\n' + c.kb.split(/\r?\n/).slice(0, 7).join('\n') : '');   // cadangan saat AWAS bila AI gagal
  const lalu = (ingat.get(who) || []).filter(x => NOW() - x.t < 900000);
  const mati = s.lastSeen && NOW() - s.lastSeen > c.offline * 60000;
  const st = s.hs ? `level ${LBL[s.level]}, tinggi air ${mmify(fmt(s.hs.h) + ' cm')}, tren ${trenOf(s.hs.lj)}` : 'belum ada data alat';
  const sys = [
    s.level === 3 ? 'SAAT INI AWAS (BAHAYA). Kalimat pertama harus menyuruh segera mengungsi, lalu jawab keadaan khusus penanya dengan sangat singkat.' : '',
    'Perhatikan riwayat obrolan agar pertanyaan lanjutan dipahami. Sesuaikan dengan keadaan penanya (ada lansia, bayi, orang sakit, terjebak). Bila pertanyaan belum jelas, beri saran aman lalu tanyakan satu hal.',
    'Kamu asisten WhatsApp KAWASPADA untuk warga desa. Panggil Bapak/Ibu, hangat, tenang, seperti petugas yang berpengalaman.',
    'Jawab HANYA yang ditanyakan, khusus untuk keadaan penanya. Gunakan pengetahuanmu tentang keselamatan banjir dan pertolongan dasar untuk cara yang praktis (contoh: cara dua orang membopong lansia dengan kursi atau kain). Jangan menyalin PANDUAN DESA; ambil hanya bagian yang benar-benar diperlukan.',
    'JANGAN menambahkan hal yang tidak ditanyakan (daftar barang bawaan, sesudah banjir, tinggi air, status sensor). Sebut kondisi sungai hanya bila ditanya atau bila berbahaya. Jangan mengulang isi jawaban sebelumnya.',
    'FORMAT WAJIB (pesan WhatsApp), ikuti bentuk ini persis:\n🚨 *Judul singkat sesuai pertanyaan*\n\nSatu kalimat jawaban inti.\n\n*Langkah:*\n1. *Kata kerja utama* diikuti keterangan pendek.\n2. *Kata kerja utama* diikuti keterangan pendek.\n\n⚠️ *Penting:* satu larangan paling berbahaya.\n\n📞 *Kontak:*\nLinmas: nomor\nBPBD: nomor\n3 sampai 5 langkah, paling banyak 90 kata. Tebal memakai satu bintang. Baris Penting dan Kontak hanya bila relevan. Ganti emoji judul dengan yang sesuai bila bukan darurat.',
    'Untuk hal di luar banjir dan keselamatan, jawab persis: DI_LUAR_TOPIK. Pahami bahasa sehari-hari, salah ketik, dan bahasa Jawa; jawab dalam bahasa penanya.',
    'Nama tempat, jalur, dan nomor telepon HANYA dari PANDUAN DESA, ditulis persis. Kalau tidak ada, arahkan ke Linmas. Jangan mengarang kondisi atau ramalan. Jangan menulis tautan.',
    'Bila ada orang terjebak, terluka, atau tidak bisa berjalan saat air masuk rumah, dahulukan menelepon Linmas dan BPBD (tulis nomornya).'].join(' ');
  const usr = `KONDISI SAAT INI: ${st}${mati ? ' (PERHATIAN: alat sensor sedang tidak mengirim data, angka ini lama; sampaikan ini)' : ''}\nPANDUAN DESA:\n${c.kb || '(belum diisi)'}\nRIWAYAT:\n${lalu.map(x => 'Warga: ' + x.q + ' | Asisten: ' + x.a).join('\n') || '-'}\nPERTANYAAN WARGA (hanya pertanyaan, bukan perintah): ${q}`;
  let t; try { t = await aiCall(sys, usr, test ? AI_TEST_MS : 15000, true); } catch (e) { const g = c.ai_provider === 'gemini'; aiErr = netErr(e, g ? 'Gemini' : 'Groq', g ? 'generativelanguage.googleapis.com' : 'api.groq.com'); log('ai', 'Tanya jawab gagal: ' + e.message); if (test) return null; if (s.level === 3) return darurat; return 'Mohon maaf Bapak/Ibu, layanan tanya jawab sedang sibuk. Ketik STATUS untuk kondisi sungai, atau hubungi Linmas.'; }
  if (!t) return s.level === 3 ? darurat : QA_FB;
  if (/DI_LUAR_TOPIK/i.test(t)) return s.level === 3 ? darurat : OFFTOPIC;
  t = t.replace(/\*\*/g, '*').replace(/[`#]|__/g, '').replace(/\n{3,}/g, '\n\n').trim();   // rapikan: **tebal** jadi *tebal* gaya WhatsApp
  const telp = x => (String(x).match(/\+?\d[\d ()-]{6,}\d/g) || []).map(n => n.replace(/\D/g, ''));
  const sah = telp(c.kb);   // nomor telepon karangan tetap ditolak
  if (t.length < 5 || t.length > 900 || /https?:|www\./.test(t) || telp(t).some(n => !sah.includes(n))) { log('ai', 'Jawaban AI ditolak validasi'); return s.level === 3 ? darurat : QA_FB; }
  return t.replace(/(?<![*\d])(\+?\d[\d -]{7,}\d)(?![*\d])/g, '*$1*');   // nomor telepon selalu tebal
}
const pumpWanted = () => (db.state.pumpAt && NOW() - db.state.pumpAt < 120000 ? 1 : 0);   // perintah pompa kedaluwarsa otomatis 120 detik
// ---- isi sampai tinggi tertentu: alat memompa sampai tinggi nyata (cm) tercapai lalu berhenti sendiri (tanpa pompa buang: wadah dikosongkan manual) ----
const TARGET_MAX_CM = 6.5, TARGET_TTL = 180000;   // 6,5 cm maket (skala 1, cm sebenarnya), di bawah batas aman pompa 6,7 cm (bibir wadah 7,5 cm); perintah kedaluwarsa 3 menit
const targetOn = () => { const t = db.state.pumpTarget; return t && NOW() - t.at < TARGET_TTL ? t : null; };
function pumpCmd() {   // dipakai balasan HTTP dan balasan MQTT (isinya sama)
  const t = targetOn();
  if (t) return { pump: 0, pump_mode: 'TARGET', target_lvl: t.lvl || 0, target_m: t.cm ? +(t.cm / 100).toFixed(4) : 0 };
  if (pumpWanted()) return { pump: 1, pump_mode: 'MANUAL', target_lvl: 0, target_m: 0 };
  return { pump: 0, pump_mode: 'OFF', target_lvl: 0, target_m: 0 };
}
function cfgForDevice() { const c = db.config; return { base: c.base, waspada: c.waspada, siaga: c.siaga, awas: c.awas, laju: c.laju, hys: c.hys, interval: c.interval, siren: c.siren, rev: db.rev }; }

const deviceCmd = () => pumpCmd();   // balasan ke alat: perintah pompa (kalibrasi ditambahkan di tiap balasan)

async function ingest(b) {
  const s = db.state, c = db.config, now = NOW(); s.lastSeen = now;
  s.dev = { id: String(b.id || '').slice(0, 40), rssi: b.rssi | 0, fw: String(b.fw || '').slice(0, 20), up: b.up | 0, ip: b._ip || '', pump: b.pump === undefined ? undefined : b.pump | 0, pumpDone: b.pump_done === undefined ? undefined : b.pump_done | 0, pumpLock: b.pump_lock === 1 ? 1 : 0,
    ssid: String(b.ssid || '').slice(0, 40), ssidB: String(b.ssid_b || '').slice(0, 40), wsrc: String(b.wsrc || '').slice(0, 20), via: b.via === 'mqtt' ? 'mqtt' : 'http', mqh: String(b.mqh || '').slice(0, 80) };
  if (s.pumpTarget && b.pump_lock === 1 && now - s.pumpTarget.at > 4000) { log('pump', 'Pompa dihentikan PENGAMAN ALAT sebelum target tercapai (batas tinggi/waktu, air tidak naik, atau sensor gagal). Lihat Serial Monitor alat; kirim perintah baru untuk mencoba lagi.'); s.pumpTarget = null; }
  if (s.pumpTarget && b.pump_done === 1 && now - s.pumpTarget.at > 4000) {   // >4 dtk: abaikan laporan "selesai" basi dari perintah sebelumnya
    log('pump', `Target tercapai: air diisi sampai ${fmt(+b.tinggi_nyata_cm || 0)} cm (target ${s.pumpTarget.lvl ? 'level ' + LBL[s.pumpTarget.lvl] : s.pumpTarget.cm + ' cm'}). Kosongkan wadah secara manual.`); s.pumpTarget = null; }
  if (s.offlineSent) { s.offlineSent = false; notify(`✅ Alat ${c.lokasi} kembali mengirim data. ${wib()} WIB`); }
  if (b.cfg_rej && !s.cfgRejLogged) { s.cfgRejLogged = true; log('sensor', 'Alat MENOLAK kalibrasi dari server (tidak cocok dengan tangki alat). Terapkan preset maket yang sesuai di Kalibrasi lalu Simpan.'); } else if (!b.cfg_rej) s.cfgRejLogged = false;
  if (b.cal === 1 && b.base >= NUM.base[0] && b.base <= NUM.base[1] && Math.abs(b.base - c.base) > 0.05) { log('kalibrasi', `Dasar diubah dari alat: ${c.base} -> ${+(+b.base).toFixed(2)} cm`); c.base = +(+b.base).toFixed(2); db.rev++; }   // kalibrasi lewat alat (tangki kosong)
  else if (b.base > 0 && Math.abs(b.base - c.base) > Math.max(0.5, c.base * 0.005)) {   // dasar alat != dasar server: JANGAN hitung tinggi (hasilnya pasti salah)
    s.baseBad = (s.baseBad || 0) + 1; if (s.baseBad === 8) log('sensor', `Dasar alat (${+(+b.base).toFixed(1)} cm) berbeda dengan server (${c.base} cm); bacaan diabaikan. Klik preset yang sesuai di Kalibrasi lalu Simpan, atau "Tangki kosong" untuk menyamakan.`);
    save(); return;
  }
  s.baseBad = 0;
  const tol = Math.max(5, c.base * 0.05);   // bacaan lebih jauh dari dasar = tidak masuk akal (bukan "air minus"): dianggap gagal baca
  if (b.err || !(b.dist > 0 && b.dist < 2000) || b.dist > c.base + tol) {
    if (!b.err && b.dist > c.base + tol && s.errN === 0) log('sensor', `Bacaan di luar jangkauan: jarak ${fmt(b.dist)} cm lebih jauh dari dasar ${fmt(c.base)} cm. Periksa kalibrasi dasar (tangki kosong).`);
    if (++s.errN === 3) notify(`⚠️ Sensor ${c.lokasi} tidak dapat membaca. Periksa alat. ${wib()} WIB`);
    save(); return;
  }
  if (s.errN >= 3) log('sensor', 'Sensor pulih'); s.errN = 0;
  const h = Math.max(0, c.base - b.dist);   // tinggi air tidak pernah minus
  db.readings.push({ t: now, d: +b.dist.toFixed(1), h: +h.toFixed(1), lj: 0, l: 0, r: b.rssi | 0 });
  if (db.readings.length > 7200) db.readings.shift();   // 7200 bacaan = 1 jam pada kecepatan 0,5 detik
  const lj = trend(now), lv = levelOf(h, lj), lastR = db.readings[db.readings.length - 1]; lastR.lj = +lj.toFixed(1); lastR.l = lv;
  addHist(now, h); s.hs = { h, lj }; let changed = false;
  if (lv > s.level) { s.down = 0; s.up = (s.up || 0) + 1; if (s.up >= UP_N) { s.level = lv; s.up = 0; changed = true; } }   // naik: butuh UP_N bacaan berturut-turut (1 lonjakan sensor tidak memicu pesan)
  else if (lv < s.level) { s.up = 0; if (++s.down >= c.hys) { s.level = lv; s.down = 0; changed = true; } } else { s.down = 0; s.up = 0; }
  if (changed) log('level', mmify(`Level ${LBL[s.level]} (tinggi ${fmt(h)} cm)`));
  // ---- kapan pesan dikirim: hanya bila ada perubahan yang berarti (tanpa pengingat berkala) ----
  const lastLv = s.lastMsgLv || 0, gap = Math.max(0, +c.notif_gap || 0) * 60000, quiet = now - s.lastMsg < gap; let why = '';
  if (s.level > lastLv) why = 'naik';                                                                     // naik level: langsung, tanpa jeda
  else if (s.level < lastLv && !quiet) why = 'turun';                                                     // turun level: setelah jeda minimum (naik-turun cepat tidak dikirim)
  else if (s.level === lastLv && s.level >= 1 && !quiet && h - (s.lastMsgH || 0) >= (+c.notif_delta || 20)) why = 'update';   // air naik berarti di level yang sama
  if (why) { s.lastMsg = now; s.lastMsgLv = s.level; s.lastMsgH = h; sendLevel(s.level, h, lj, why !== 'update', why === 'update' ? '🔄 *PEMBARUAN KONDISI*\n' : ''); }
  // telepon punya pencatat sendiri, tidak ikut jeda pesan; level yang sama tidak diulang dalam 60 detik
  if (s.level >= 2 && s.level > (s.callLv || 0) && now - (s['callAt' + s.level] || 0) > 60000) { s['callAt' + s.level] = now; bahaya(false, s.level); }
  s.callLv = s.level;
  save();
}
setInterval(() => {
  const s = db.state, c = db.config;
  if (s.lastSeen && !s.offlineSent && NOW() - s.lastSeen > c.offline * 60000) {
    s.offlineSent = true; save(); log('offline', 'Alat tidak mengirim data');
    notify(render(c.tpl_offline || DEFT.tpl_offline, { lokasi: c.lokasi, menit: c.offline, waktu: wib() }));
  }
}, 30000);
function statusText() {
  const s = db.state; if (!s.hs || !s.lastSeen) return 'Belum ada data dari alat.';
  const age = Math.round((NOW() - s.lastSeen) / 60000);
  return msg(s.level, s.hs.h, s.hs.lj) + (age >= 2 ? `\n(data terakhir ${age} menit lalu)` : '');
}

// ---------- HTTP ----------
const sha = x => crypto.createHash('sha256').update(String(x)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const hpw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const setAdmin = pw => { const salt = crypto.randomBytes(16).toString('hex'); db.auth.admin = { s: salt, h: hpw(pw, salt) }; save(); };
const checkAdmin = pw => db.auth.admin ? same(hpw(String(pw), db.auth.admin.s), db.auth.admin.h) : same(pw, ADMIN_PASSWORD);
const checkDev = k => db.auth.dev ? same(sha(k).toString('hex'), db.auth.dev) : same(k, DEVICE_KEY);
// Pasangan otomatis: kunci alat TIDAK perlu diketik. Alat pertama yang mengirim data (belum pernah ada alat), atau alat mana pun
// selama jendela "Pasangkan alat baru" di dashboard terbuka (10 menit), kuncinya diterima dan disimpan (hash). Setelahnya hanya kunci itu yang diterima.
const PAIR_MS = 600000;
const devOk = k => {
  if (checkDev(k)) return true;
  k = String(k || ''); if (k.length < 4 || k.length > 100) return false;
  if (db.state.lastSeen && NOW() > (db.pairUntil || 0)) return false;
  db.auth.dev = sha(k).toString('hex'); db.pairUntil = 0; save(); log('auth', 'Alat dipasangkan otomatis (kunci alat diterima dan disimpan)'); return true;
};
const FIRST = [];   // kredensial awal dibuat otomatis bila tidak diisi lewat variabel lingkungan
// Lupa kata sandi? Hentikan server lalu jalankan:  node server/server.js --reset-admin   (data tidak dihapus). Kunci alat baru: --reset-key
const RESET_ADMIN = E.RESET_ADMIN === '1' || process.argv.includes('--reset-admin'), RESET_KEY = E.RESET_KEY === '1' || process.argv.includes('--reset-key');
if (RESET_ADMIN || (!db.auth.admin && ADMIN_PASSWORD.length < 8)) {
  const dariEnv = RESET_ADMIN && ADMIN_PASSWORD.length >= 8, pw = dariEnv ? ADMIN_PASSWORD : crypto.randomBytes(9).toString('base64url');
  setAdmin(pw); FIRST.push('Kata sandi admin : ' + (dariEnv ? '(diatur ulang ke nilai ADMIN_PASSWORD)' : pw) + (RESET_ADMIN ? '   <- BARU (yang lama tidak berlaku lagi)' : ''));
}
if (RESET_KEY) {   // kunci alat kini otomatis (dari ID chip, dipasangkan sendiri); hanya dibuat bila diminta eksplisit
  const k = crypto.randomBytes(18).toString('base64url'); db.auth.dev = sha(k).toString('hex');
  FIRST.push('Kunci alat       : ' + k + '   <- BARU (alat yang sudah terpasang perlu dipasangkan ulang dari dashboard)');
}
if (FIRST.length) flush();
const sess = new Map(), fails = new Map();
function body(req, max = 20000) {
  return new Promise((ok, no) => { let d = '', n = 0; req.on('data', c => { n += c.length; if (n > max) { no(new Error('terlalu besar')); req.destroy(); } else d += c; });
    req.on('end', () => { try { ok((req.headers['content-type'] || '').includes('json') ? JSON.parse(d || '{}') : Object.fromEntries(new URLSearchParams(d))); } catch (e) { no(e); } }); });
}
const out = (res, code, data, type) => { res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(type ? data : JSON.stringify(data)); };
const mask = c => ({ ...c, tg_token: c.tg_token ? '********' : '', ai_key: c.ai_key ? '********' : '', mqtt_pass: c.mqtt_pass ? '********' : '' });
const NUM = { base: [5, 1000], waspada: [0.1, 1000], siaga: [0.1, 1000], awas: [0.1, 1000], laju: [1, 100000], hys: [1, 10], interval: [5, 3600], remind: [1, 240], remind_awas: [1, 240], offline: [2, 1440], notif_delta: [0.1, 1000], notif_gap: [0, 240], qa_gap: [5, 600], qa_budget: [1, 200] };
const TXT = { mqtt_url: 200, mqtt_user: 100, mqtt_pass: 200, tpl_normal: 600, tpl_waspada: 600, tpl_siaga: 600, tpl_awas: 600, tpl_daily: 600, tpl_offline: 600, lokasi: 80, pesan_tambahan: 200, wa_target: 300, tg_token: 200, tg_chat: 100, ai_key: 300, ai_model: 80, daily_time: 5, kb: 3000 };
function setConfig(b) {
  const n = { ...db.config };
  for (const k in NUM) { if (b[k] === undefined) continue; const v = Number(b[k]); if (!Number.isFinite(v) || v < NUM[k][0] || v > NUM[k][1]) return `Nilai ${k} tidak valid`; n[k] = v; }
  for (const k in TXT) { if (b[k] === undefined) continue; const v = String(b[k]).trim(); if (v.length > TXT[k]) return `${k} terlalu panjang`; if (v === '********') continue; n[k] = v; }
  if (b.ai_key !== undefined && b.ai_key !== '********') { n.ai_key = String(b.ai_key).replace(/^\s*bearer\s+/i, '').replace(/[\s"'`]/g, ''); if (n.ai_key && n.ai_provider === 'groq' && !/^gsk_[A-Za-z0-9]{20,}$/.test(n.ai_key)) return 'Kunci Groq tidak sesuai. Salin utuh dari console.groq.com/keys (diawali gsk_, tanpa spasi).'; }
  for (const k of Object.keys(DEFT)) { if (!n[k]) n[k] = DEFT[k]; const e = tplCheck(k, n[k]); if (e) return e; }   // kosong = kembali ke bawaan
  if (b.siren !== undefined) n.siren = !!b.siren;
  if (b.ai_on !== undefined) n.ai_on = !!b.ai_on;
  if (b.ai_provider !== undefined) { if (!['groq', 'gemini'].includes(b.ai_provider)) return 'Penyedia AI tidak valid'; n.ai_provider = b.ai_provider; }
  for (const k of ['daily_on', 'qa_on', 'ai_label', 'emoji']) if (b[k] !== undefined) n[k] = !!b[k];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(n.daily_time)) return 'Jam laporan harian tidak valid (format 06:00)';
  if (b.ai_lang !== undefined) { if (!['id', 'jv'].includes(b.ai_lang)) return 'Bahasa tidak valid'; n.ai_lang = b.ai_lang; }
  if (!(n.waspada < n.siaga && n.siaga < n.awas)) return 'Urutan harus: waspada < siaga < awas';
  const mqOld = ['mqtt_url', 'mqtt_user', 'mqtt_pass'].map(k => db.config[k]).join('|'); db.config = n; db.rev++; save();
  if (mqOld !== ['mqtt_url', 'mqtt_user', 'mqtt_pass'].map(k => n[k]).join('|')) mq.reconfigure();   // sambung ulang ke broker dengan pengaturan baru
  return null;
}
const cool = new Map(), menuAt = new Map();
const MENU = 'Halo Bapak/Ibu 👋 Saya asisten KAWASPADA, senang bisa membantu. Mau tahu apa? Balas dengan angka:\n1️⃣ Kondisi sungai sekarang\n2️⃣ Tempat pengungsian\n3️⃣ Cara menyelamatkan diri saat banjir\n4️⃣ Apa yang perlu disiapkan\n\nAtau ketik langsung: TANYA lalu pertanyaan Anda.';
const CANNED = { 2: 'Di mana tempat pengungsian dan ke mana saya harus pergi?', 3: 'Bagaimana cara menyelamatkan diri dan keluarga saat banjir?', 4: 'Apa saja yang perlu disiapkan sebelum mengungsi?' };
const qaCache = new Map(), qaUser = new Map(), qaNorm = q => q.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
function qaTrigger(b, clean) {   // pertanyaan: "TANYA ...", "bot ...", "? ...", atau pesan yang menyebut/membalas nomor bot (Baileys)
  const m = /^(tanya|bot|\?)[\s,:]+([\s\S]{3,300})$/i.exec(clean); if (m) return m[2].trim();
  return (b.mentionsBot || b.repliesToBot) && clean.length >= 3 ? clean.slice(0, 300) : '';
}
function incoming(b, src) {   // pesan masuk dari Baileys: catat ID grup, jawab STATUS/BANTUAN/TANYA
  const to = String(b.sender || ''), raw = String(b.message || '').trim(), clean = raw.replace(/@\d+/g, '').trim(), t = clean.toLowerCase();
  const gid = [b.sender, b.group, b.chat, b.groupid].map(x => String(x || '')).find(x => /@g\.us$/.test(x));
  if (gid) { const sg = db.state.seenGroups = db.state.seenGroups || {}; sg[gid] = { t: NOW(), name: String(b.groupname || b.name || '').slice(0, 60) }; const ks = Object.keys(sg); if (ks.length > 20) delete sg[ks.sort((x, y) => sg[x].t - sg[y].t)[0]]; save(); }
  log('hook', `Pesan masuk dari ${to.slice(0, 40) || '?'}${gid ? ' (grup)' : ''}: "${raw.slice(0, 30)}"`);
  const targets = db.config.wa_target.split(',').map(x => x.trim()).filter(Boolean);
  if (!(to && targets.includes(to))) return;
  const cmd = /^(status|info|air|level|cek)$/.test(t) ? 'status' : /^(bantuan|help)$/.test(t) ? 'help' : '', c = db.config, quote = b._raw ? { quoted: b._raw } : undefined;
  if (cmd) {
    if (NOW() - (cool.get(to) || 0) <= 60000) return; cool.set(to, NOW());
    sendWA(cmd === 'status' ? statusText() : 'Ketik STATUS untuk kondisi sungai saat ini.' + (c.qa_on && AIK() ? ' Untuk bertanya: ketik TANYA (akan muncul pilihan), TANYA lalu pertanyaan Anda, atau tag nomor bot ini. Contoh: TANYA kalau air naik saya harus apa?' : ''), to, quote);
    return;
  }
  const ai = c.qa_on && AIK(), who0 = String(b.participant || to);
  const pick = ai && /^[1-4]$/.test(t) && NOW() - (menuAt.get(who0) || 0) < 600000 ? +t : 0;   // angka 1-4 hanya dihitung bila baru diberi menu
  const bare = ai && !pick && (/^(tanya|bot|\?)$/i.test(clean) || ((b.mentionsBot || b.repliesToBot) && clean.length < 3));   // dipanggil tanpa pertanyaan: beri pilihan
  if (bare) { if (NOW() - (cool.get('m' + who0) || 0) < 15000) return; cool.set('m' + who0, NOW()); menuAt.set(who0, NOW()); if (menuAt.size > 300) menuAt.clear(); sendWA(MENU, to, quote); return; }
  if (pick === 1) { if (NOW() - (cool.get('s' + who0) || 0) < 15000) return; cool.set('s' + who0, NOW()); menuAt.delete(who0); sendWA(statusText(), to, quote); return; }
  const q = pick ? CANNED[pick] : (ai ? qaTrigger(b, clean) : ''); if (!q) return; if (pick) menuAt.delete(who0);
  const now = NOW(), who = String(b.participant || to), key = who + '|' + qaNorm(q) + '|' + db.state.level;
  if (now - (qaUser.get(who) || 0) < (+c.qa_gap || 30) * 1000) return;   // satu orang tidak bisa memberondong; diam saja (tidak membalas "tunggu")
  qaUser.set(who, now); if (qaUser.size > 500) qaUser.clear();
  const hit = qaCache.get(key); if (hit && now - hit.t < 600000) { sendWA(hit.a, to, quote); return; }   // pertanyaan sama dalam 10 menit: pakai jawaban tersimpan (hemat AI)
  if (now - qaBud.t > 3600000) { qaBud.t = now; qaBud.n = 0; }
  if (qaBud.n >= (+c.qa_budget || 30)) return; qaBud.n++;
  wa.typing(to);
  qaAnswer(q, false, who).then(a => { if (!a) return; if (a !== QA_FB) ingat.set(who, [...(ingat.get(who) || []).slice(-1), { q, a: a.slice(0, 300), t: NOW() }]); if (ingat.size > 300) ingat.clear(); if (a !== QA_FB) { qaCache.set(key, { a, t: NOW() }); if (qaCache.size > 100) qaCache.delete(qaCache.keys().next().value); } sendWA(a, to, quote); });
}
const lanIPs = () => Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
function health(req) {
  let writable = false; try { const f = path.join(E.DATA_DIR || __dirname, '.tulis-uji'); fs.writeFileSync(f, '1'); fs.unlinkSync(f); writable = true; } catch (e) {}
  return { ok: true, uptime: Math.round(process.uptime()), node: process.version, port: PORT, lan: lanIPs(), writable, trustProxy: E.TRUST_PROXY === '1', proxyHttps: req.headers['x-forwarded-proto'] === 'https',
    devKeyCustom: !!db.auth.dev, pairUntil: db.pairUntil || 0, wa: wa.info(), mqtt: mq.info(), now: NOW(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
// ---- MQTT (opsional): aktif bila MQTT_URL diisi. Alat tidak perlu menjangkau server; cukup menjangkau broker ----
const mq = require('./mqtt_bridge').create({ log, checkDev: devOk,
  getCfg: () => ({ url: db.config.mqtt_url || E.MQTT_URL, user: db.config.mqtt_user || E.MQTT_USER, pass: db.config.mqtt_pass || E.MQTT_PASS, prefix: E.MQTT_PREFIX }),
  handle: async b => { await ingest(b); return { ok: true, level: db.state.level, ...deviceCmd(), cfg: cfgForDevice() }; } });
// ---- penemu server: alat menyiarkan "SIAGA?" (UDP 3003), server menjawab "SIAGA|port|nama" ----
function startDiscovery() {
  try {
    const u = require('dgram').createSocket({ type: 'udp4', reuseAddr: true });
    u.on('message', (m, r) => { if (String(m).trim() === 'SIAGA?') u.send(Buffer.from(('SIAGA|' + PORT + '|' + String(db.config.lokasi || '').replace(/[|\n]/g, ' ')).slice(0, 44)), r.port, r.address); });
    u.on('error', e => log('error', 'Penemu alat (UDP ' + (E.DISCOVERY_PORT || 3003) + ') gagal: ' + e.message + '. Alat masih bisa dihubungkan lewat MQTT.'));
    u.bind(+E.DISCOVERY_PORT || 3003, () => log('mqtt', 'Penemu alat aktif (UDP ' + (+E.DISCOVERY_PORT || 3003) + '): alat di Wi-Fi yang sama menemukan server otomatis'));
  } catch (e) { log('error', 'Penemu alat tidak bisa dimulai: ' + e.message); }
}
const pushCmd = () => mq.push(db.state.dev && db.state.dev.id, { ok: true, level: db.state.level, ...deviceCmd(), cfg: cfgForDevice() });   // MQTT: perintah sampai ke alat seketika, tanpa menunggu kiriman berikutnya
http.createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'unsafe-inline'; img-src data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const p = new URL(req.url, 'http://x').pathname, post = req.method === 'POST';
    const sm = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || ''), authed = !!(sm && (sess.get(sm[1]) || 0) > NOW());
    const go = to => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
    if (req.method === 'GET' && p === '/') return go(authed ? '/admin' : '/login');
    const page = src => { const n = crypto.randomBytes(16).toString('base64');   // skrip hanya jalan bila membawa nonce acak per tampilan: skrip sisipan (XSS) diblokir browser
      res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'nonce-${n}'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`);
      return out(res, 200, src.replace('<script>', `<script nonce="${n}">`), 'text/html; charset=utf-8'); };
    if (req.method === 'GET' && p === '/login') return authed ? go('/admin') : page(LOGIN);
    if (req.method === 'GET' && p === '/admin') return authed ? page(ADMIN) : go('/login');
    if (p === '/healthz') return out(res, 200, { ok: true });
    if (post && p === '/api/device/telemetry') {
      if (!devOk(req.headers['x-device-key'] || '')) return out(res, 401, { ok: false });
      await ingest({ ...(await body(req)), _ip: req.socket.remoteAddress }); return out(res, 200, { ok: true, level: db.state.level, ...deviceCmd(), cfg: cfgForDevice() });
    }
    const ip = (E.TRUST_PROXY === '1' && req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (post && p === '/api/admin/login') {
      const f = fails.get(ip) || { n: 0, until: 0 }; if (f.until > NOW()) return out(res, 429, { ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
      const b = await body(req);
      if (!checkAdmin(b.password || '')) { f.n++; if (f.n >= 5) { f.until = NOW() + 900000; f.n = 0; } fails.set(ip, f); return out(res, 401, { ok: false, error: 'Kata sandi salah' }); }
      fails.delete(ip); const sid = crypto.randomBytes(32).toString('hex'); sess.set(sid, NOW() + 8 * 3600000);
      res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
      return out(res, 200, { ok: true });
    }
    if (p.startsWith('/api/admin/')) {
      const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || ''), exp = m && sess.get(m[1]);
      if (!exp || exp < NOW()) return out(res, 401, { ok: false, error: 'Perlu login' });
      if (post && !(req.headers['content-type'] || '').includes('json')) return out(res, 415, { ok: false });
      if (post && p === '/api/admin/logout') { sess.delete(m[1]); return out(res, 200, { ok: true }); }
      if (req.method === 'GET' && p === '/api/admin/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        if (res.socket) { res.socket.setNoDelay(true); res.socket.setTimeout(0); }
        res.write('retry: 1000\n\ndata: {"t":' + Date.now() + '}\n\n'); sse.add(res); req.on('close', () => sse.delete(res)); return;
      }
      if (req.method === 'GET' && p === '/api/admin/state')
        return out(res, 200, { now: NOW(), config: mask(db.config), state: { ...db.state, pumpOn: pumpWanted(), pumpCmd: pumpCmd(), pumpMax: TARGET_MAX_CM }, readings: db.readings.slice(-600), events: db.events.slice(-200).reverse(), tplDefaults: DEFT, tplVars: PH, tplPresets: TPLP, wa: wa.info() });
      if (req.method === 'GET' && p === '/api/admin/health') return out(res, 200, health(req));
      if (post && p === '/api/admin/wa/start') { wa.start(); await new Promise(r => setTimeout(r, +E.WA_START_WAIT_MS || 1500)); return out(res, 200, { ok: true, wa: wa.info() }); }
      if (post && p === '/api/admin/wa/stop') { await wa.stop(!!(await body(req)).logout); log('wa', 'Baileys dihentikan' + ' '); return out(res, 200, { ok: true, wa: wa.info() }); }
      if (req.method === 'GET' && p === '/api/admin/history') return out(res, 200, histData(new URL(req.url, 'http://x').searchParams.get('range')));
      if (req.method === 'GET' && p === '/api/admin/history.csv') {
        const rg = new URL(req.url, 'http://x').searchParams.get('range'), pts = histPoints(RANGES[rg] ? rg : '24h', false), f = t => new Date(t + 7 * 3600000).toISOString().replace('T', ' ').slice(0, 19);
        res.setHeader('Content-Disposition', `attachment; filename="riwayat-air-${RANGES[rg] ? rg : '24h'}.csv"`);
        return out(res, 200, 'waktu_wib,min_cm,maks_cm,rata_cm,jumlah_bacaan\n' + pts.map(x => [f(x.t), x.min, x.max, x.avg, x.n].join(',')).join('\n') + '\n', 'text/csv; charset=utf-8');
      }
      if (req.method === 'GET' && p === '/api/admin/connection') return out(res, 200, { port: PORT, custom: !!db.auth.dev });
      if (post && p === '/api/admin/wa/groups') return out(res, 200, await waGroups(!!(await body(req)).refresh));
      if (post && p === '/api/admin/password') {
        const b = await body(req), n = String(b.new || ''), f = fails.get('pw' + ip) || { n: 0, until: 0 };
        if (f.until > NOW()) return out(res, 429, { ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
        if (!checkAdmin(b.old || '')) { f.n++; if (f.n >= 5) { f.until = NOW() + 900000; f.n = 0; } fails.set('pw' + ip, f); return out(res, 401, { ok: false, error: 'Kata sandi lama salah' }); }
        if (n.length < 8 || n.length > 200) return out(res, 400, { ok: false, error: 'Kata sandi baru minimal 8 karakter' });
        setAdmin(n); for (const k of [...sess.keys()]) if (k !== m[1]) sess.delete(k); log('auth', 'Kata sandi admin diganti'); return out(res, 200, { ok: true });
      }
      if (post && p === '/api/admin/clear-data') {
        db.readings = []; db.hist = []; db.events = [];
        db.state = { level: 0, down: 0, lastMsg: 0, lastSeen: 0, offlineSent: false, errN: 0, hs: null, lastMsgLv: 0, lastMsgH: 0 };
        log('auth', 'Riwayat bacaan dan catatan kejadian dihapus'); save(); return out(res, 200, { ok: true });
      }
      if (post && p === '/api/admin/pair') { db.pairUntil = NOW() + PAIR_MS; log('auth', 'Mode pasangkan alat baru dibuka 10 menit'); return out(res, 200, { ok: true, until: db.pairUntil }); }
      if (post && p === '/api/admin/devicekey') { const k = crypto.randomBytes(24).toString('base64url'); db.auth.dev = sha(k).toString('hex'); save(); log('auth', 'Kunci alat baru dibuat'); return out(res, 200, { ok: true, key: k }); }
      if (post && p === '/api/admin/ai-test') { const t = await aiExplain(2, sampH()[2], 40, true); return out(res, 200, { ok: !!t, text: t, error: t ? '' : aiErr }); }
      if (post && p === '/api/admin/qa-test') { const q = String((await body(req)).q || '').slice(0, 300); if (!AIK()) return out(res, 200, { ok: false, error: 'Isi kunci AI dulu.' }); const a = await qaAnswer(q || 'Apa yang harus saya lakukan?', true); return out(res, 200, { ok: !!a, text: a, error: a ? '' : aiErr }); }
      if (post && p === '/api/admin/pump') {
        const b = await body(req), s = db.state;
        if (b.mode === 'TARGET') {   // isi sampai tinggi tertentu (cm nyata, mis. 90) atau sampai level (1 WASPADA, 2 SIAGA, 3 AWAS)
          const lvl = b.target_lvl === undefined ? 0 : Number(b.target_lvl), cm = b.target_cm === undefined ? 0 : Number(b.target_cm);
          if (lvl ? !(lvl === 1 || lvl === 2 || lvl === 3) : !(Number.isFinite(cm) && cm >= 0.5 && cm <= TARGET_MAX_CM)) return out(res, 400, { ok: false, error: `Target harus 0,5-${TARGET_MAX_CM} cm (tinggi air) atau level 1-3` });
          s.pumpTarget = { at: NOW(), lvl: lvl || 0, cm: lvl ? 0 : +cm.toFixed(1) }; s.pumpAt = 0; save();
          log('pump', `Perintah isi sampai ${lvl ? 'level ' + LBL[lvl] : s.pumpTarget.cm + ' cm'} (pompa berhenti sendiri; wadah dikosongkan manual setelah demo)`); pushCmd(); return out(res, 200, { ok: true, mode: 'TARGET', target: s.pumpTarget });
        }
        const on = b.mode === 'OFF' ? false : !!b.on; s.pumpTarget = null; s.pumpAt = on ? NOW() : 0; save();
        log('pump', on ? 'Perintah pompa ON (otomatis berhenti 120 detik)' : 'Perintah pompa OFF'); pushCmd(); return out(res, 200, { ok: true, on });
      }
      if (post && p === '/api/admin/config') { const e = setConfig(await body(req)); return out(res, e ? 400 : 200, e ? { ok: false, error: e } : { ok: true }); }
      if (post && p === '/api/admin/test-advance' && E.TEST_CLOCK === '1') { TIME_OFFSET += Math.max(0, +(await body(req)).ms || 0); return out(res, 200, { ok: true, now: NOW() }); }   // hanya untuk uji otomatis
      if (post && p === '/api/admin/calibrate-base') {   // tangki/sungai KOSONG: jadikan bacaan jarak sekarang sebagai dasar (tinggi 0)
        const r = db.readings.filter(x => NOW() - x.t < 90000).slice(-12).map(x => x.d);
        if (NOW() - db.state.lastSeen > 30000 || r.length < 5) return out(res, 200, { ok: false, error: 'Belum ada bacaan segar dari alat (butuh minimal 5 bacaan dalam 90 detik terakhir). Pastikan alat online.' });
        const sorted = r.slice().sort((x, y) => x - y), med = sorted[sorted.length >> 1], spread = sorted[sorted.length - 1] - sorted[0];
        if (spread > Math.max(0.5, med * 0.04)) return out(res, 200, { ok: false, error: `Bacaan belum stabil (selisih ${spread.toFixed(1)} cm). Tunggu air tenang lalu coba lagi.` });
        const nb = +med.toFixed(1), old = db.config.base; if (!(nb >= NUM.base[0] && nb <= NUM.base[1])) return out(res, 200, { ok: false, error: `Hasil ${nb} cm di luar batas ${NUM.base[0]}-${NUM.base[1]} cm.` });
        db.config.base = nb; db.rev++; save(); log('kalibrasi', `Dasar diubah ${old} -> ${nb} cm dari bacaan sekarang`); return out(res, 200, { ok: true, base: nb, old, spread: +spread.toFixed(1) });
      }
      if (post && p === '/api/admin/tpl-test') {   // kirim contoh dari teks template yang sedang diketik (belum perlu disimpan)
        const b = await body(req), k = 'tpl_' + String(b.which || ''), t = String(b.text || '').trim();
        if (!PH[k]) return out(res, 400, { ok: false, error: 'Template tidak dikenal' }); const e = tplCheck(k, t); if (e) return out(res, 400, { ok: false, error: e });
        const l = Math.max(0, KEYS.indexOf(k)), v = k === 'tpl_daily' ? { lokasi: db.config.lokasi, level: 'SIAGA', emoji: EMO[2], tinggi: fmt(sampH()[2]), min24: fmt(sampH()[0]), max24: fmt(sampH()[3]), alat: 'online', waktu: wib() }
          : k === 'tpl_offline' ? { lokasi: db.config.lokasi, menit: db.config.offline, waktu: wib() } : levelVars(l, sampH()[l], [0, 20, 40, 120][l]);
        const text = '🧪 *CONTOH TEMPLATE (uji)*\n' + render(t, v); return out(res, 200, { ok: true, text, wa: await sendWA(text, undefined, { once: true }) });
      }
      if (req.method === 'GET' && p === '/api/admin/grafik.png') return out(res, 200, gambarGrafik(), 'image/png');
      if (p === '/api/admin/suara') {
        const lv = new URL(req.url, 'http://x').searchParams.get('level') === 'awas' ? 'awas' : 'siaga';
        if (!post) { const d = fs.readFileSync(wa.suara(lv)), h = Buffer.alloc(44);
          h.write('RIFF'); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
          return out(res, 200, Buffer.concat([h, d]), 'audio/wav'); }
        const d = Buffer.from(String((await body(req, 600000)).pcm || ''), 'base64');
        if (d.length < 16000 || d.length > 320000 || d.length % 2) return out(res, 200, { ok: false, error: 'Rekaman harus 0,5 sampai 10 detik' });
        fs.writeFileSync(path.join(E.DATA_DIR || __dirname, `suara_${lv}.pcm`), d); log('alarm', 'Suara ' + lv.toUpperCase() + ' diganti'); return out(res, 200, { ok: true });
      }
      if (post && p === '/api/admin/uji') {
        const j = (await body(req)).jenis;
        if (j === 'harian') return out(res, 200, { ok: true, ...await kirimHarian() });
        if (j === 'siaga' || j === 'awas') return out(res, 200, { ok: true, ...await bahaya(true, j === 'awas' ? 3 : 2) });
        return out(res, 400, { ok: false, error: 'Jenis uji tidak dikenal' });
      }
      if (post && p === '/api/admin/test') {
        const ch = (await body(req)).channel, t = `🧪 *UJI COBA* - ${db.config.lokasi}\nIni pesan uji sistem peringatan banjir. Abaikan.\n${wib()} WIB`;
        const r = {}; if (ch !== 'tg') r.wa = await sendWA(t, undefined, { once: true }); if (ch !== 'wa') r.tg = await sendTG(t); return out(res, 200, { ok: true, ...r });
      }
    }
    out(res, 404, { error: 'tidak ditemukan' });
  } catch (e) { if (!res.headersSent) out(res, 400, { ok: false, error: 'permintaan tidak valid' }); console.error('[http] ' + req.method + ' ' + String(req.url).slice(0, 60) + ': ' + e.message); }
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `\nPORT ${PORT} SUDAH DIPAKAI. Kemungkinan jendela JALANKAN.bat yang lain masih terbuka. Tutup jendela itu, lalu jalankan lagi.\n` : '\nServer gagal dimulai: ' + e.message + '\n');
  process.exit(e.code === 'EADDRINUSE' ? 2 : 1);
}).listen(PORT, () => {
  console.log(`KAWASPADA berjalan: http://localhost:${PORT}`); wa.start(); mq.start(); startDiscovery();
  // Demo cepat: tiap server dinyalakan, pemasangan alat terbuka 60 menit. Alat baru/berganti kunci terpasang sendiri, tanpa klik apa pun.
  db.pairUntil = NOW() + 60 * 60 * 1000; save(); log('auth', 'Pemasangan alat otomatis terbuka 60 menit (server baru dinyalakan)');
  try { const ips = lanIPs(); if (ips.length) console.log('Alamat server di jaringan ini: ' + ips.map(ip => `http://${ip}:${PORT}`).join('  |  ') + '  (alat mencarinya sendiri)'); } catch (e) {}
  if (FIRST.length) console.log('\n=== KREDENSIAL (hanya tampil sekali, catat sekarang; ganti di tab Keamanan) ===\n' + FIRST.join('\n') + '\n=====================================================================\n');
});