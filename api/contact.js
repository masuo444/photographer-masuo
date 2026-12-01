// 送信を受け付ける Origin（本番と Vercel のプレビュー）
const ALLOWED_ORIGINS = /^https:\/\/(photographer\.fomus\.jp|[a-z0-9-]+\.vercel\.app)$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const hits = new Map();
function withinLimit(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length <= RATE_MAX;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://photographer.fomus.jp');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // 他サイトからの送信（フォーム直POST・スクリプト）を断る。ブラウザの fetch は必ず Origin を付ける
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.test(origin)) return res.status(403).json({ error: 'Forbidden' });
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return res.status(415).json({ error: 'Unsupported content type' });
  }
  if (!process.env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not configured');
    return res.status(503).json({ error: 'Email is not configured' });
  }

  // 同じ接続元からの連続送信を制限する（インスタンス単位の簡易版。受信箱への大量送信を抑える）
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  if (!withinLimit(ip)) return res.status(429).json({ error: 'Too many requests' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  // 人には見えない入力欄（website）が埋まっていたら機械的な送信とみなし、送らずに成功を返す
  if (typeof body.website === 'string' && body.website.trim()) return res.status(200).json({ success: true });
  const { lang } = body;
  const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const rawName = clip(body.name, 100);
  const rawEmail = clip(body.email, 200);

  if (!rawName || !rawEmail) {
    return res.status(400).json({ error: 'Name and email are required' });
  }
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(rawEmail)) {
    return res.status(400).json({ error: 'Invalid email' });
  }

  // 本文に差し込む入力はすべてHTMLエスケープする
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const name = esc(rawName);
  const email = esc(rawEmail);
  const company = esc(clip(body.company, 150));
  const contactInfo = esc(clip(body.contactInfo, 200));
  const purpose = esc(clip(body.purpose, 100));
  const timing = esc(clip(body.timing, 100));
  const location = esc(clip(body.location, 200));
  const usage = esc(clip(body.usage, 300));
  const message = esc(clip(body.message, 5000)).replace(/\r?\n/g, '<br>');

  const isEN = lang === 'en';
  const isCorp = /法人|corporate/i.test(clip(body.purpose, 100));
  // 件名はプレーンテキスト（改行除去）
  const subjName = rawName.replace(/[\r\n]+/g, ' ');
  const subjCompany = clip(body.company, 150).replace(/[\r\n]+/g, ' ');

  const subject = isEN
    ? (isCorp ? `[Corporate Inquiry] ${subjCompany ? subjCompany + ' / ' : ''}${subjName}` : `[Session Inquiry] ${subjName}`)
    : (isCorp ? `【法人・撮影相談】${subjCompany ? subjCompany + ' ' : ''}${subjName}様より` : `【撮影相談】${subjName}様より`);

  const html = isEN ? `
<h2 style="color:#181816;font-family:sans-serif">${isCorp ? 'New Corporate Inquiry' : 'New Session Inquiry'}</h2>
<table style="font-family:sans-serif;font-size:14px;border-collapse:collapse;width:100%">
  <tr><td style="padding:8px;color:#666;width:140px">Name</td><td style="padding:8px"><strong>${name}</strong></td></tr>
  ${company ? `<tr><td style="padding:8px;color:#666">Company / Organization</td><td style="padding:8px">${company}</td></tr>` : ''}
  <tr><td style="padding:8px;color:#666">Email</td><td style="padding:8px"><a href="mailto:${email}">${email}</a></td></tr>
  ${purpose ? `<tr><td style="padding:8px;color:#666">Session type</td><td style="padding:8px">${purpose}</td></tr>` : ''}
  ${timing  ? `<tr><td style="padding:8px;color:#666">Timing</td><td style="padding:8px">${timing}</td></tr>` : ''}
  ${message ? `<tr><td style="padding:8px;color:#666;vertical-align:top">Message</td><td style="padding:8px">${message}</td></tr>` : ''}
</table>
` : `
<h2 style="color:#181816;font-family:sans-serif">${isCorp ? '法人・撮影相談フォーム' : '撮影相談フォーム'}</h2>
<table style="font-family:sans-serif;font-size:14px;border-collapse:collapse;width:100%">
  <tr><td style="padding:8px;color:#666;width:140px">お名前</td><td style="padding:8px"><strong>${name}</strong></td></tr>
  ${company ? `<tr><td style="padding:8px;color:#666">会社名・団体名</td><td style="padding:8px"><strong>${company}</strong></td></tr>` : ''}
  <tr><td style="padding:8px;color:#666">メール</td><td style="padding:8px"><a href="mailto:${email}">${email}</a></td></tr>
  ${contactInfo ? `<tr><td style="padding:8px;color:#666">電話/SNS</td><td style="padding:8px">${contactInfo}</td></tr>` : ''}
  ${purpose    ? `<tr><td style="padding:8px;color:#666">撮影目的</td><td style="padding:8px">${purpose}</td></tr>` : ''}
  ${timing     ? `<tr><td style="padding:8px;color:#666">希望時期</td><td style="padding:8px">${timing}</td></tr>` : ''}
  ${location   ? `<tr><td style="padding:8px;color:#666">希望エリア</td><td style="padding:8px">${location}</td></tr>` : ''}
  ${usage      ? `<tr><td style="padding:8px;color:#666">使用用途</td><td style="padding:8px">${usage}</td></tr>` : ''}
  ${message    ? `<tr><td style="padding:8px;color:#666;vertical-align:top">メッセージ</td><td style="padding:8px">${message}</td></tr>` : ''}
</table>
`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'MaSU Photography <contact@fomus.jp>',
        to: ['contact@fomus.jp'],
        reply_to: rawEmail,
        subject,
        html,
      }),
    });

    if (!r.ok) {
      const err = await r.json();
      console.error('Resend error:', err);
      return res.status(500).json({ error: 'Failed to send email' });
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Server error:', err);
    return res.status(500).json({ error: 'Server error' });
  }
};
