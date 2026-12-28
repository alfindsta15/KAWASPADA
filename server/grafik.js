'use strict';
// Grafik tinggi air (maks. 24 jam) sebagai PNG, tanpa paket tambahan (hanya zlib bawaan Node).
const zlib = require('zlib');
const F = { '0':'75557','1':'26227','2':'71747','3':'71717','4':'55711','5':'74717','6':'74757','7':'71111','8':'75757','9':'75717',
  A:'25755',B:'65656',C:'34443',D:'65556',E:'74647',F:'74644',G:'34553',H:'55755',I:'72227',J:'11152',K:'55655',L:'44447',M:'57755',N:'65555',O:'25552',P:'65644',Q:'25563',R:'65655',S:'34216',T:'72222',U:'55557',V:'55552',W:'55775',X:'55255',Y:'55222',Z:'71247',
  '(':'24442',')':'21112',' ':'00000','.':'00002',':':'02020','-':'00700','/':'11244' };
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; }

// points: [{t,min,max,avg}], c: {lokasi,waspada,siaga,awas}
function png(points, c, now) {
  const W = 900, H = 560, L = 80, R = 160, T = 120, B = 70, px = Buffer.alloc(W * H * 3, 255);
  const set = (x, y, col) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 3; px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; } };
  const rect = (x, y, w, h, col) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, col); };
  const text = (s, x, y, k, col) => { for (const ch of String(s).toUpperCase()) { const g = F[ch] || F[' ']; for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (+g[r] & (4 >> b)) rect(x + b * k, y + r * k, k, k, col); x += 4 * k; } };
  // sumbu waktu mengikuti data yang ada (minimal 1 menit), bukan selalu 24 jam
  const akhir = points.length ? points[points.length - 1].t : now, awal = points.length ? points[0].t : now;
  now = akhir; const span = Math.max(10000, akhir - awal), from = now - span, top = Math.max(c.awas * 1.2, ...points.map(p => p.max * 1.1));
  const X = t => Math.round(L + Math.max(0, Math.min(1, (t - from) / span)) * (W - L - R)), Y = v => Math.round(H - B - (v / top) * (H - T - B));
  const INK = [30, 41, 59], GRID = [226, 232, 240], BLUE = [37, 99, 235];
  const MUTED = [100, 116, 139], lama = span < 120000 ? Math.round(span / 1000) + ' DETIK' : Math.round(span / 60000) + ' MENIT';
  const last = points.length ? points[points.length - 1].avg : 0;
  const st = last >= c.awas ? ['AWAS', [220, 38, 38]] : last >= c.siaga ? ['SIAGA', [234, 88, 12]] : last >= c.waspada ? ['WASPADA', [202, 138, 4]] : ['NORMAL', [22, 163, 74]];
  text('TINGGI AIR ' + lama + ' TERAKHIR', L, 16, 4, INK); text(String(c.lokasi).slice(0, 50), L, 46, 3, MUTED);
  text('SEKARANG: ' + last + ' CM - ' + st[0], L, 76, 5, st[1]);
  const zona = [[0, c.waspada, [240, 253, 244]], [c.waspada, c.siaga, [254, 249, 195]], [c.siaga, c.awas, [255, 237, 213]], [c.awas, top, [254, 226, 226]]];
  for (const [lo, hi, col] of zona) if (hi > lo) rect(L, Y(hi), W - L - R, Y(lo) - Y(hi), col);
  for (let i = 0; i <= 5; i++) { const v = top * i / 5, y = Y(v), s = v.toFixed(top < 20 ? 1 : 0); rect(L, y, W - L - R, 1, GRID); text(s, L - 8 - s.length * 12, y - 7, 3, INK); }
  for (let i = 0; i <= 4; i++) { const t = from + i * span / 4, x = X(t), s = new Date(t + 25200000).toISOString().slice(11, span < 600000 ? 19 : 16); rect(x, H - B, 2, 8, INK); text(s, x - s.length * 6, H - B + 16, 3, INK); }
  text('WIB', W - R + 60, H - B + 16, 3, MUTED);
  for (const [v, col, n] of [[c.waspada, [202, 138, 4], 'WASPADA'], [c.siaga, [234, 88, 12], 'SIAGA'], [c.awas, [220, 38, 38], 'AWAS']]) {
    for (let x = L; x < W - R; x += 14) rect(x, Y(v), 8, 2, col);
    text(n + ' ' + v, W - R + 10, Y(v) - 7, 3, col);
  }
  const jeda = Math.max(5000, span / 30);
  points.forEach((p, i) => { const q = points[i - 1]; if (!q || p.t - q.t > jeda) return; const a = X(q.t), b = X(p.t);   // arsiran di bawah garis
    for (let x = a; x < b; x++) { const y = Y(q.avg + (p.avg - q.avg) * (x - a) / Math.max(1, b - a)); for (let j = y; j < H - B; j++) if ((x + j) % 3 === 0) set(x, j, BLUE); } });   // celah panjang tidak disambung (alat mati)
  points.forEach((p, i) => {
    const q = points[i - 1], x = X(p.t);
    if (q && p.t - q.t <= jeda) { const x0 = X(q.t), y0 = Y(q.avg), y1 = Y(p.avg), n = Math.max(1, Math.abs(x - x0), Math.abs(y1 - y0)); for (let s = 0; s <= n; s++) rect(x0 + (x - x0) * s / n - 2, y0 + (y1 - y0) * s / n - 2, 5, 5, BLUE); }
    else rect(x - 3, Y(p.avg) - 3, 7, 7, BLUE);
  });
  if (points.length) rect(X(points[points.length - 1].t) - 6, Y(last) - 6, 13, 13, st[1]);
  const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { png };
