module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST 요청만 지원합니다.' });
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !/^Bearer [A-Za-z0-9._-]+$/.test(auth)) {
    return res.status(401).json({ error: '로그인해 주세요.' });
  }
  const gatewayUrl = process.env.CHARL_VOICE_GATEWAY_URL;
  const secret = process.env.CHARL_VOICE_GATEWAY_SECRET;
  if (!gatewayUrl || !secret) {
    return res.status(503).json({ error: '내 목소리 서버가 아직 연결되지 않았습니다.' });
  }
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ error: '잘못된 음성 요청입니다.' });
  }
  if (!body || !['status', 'register', 'preview', 'narrate'].includes(body.action)) {
    return res.status(400).json({ error: '잘못된 음성 요청입니다.' });
  }
  const payload = JSON.stringify(body);
  if (Buffer.byteLength(payload) > 3_000_000) {
    return res.status(413).json({ error: '녹음 파일은 2MB 이하여야 합니다.' });
  }
  try {
    const url = new URL(gatewayUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { Authorization: auth, 'X-Charl-Gateway': secret, 'Content-Type': 'application/json' },
      body: payload,
      redirect: 'error',
      signal: AbortSignal.timeout(55000)
    });
    if (upstream.ok && upstream.headers.get('content-type')?.startsWith('audio/mpeg')) {
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.send(Buffer.from(await upstream.arrayBuffer()));
    }
    const result = await upstream.json();
    return res.status(upstream.status).json(result);
  } catch {
    return res.status(502).json({ error: '음성 서버에 연결할 수 없거나 응답 시간이 초과됐습니다.' });
  }
};
