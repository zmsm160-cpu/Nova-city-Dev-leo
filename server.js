// باك اند Nova City — يحتاج Node 18 أو أحدث، بدون مكتبات
const http = require('http');
const crypto = require('crypto');
const { CLIENT_ID, CLIENT_SECRET, BOT_TOKEN, GUILD_ID, APP_SECRET, BASE_URL, PORT = 3000, ROLE_ID = '1577624705517752420' } = process.env;
for (const k of ['CLIENT_ID', 'CLIENT_SECRET', 'BOT_TOKEN', 'GUILD_ID', 'APP_SECRET', 'BASE_URL'])
  if (!process.env[k]) { console.error('ناقص المتغير: ' + k); process.exit(1); }

const sign = d => crypto.createHmac('sha256', APP_SECRET).update(d).digest('base64url');
const makeToken = (id, name, avatar) => {
  const data = Buffer.from(JSON.stringify({ id, name, avatar, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return data + '.' + sign(data);
};
const readToken = t => {
  const [data, sig = ''] = t.split('.');
  const a = Buffer.from(sig), b = Buffer.from(sign(data));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const u = JSON.parse(Buffer.from(data, 'base64url'));
  return u.exp > Date.now() ? u : null;
};
const avatarUrl = u => u.avatar
  ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128`
  : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`;
const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};
const discord = async (path, options) => {
  const r = await fetch('https://discord.com/api/v10' + path, options);
  if (!r.ok) throw Object.assign(new Error('Discord ' + r.status), { status: r.status });
  return r.json();
};

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, BASE_URL);
    if (url.pathname.endsWith('/auth/callback')) {
      const code = url.searchParams.get('code');
      if (!code) return send(res, 400, { error: 'no code' });
      const t = await discord('/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({
          client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code,
          grant_type: 'authorization_code', redirect_uri: BASE_URL + '/auth/callback',
        }),
      });
      const me = await discord('/users/@me', { headers: { Authorization: 'Bearer ' + t.access_token } });
      const avatar = avatarUrl(me);
      // كروم أحياناً يمنع التحويل التلقائي للتطبيق، لهذا نعرض صفحة فيها زر
      const link = 'novacity://discord-auth?token=' + makeToken(me.id, me.username, avatar);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(`<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="background:#111;color:#fff;font-family:sans-serif;text-align:center;padding-top:20vh">
<h2>تم ربط الحساب ✅</h2><a href="${link}" style="display:inline-block;padding:16px 32px;background:#5865F2;color:#fff;border-radius:12px;text-decoration:none">الرجوع إلى Nova City</a>
<script>location.href=${JSON.stringify(link)}</script></body></html>`);
    }
    if (url.pathname.endsWith('/me')) {
      const user = readToken((req.headers.authorization || '').replace('Bearer ', ''));
      if (!user) return send(res, 401, { error: 'unauthorized' });
      // مفعّل = عنده رتبة مواطن في سيرفر الديسكورد
      let activated = false;
      let avatar = user.avatar || '';
      try {
        const member = await discord(`/guilds/${GUILD_ID}/members/${user.id}`, { headers: { Authorization: 'Bot ' + BOT_TOKEN } });
        activated = member.roles.includes(ROLE_ID);
        // صورة طازة من ديسكورد، حتى للي سجل دخوله من قبل
        if (member.user) avatar = avatarUrl(member.user);
      } catch (e) {
        if (e.status !== 404) throw e;
      }
      return send(res, 200, { username: user.name, avatar, activated });
    }
    if (url.pathname.endsWith('/version')) {
      // التحديث: تغيّر VERSION_CODE و VERSION_NAME و APK_URL من Render ← Environment، والتطبيق يعرف لحاله
      return send(res, 200, {
        versionCode: Number(process.env.VERSION_CODE || 0),
        versionName: process.env.VERSION_NAME || '',
        apkUrl: process.env.APK_URL || '',
        resourcesVersion: Number(process.env.RESOURCES_VERSION || 1),
        resourcesUrl: process.env.RESOURCES_URL || '',
      });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    send(res, 500, { error: 'server error' });
  }
}).listen(PORT, () => console.log('يعمل على المنفذ ' + PORT));
