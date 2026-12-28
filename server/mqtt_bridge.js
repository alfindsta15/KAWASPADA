'use strict';
// KAWASPADA - jembatan MQTT (OPSIONAL). Aktif hanya bila alamat broker diisi (dashboard > Koneksi, atau variabel MQTT_URL).
// Dipakai bila alat dan server TIDAK satu jaringan: alat cukup menjangkau broker (mis. EMQX/HiveMQ Cloud), server juga.
//
// Topik (awalan bawaan "siaga", sama dengan MQTT_PREFIX di firmware/konfigurasi.h):
//   <awalan>/<id-alat>/telemetry   alat -> server (JSON, memuat "key" = kunci alat)
//   <awalan>/<id-alat>/cmd         server -> alat (balasan: perintah pompa + kalibrasi)
//   <awalan>/<id-alat>/status      "online" / "offline" (pesan wasiat alat)
let mqttLib = null;

function create(o) {
  const log = o.log; let cli = null, url = '', info = { on: false, connected: false, url: '', err: '', last: 0, msgs: 0 }, prefix = 'siaga';
  const okId = s => /^[A-Za-z0-9_-]{1,40}$/.test(s);

  function mask(u) { try { const x = new URL(u); return x.protocol + '//' + x.host; } catch (e) { return ''; } }

  function stop() {
    if (cli) { try { cli.removeAllListeners(); cli.on('error', () => {}); cli.end(true); } catch (e) {} cli = null; }
    info.connected = false;
  }

  function start() {
    stop();
    const c = o.getCfg() || {}; url = String(c.url || '').trim(); prefix = String(c.prefix || 'siaga').replace(/[^A-Za-z0-9_-]/g, '') || 'siaga';
    info = { on: !!url, connected: false, url: mask(url), err: '', last: 0, msgs: 0 };
    if (!url) return;
    if (!/^(mqtt|mqtts|ws|wss):\/\//i.test(url)) { info.err = 'Alamat broker harus diawali mqtt:// atau mqtts://'; log('error', 'MQTT: ' + info.err); return; }
    try { mqttLib = mqttLib || require('mqtt'); }
    catch (e) { info.err = 'Paket mqtt belum terpasang. Jalankan: npm install'; log('error', 'MQTT: ' + info.err); return; }
    try {
      cli = mqttLib.connect(url, { username: c.user || undefined, password: c.pass || undefined, clientId: 'siaga-server-' + Math.random().toString(16).slice(2, 10),
        reconnectPeriod: 5000, connectTimeout: 15000, keepalive: 30, clean: true });
    } catch (e) { info.err = e.message; log('error', 'MQTT gagal: ' + e.message); return; }
    cli.on('connect', () => {
      info.connected = true; info.err = ''; log('mqtt', 'MQTT tersambung ke ' + info.url);
      cli.subscribe([`${prefix}/+/telemetry`, `${prefix}/+/status`, `${prefix}/+/wifi`], { qos: 0 }, e => { if (e) log('error', 'MQTT subscribe gagal: ' + e.message); });
    });
    cli.on('close', () => { if (info.connected) log('mqtt', 'MQTT terputus, mencoba lagi'); info.connected = false; });
    cli.on('error', e => { const m = String((e && e.message) || e); info.err = /Not authorized|Bad username/i.test(m) ? 'Pengguna/sandi broker ditolak' : /ENOTFOUND|EAI_AGAIN/.test(m) ? 'Alamat broker tidak ditemukan (DNS/internet)' : m.slice(0, 120); });
    cli.on('message', async (topic, buf) => {
      const p = topic.split('/');
      if (p.length !== 3 || p[0] !== prefix || !okId(p[1])) return;
      const id = p[1], kind = p[2];
      if (kind === 'status') { log('mqtt', `Alat ${id}: ${String(buf).slice(0, 20)}`); return; }
      let b; try { b = JSON.parse(buf.toString('utf8')); } catch (e) { return; }
      if (!b || typeof b !== 'object') return;
      const key = String(b.key || ''); delete b.key;
      if (!o.checkDev(key)) { log('auth', `MQTT: kunci alat salah dari ${id}, diabaikan`); return; }
      info.last = Date.now(); info.msgs++; b.id = b.id || id; b.via = 'mqtt';
      if (kind === 'wifi') { if (o.handleWifi) o.handleWifi(b); return; }
      if (kind !== 'telemetry') return;
      try { const r = await o.handle(b); if (r && cli) cli.publish(`${prefix}/${id}/cmd`, JSON.stringify(r), { qos: 0 }); }
      catch (e) { log('error', 'MQTT: pemrosesan data alat gagal: ' + e.message); }
    });
  }

  return {
    start,
    reconfigure: start,
    info: () => ({ ...info }),
    push(id, obj) {   // kirim perintah ke alat seketika (tanpa menunggu kiriman berikutnya)
      if (!cli || !info.connected || !id || !okId(String(id))) return false;
      try { cli.publish(`${prefix}/${id}/cmd`, JSON.stringify(obj), { qos: 0 }); return true; } catch (e) { return false; }
    }
  };
}
module.exports = { create };
