'use strict';
// Telepon GRUP WhatsApp (baileys-voip). Begitu ada anggota mengangkat, kalimat peringatan diucapkan 2 kali lalu telepon ditutup.
const fs = require('fs'), path = require('path'), { Readable } = require('stream');
const RATE = 16000, ULANG = 2;

function ulang(pcm) {   // kalimat diucapkan ULANG kali, dengan jeda 0,8 detik di antaranya
  const jeda = Buffer.alloc(Math.round(RATE * 0.8) * 2), bagian = [];
  for (let i = 0; i < ULANG; i++) bagian.push(...(i ? [jeda, pcm] : [pcm]));
  return Buffer.concat(bagian);
}

function create(log, o = {}) {
  let V = o.lib || null, mgr = null, antre = Promise.resolve();
  const tunggu = ms => new Promise(r => setTimeout(r, ms * (o.skala || 1)));
  const berkas = (dir, lv) => { const sendiri = path.join(dir, `suara_${lv}.pcm`); return fs.existsSync(sendiri) ? sendiri : path.join(__dirname, `suara_${lv}.pcm`); };
  async function pasang(sock) {   // dipanggil tiap sambungan WhatsApp baru
    mgr = null;
    try { V = V || await import('baileys-voip'); mgr = V.createCallManager(sock); mgr.on('error', e => log('error', 'Telepon: ' + e.message)); }
    catch (e) { log('error', 'Fitur telepon tidak aktif: ' + e.message.slice(0, 150)); }
  }
  async function sekali(grup, suara) {
    let call;
    try {
      call = await mgr.placeGroupCall(grup);
      for (let i = 0; i < 90; i++) {   // tunggu maksimal 45 detik sampai ada anggota masuk (peserta pertama = bot)
        if (call.participants.length >= 2) {
          const p = V.createAudioPlayer(); call.subscribe(p);
          p.play(V.createAudioResource(Readable.from([suara], { objectMode: false }), { inputType: V.StreamType.Raw }));
          await tunggu(suara.length / (RATE * 2) * 1000 + 500); return 'diangkat, suara diputar';
        }
        if (call.status === V.CallStatus.Ended) break;
        await tunggu(500);
      }
      return 'tidak diangkat';
    } finally { try { await call?.hangup(); } catch (e) {} }
  }
  async function jalankan(grups, suara) {
    if (!mgr) return 'fitur telepon belum siap';
    const hasil = [];
    for (const g of grups) {
      let r = '';
      for (let n = 0; n < 2 && !r.startsWith('diangkat'); n++) {   // tidak diangkat / gagal: coba sekali lagi
        try { r = await sekali(g, suara); } catch (e) { r = 'gagal: ' + String(e.message).slice(0, 100); }
        log('alarm', `Telepon grup (percobaan ${n + 1}): ${r}`);
        if (!r.startsWith('diangkat')) await tunggu(3000);
      }
      hasil.push(r);
    }
    return hasil.join(', ');
  }
  function panggil(grups, level, dir) {   // antre: AWAS tidak hilang walau telepon SIAGA masih berjalan
    if (!grups.length) return Promise.resolve('grup WhatsApp belum dipilih di menu Notifikasi');
    const t = antre.then(() => jalankan(grups, ulang(fs.readFileSync(berkas(dir, level)))));
    antre = t.catch(() => {}); return t;
  }
  return { pasang, panggil, berkas };
}
module.exports = { create };