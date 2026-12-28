'use strict';
// KAWASPADA - WhatsApp lewat Baileys (satu-satunya jalur WhatsApp).
// Server tersambung langsung ke WhatsApp Web (perangkat tertaut) dengan scan QR. Tanpa layanan pihak ketiga.
//
// Antarmuka yang dipakai server.js:
//   start()            hidupkan sambungan (tampilkan QR bila belum pernah ditautkan)
//   stop(logout)       hentikan; logout=true juga menghapus sesi tertaut
//   send(target, teks, opsi) -> 'ok' | 'belum terhubung' | 'gagal'
//   groups(refresh)    -> [{ id, name }]
//   typing(jid)        tanda "sedang mengetik" (dipakai tanya jawab)
//   info()             -> { state, qr, me, err }
// state: mati | memulai | menunggu-scan | terhubung | terputus | keluar | galat
const fs = require('fs'), path = require('path');

function create(opt) {
  const log = opt.log || (() => {}), E = opt.env || process.env, SESI = path.join(opt.dir, 'wa-session');
  const onMessage = opt.onMessage || (() => {});
  const S = { state: 'mati', qr: '', me: '', err: '' };       // keadaan yang ditampilkan di dashboard
  let B = null;                                                 // modul Baileys (dimuat sekali, ESM)
  const telepon = require('./telepon').create(log);
  let sock = null, gen = 0, wanted = false, retryTimer = null, retryN = 0, qrN = 0, starting = false;
  let groupCache = { t: 0, list: [] }, lastSend = 0;
  const sent = new Map();                                       // pesan terkirim terakhir (Baileys butuh untuk kirim ulang)
  const queue = []; let draining = false;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const quiet = () => ({ level: 'silent', child() { return quiet(); }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} });
  const hasCreds = () => { try { return fs.existsSync(path.join(SESI, 'creds.json')); } catch (e) { return false; } };
  const set = (state, err) => { S.state = state; S.err = err || ''; if (state !== 'menunggu-scan') S.qr = ''; };
  const userPart = j => String(j || '').split('@')[0].split(':')[0];

  async function load() {
    if (B) return B;
    try { B = await import('baileys'); return B; }
    catch (e) { throw new Error('Paket Baileys belum terpasang (' + String(e.message).slice(0, 80) + '). Tutup server lalu jalankan JALANKAN.bat lagi, atau ketik: npm install'); }
  }
  function toJid(t) {   // "1203...@g.us" dipakai apa adanya; nomor biasa (0812..., +62812..., 62812...) diubah ke JID
    t = String(t || '').trim(); if (!t) return '';
    if (t.includes('@')) return t;
    let d = t.replace(/\D/g, ''); if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    return d + '@s.whatsapp.net';
  }
  function bacaTeks(m) {
    const x = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m;
    return x.conversation || x.extendedTextMessage?.text || x.imageMessage?.caption || x.videoMessage?.caption || '';
  }

  async function connect() {
    if (starting) return; starting = true;
    const my = ++gen;
    try {
      const b = await load();
      fs.mkdirSync(SESI, { recursive: true });
      const { state, saveCreds } = await b.useMultiFileAuthState(SESI);
      let version; try { version = (await b.fetchLatestBaileysVersion()).version; } catch (e) { /* tanpa internet: pakai versi bawaan paket */ }
      if (my !== gen || !wanted) return;
      set('memulai'); qrN = 0;
      const makeSock = b.default || b.makeWASocket;
      const s = makeSock({
        ...(version ? { version } : {}),
        auth: { creds: state.creds, keys: b.makeCacheableSignalKeyStore(state.keys, quiet()) },
        logger: quiet(), browser: b.Browsers.macOS('Desktop'),
        printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false,
        getMessage: async k => (sent.get(k.id) || undefined)
      });
      sock = s;
      await telepon.pasang(s);
      s.ev.on('creds.update', saveCreds);
      s.ev.on('connection.update', u => { if (my === gen) onConn(u, my); });
      s.ev.on('messages.upsert', ev => { if (my === gen) onMsgs(ev); });
    } catch (e) { set('galat', e.message); log('error', 'WhatsApp (Baileys) gagal dimulai: ' + e.message); schedule(15000, 'galat'); }
    finally { starting = false; }
  }

  async function onConn(u, my) {
    const b = B;
    if (u.qr) {
      qrN++; if (!hasCreds() && qrN > 6) { fullStop(); set('mati', 'Kode QR kedaluwarsa karena tidak dipindai. Klik Hubungkan untuk menampilkan kode baru.'); return; }
      try { S.qr = await require('qrcode').toDataURL(u.qr, { margin: 1, width: 300 }); set('menunggu-scan'); log('wa', 'Kode QR WhatsApp siap dipindai (buka dashboard > Notifikasi)'); }
      catch (e) { set('galat', 'Gagal membuat kode QR: ' + e.message); }
      return;
    }
    if (u.connection === 'open') {
      retryN = 0; qrN = 0; const id = sock && sock.user && sock.user.id; S.me = userPart(id); set('terhubung');
      log('wa', 'WhatsApp (Baileys) terhubung sebagai +' + S.me); return;
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output && u.lastDisconnect.error.output.statusCode;
      const DR = b.DisconnectReason; sock = null;
      if (!wanted) return;
      if (code === DR.loggedOut) { try { fs.rmSync(SESI, { recursive: true, force: true }); } catch (e) {} S.me = ''; set('keluar', 'Perangkat dikeluarkan dari WhatsApp di ponsel. Klik Hubungkan lalu scan QR lagi.'); log('wa', 'Sesi WhatsApp keluar (logout dari ponsel)'); wanted = false; return; }
      if (code === DR.connectionReplaced) { set('galat', 'Sesi dipakai di tempat lain (server kedua?). Pastikan hanya satu server memakai nomor ini, lalu klik Hubungkan.'); log('error', 'WhatsApp: sesi digantikan sambungan lain'); wanted = false; return; }
      if (code === DR.restartRequired) { set('memulai'); schedule(500, 'restart'); return; }   // normal sesudah scan QR berhasil
      if (code === DR.badSession) { try { fs.rmSync(SESI, { recursive: true, force: true }); } catch (e) {} set('keluar', 'Sesi rusak dan dihapus. Klik Hubungkan lalu scan QR lagi.'); wanted = false; return; }
      set('terputus', 'Kode ' + (code || '?') + (code === 428 || code === 408 ? ' (internet putus atau lambat)' : '')); schedule(Math.min(60000, 2000 * 2 ** Math.min(retryN++, 5)), 'putus');
    }
  }

  function schedule(ms, why) {
    clearTimeout(retryTimer); if (!wanted) return;
    retryTimer = setTimeout(() => { if (wanted) { try { sock && sock.end && sock.end(undefined); } catch (e) {} sock = null; connect(); } }, ms);
    if (why === 'putus') log('wa', `WhatsApp terputus, menyambung ulang dalam ${Math.round(ms / 1000)} detik`);
  }
  function fullStop() { wanted = false; gen++; clearTimeout(retryTimer); try { sock && sock.ev && sock.ev.removeAllListeners && sock.ev.removeAllListeners(); sock && sock.end && sock.end(undefined); } catch (e) {} sock = null; }

  function onMsgs(ev) {
    if (!ev || ev.type !== 'notify') return;
    for (const m of ev.messages || []) {
      try {
        if (!m.message || !m.key || m.key.fromMe) continue;
        const chat = String(m.key.remoteJid || ''); if (!chat || chat === 'status@broadcast' || chat.endsWith('@newsletter')) continue;
        const raw = m.message.ephemeralMessage?.message || m.message.viewOnceMessage?.message || m.message;
        const text = bacaTeks(m.message); if (!text) continue;
        const ctx = raw.extendedTextMessage?.contextInfo || raw.imageMessage?.contextInfo || {};
        const me = sock && sock.user ? [userPart(sock.user.id), userPart(sock.user.lid)].filter(Boolean) : [];
        const ment = (ctx.mentionedJid || []).some(j => me.includes(userPart(j))), repl = !!ctx.participant && me.includes(userPart(ctx.participant)) && !!ctx.quotedMessage;
        const isGroup = chat.endsWith('@g.us'), name = isGroup ? ((groupCache.list.find(g => g.id === chat) || {}).name || '') : (m.pushName || '');
        onMessage({ sender: chat, group: isGroup ? chat : '', message: text, participant: String(m.key.participant || chat), groupname: name, name: m.pushName || '', mentionsBot: ment, repliesToBot: repl, _raw: m });
      } catch (e) { log('error', 'Pesan masuk tidak terbaca: ' + e.message); }
    }
  }

  // ---- kirim: antrean berurutan dengan jeda acak 1-3 detik agar tidak dianggap pengirim massal ----
  async function drain() {
    if (draining) return; draining = true;
    while (queue.length) {
      const it = queue.shift();
      try {
        if (!sock || S.state !== 'terhubung') { it.done('belum terhubung'); continue; }
        const gap = Date.now() - lastSend, need = it.opts && it.opts.urgent ? 0 : 1000 + Math.random() * 2000; if (gap < need) await sleep(need - gap);
        const m = it.opts && it.opts.media, isi = m ? { ...m, ...(m.image ? { caption: it.text } : {}) } : { text: it.text };
        const r = await Promise.race([sock.sendMessage(it.jid, isi, it.opts && it.opts.quoted ? { quoted: it.opts.quoted } : undefined), sleep(25000).then(() => { throw new Error('batas waktu 25 detik'); })]);
        lastSend = Date.now(); if (r && r.key && r.key.id) { sent.set(r.key.id, r.message); if (sent.size > 200) sent.delete(sent.keys().next().value); }
        it.done('ok');
      } catch (e) { log('error', 'WhatsApp gagal kirim ke ' + String(it.jid).slice(0, 30) + ': ' + String(e.message).slice(0, 120)); it.done('gagal'); }
    }
    draining = false;
  }

  return {
    start() { if (wanted && sock) return; wanted = true; retryN = 0; clearTimeout(retryTimer); set('memulai'); connect(); },
    async stop(logout) {
      const s = sock;
      if (logout && s && S.state === 'terhubung') { try { await Promise.race([s.logout(), sleep(5000)]); } catch (e) {} }
      fullStop(); if (logout) { try { fs.rmSync(SESI, { recursive: true, force: true }); } catch (e) {} S.me = ''; }
      set('mati');
    },
    send(target, text, opts) {
      const jid = toJid(target); if (!jid) return Promise.resolve('gagal');
      if (S.state !== 'terhubung') return Promise.resolve('belum terhubung');
      return new Promise(done => { const it = { jid, text, opts, done }; if (opts && opts.urgent) queue.unshift(it); else queue.push(it); drain(); });
    },
    call(tujuan, level) {
      if (S.state !== 'terhubung') return Promise.resolve('WhatsApp belum terhubung');
      return telepon.panggil(String(tujuan || '').split(',').map(x => x.trim()).filter(x => x.endsWith('@g.us')), level, opt.dir);
    },
    suara: level => telepon.berkas(opt.dir, level),
    async groups(refresh) {
      if (!sock || S.state !== 'terhubung') throw new Error('WhatsApp belum terhubung');
      const age = Date.now() - groupCache.t;
      if (groupCache.t && (!refresh ? age < 300000 : age < 30000)) return groupCache.list;
      const all = await Promise.race([sock.groupFetchAllParticipating(), sleep(20000).then(() => { throw new Error('WhatsApp tidak membalas daftar grup (batas waktu 20 detik)'); })]);
      groupCache = { t: Date.now(), list: Object.values(all || {}).map(g => ({ id: g.id, name: g.subject || '' })).sort((a, b) => a.name.localeCompare(b.name)) };
      return groupCache.list;
    },
    typing(jid) { try { if (sock && S.state === 'terhubung') { sock.sendPresenceUpdate('composing', jid); setTimeout(() => { try { sock && sock.sendPresenceUpdate('paused', jid); } catch (e) {} }, 6000); } } catch (e) {} },
    info() { return { state: S.state, qr: S.state === 'menunggu-scan' ? S.qr : '', me: S.me, err: S.err, session: hasCreds() }; },
    _debug: { toJid }
  };
}
module.exports = { create };
