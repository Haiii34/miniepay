// Alamat Supabase untuk halaman admin (kunci anon memang publik; keamanan diatur oleh RLS di Supabase).
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ url: process.env.SUPABASE_URL || '', key: process.env.SUPABASE_ANON_KEY || '' });
};
