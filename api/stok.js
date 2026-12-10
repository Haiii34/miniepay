// Konter Miniepay - stok paket Akrab XL/Axis (Vercel).
// Stok Web = live dari KHFY. Stok Manual = diisi admin di Supabase. Keduanya digabung dalam satu daftar.
const KHFY = 'https://panel.khfy-store.com';

// Harga bawaan & kuota Area 1-4 per kode paket KHFY.
// harga null = paket tidak dijual (tidak tampil), kecuali harganya diisi di halaman admin.
const PRODUK = {
  XLA14: { nama: "Supermini", harga: 70000, a: ["13-15 GB", "15-17 GB", "20-22 GB", "30-32 GB"] },
  XLA20: { nama: "SuperMini V2", harga: null, a: ["19-21 GB", "21-23 GB", "26-28 GB", "36-38 GB"] },
  XLA26: { nama: "ExtraMini", harga: null, a: ["25-27 GB", "27-29 GB", "32-34 GB", "42-44 GB"] },
  XLA32: { nama: "Mini", harga: 80000, a: ["31-32 GB", "33-34 GB", "38-39 GB", "48-49 GB"] },
  XLA39: { nama: "Big New", harga: 85000, a: ["38-40 GB", "40-42 GB", "45-47 GB", "55-57 GB"] },
  XLA48: { nama: "Big V2", harga: null, a: ["48 GB", "50 GB", "55 GB", "65 GB"] },
  XLA55: { nama: "Mini Plus", harga: null, a: ["55 GB", "57 GB", "62 GB", "72 GB"] },
  XLA64: { nama: "Max", harga: 105000, a: ["63-65 GB", "65-67 GB", "70-72 GB", "80-82 GB"] },
  XLA65: { nama: "Jumbo", harga: 125000, a: ["65.5 GB", "70 GB", "83 GB", "123 GB"] },
  XLA77: { nama: "Ultra Max", harga: null, a: ["76-78 GB", "78-80 GB", "83-85 GB", "93-95 GB"] },
  XLA89: { nama: "Mega Big", harga: 120000, a: ["88-90 GB", "90-92 GB", "95-97 GB", "105-107 GB"] },
};

function sb(path) {
  const u = process.env.SUPABASE_URL, k = process.env.SUPABASE_ANON_KEY;
  if (!u || !k) return Promise.resolve(null);
  return fetch(u.replace(/\/$/, '') + '/rest/v1/' + path, { headers: k.startsWith('sb_') ? { apikey: k } : { apikey: k, Authorization: 'Bearer ' + k } })
    .then(r => r.ok ? r.json() : null).catch(() => null);
}

async function manual() {
  const a = await sb('produk_manual?select=id,nama,harga,ket,ready,urutan,area&order=urutan.asc,nama.asc');
  return Array.isArray(a) ? a.map(x => ({
    kode: 'M' + String(x.id).replace(/-/g, '').slice(0, 8),
    nama: String(x.nama || '').slice(0, 60),
    harga: x.harga == null ? null : Math.max(0, parseInt(x.harga, 10) || 0),
    ket: x.ket ? String(x.ket).slice(0, 200) : '',
    ready: x.ready === true,
    a: Array.isArray(x.area) ? x.area.slice(0, 4).map(v => String(v || '').slice(0, 40)) : [],
    srv: 'manual', slot: 0,
  })).filter(x => x.nama) : [];
}

async function hargaWeb() {
  const a = await sb('harga_web?select=kode,harga'), o = {};
  (Array.isArray(a) ? a : []).forEach(x => { if (x.harga != null) o[x.kode] = Math.max(0, parseInt(x.harga, 10) || 0); });
  return o;
}

async function supplier() {
  try {
    const r = await fetch(KHFY + '/api_v3/cek_stock_akrab');
    const j = await r.json();
    return j.ok && Array.isArray(j.data) ? j.data : null;
  } catch (e) { return null; }
}

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

module.exports = async (req, res) => {
  try {
    const [sup, man, hw] = await Promise.all([supplier(), manual(), hargaWeb()]);
    if (!sup && !man.length) throw new Error('gagal');

    const semuaWeb = (sup || []).map(x => {
      const p = PRODUK[x.type];
      return {
        kode: x.type,
        nama: p ? p.nama : String(x.nama).trim(),
        bawaan: p ? p.harga : null,
        harga: hw[x.type] != null ? hw[x.type] : (p ? p.harga : null),
        a: p ? p.a : [],
        srv: 'xla',
        slot: x.sisa_slot || 0,
      };
    });

    // Untuk halaman admin: semua kode KHFY beserta harga bawaan
    if (req.query && req.query.admin) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ web: semuaWeb.map(({ kode, nama, bawaan }) => ({ kode, nama, bawaan })) });
    }

    let web = semuaWeb.filter(x => x.harga > 0).map(({ bawaan, ...x }) => x);
    let mn = man.slice();

    // Paket yang sama di Stok Web dan Stok Manual: Stok Web didahulukan kalau ready
    mn = mn.filter(m => {
      const w = web.find(x => norm(x.nama) === norm(m.nama));
      if (!w) return true;
      if (w.slot > 0 || !m.ready) return false;           // web ready, atau dua-duanya habis -> pakai web
      if (!m.a.some(Boolean)) m.a = w.a;                   // manual ready, web habis -> pakai manual
      web = web.filter(x => x !== w);
      return true;
    });

    const ok = d => d.srv === 'manual' ? d.ready : d.slot > 0;
    const data = web.map((d, i) => ({ d, i: i })).concat(mn.map((d, i) => ({ d, i: 1000 + i })))
      .sort((p, q) => (ok(q.d) - ok(p.d)) || ((p.d.srv === 'manual') - (q.d.srv === 'manual')) ||
        (p.d.srv === 'manual' ? p.i - q.i : (p.d.harga - q.d.harga)))
      .map(o => o.d);

    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate');
    res.status(200).json({ updated: new Date().toISOString(), data });
  } catch (e) {
    res.status(502).json({ error: 'Gagal mengambil stok' });
  }
};
