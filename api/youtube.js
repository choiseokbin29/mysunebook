const SUPABASE = 'https://eakartbmmbsfdmrjmkee.supabase.co';
const STORAGE = '/storage/v1/object/authenticated/charl-private-media/';
const GOOGLE = 'https://www.googleapis.com';
const LIMIT = 50 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const PRIVACY = ['private', 'unlisted', 'public'];

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(url, options = {}) {
  return fetch(url, { redirect: 'error', signal: AbortSignal.timeout(35000), ...options });
}

function assetName(name, extensions) {
  const match = typeof name === 'string' && /^([a-f0-9]{64})\.([A-Za-z0-9_-]{1,430})\.([a-z0-9]+)$/.exec(name);
  return Boolean(match && extensions.includes(match[3]));
}

function profile() {
  return {
    owner: process.env.CHARL_YOUTUBE_OWNER_ID,
    channel: process.env.CHARL_YOUTUBE_CHANNEL_ID,
    client: process.env.CHARL_YOUTUBE_CLIENT_ID,
    secret: process.env.CHARL_YOUTUBE_CLIENT_SECRET,
    refresh: process.env.CHARL_YOUTUBE_REFRESH_TOKEN,
    key: process.env.CHARL_SUPABASE_PUBLISHABLE_KEY,
    admin: process.env.CHARL_YOUTUBE_SUPABASE_SECRET_KEY
  };
}

function headers(key, auth) {
  return { apikey: key, ...(auth ? { Authorization: auth } : {}) };
}

async function googleAccount(config) {
  const token = await request('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token', client_id: config.client,
      client_secret: config.secret, refresh_token: config.refresh
    })
  });
  if (!token.ok) throw new RequestError(503, '유튜브 채널의 OAuth 연결을 확인해 주세요.');
  const { access_token: accessToken } = await token.json();
  if (!accessToken) throw new RequestError(503, '유튜브 인증 토큰을 확인할 수 없습니다.');
  const authorization = { Authorization: 'Bearer ' + accessToken };
  const result = await request(GOOGLE + '/youtube/v3/channels?part=snippet&mine=true', { headers: authorization });
  if (!result.ok) throw new RequestError(503, '연결된 유튜브 채널을 확인할 수 없습니다.');
  const channel = (await result.json()).items?.find(item => item.id === config.channel);
  if (!channel) throw new RequestError(403, '연결된 유튜브 채널이 설정과 다릅니다.');
  return { authorization, channel };
}

async function download(owner, project, kind, name, config, authorization, maxBytes) {
  const response = await request(SUPABASE + STORAGE + [owner, project, kind, name].map(encodeURIComponent).join('/'), {
    headers: headers(config.key, authorization)
  });
  if (!response.ok) throw new RequestError(404, '자료실에서 해당 파일을 찾을 수 없습니다.');
  const bytes = Number(response.headers.get('content-length'));
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > maxBytes) {
    await response.body?.cancel();
    throw new RequestError(413, '파일 크기가 허용 범위를 벗어났습니다.');
  }
  const mime = response.headers.get('content-type')?.split(';')[0];
  const allowed = kind === 'video' ? ['video/mp4'] : ['image/jpeg', 'image/png'];
  if (!allowed.includes(mime)) {
    await response.body?.cancel();
    throw new RequestError(400, '올바른 MP4 또는 JPEG/PNG 썸네일을 선택해 주세요.');
  }
  const data = Buffer.from(await response.arrayBuffer());
  const signature = mime === 'video/mp4' ? data.subarray(4, 8).toString('ascii') === 'ftyp'
    : mime === 'image/jpeg' ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (data.length !== bytes || !signature) throw new RequestError(400, '파일 형식을 확인할 수 없습니다.');
  return { data, mime };
}

async function records(config, filter, options = {}) {
  const result = await request(SUPABASE + '/rest/v1/charl_youtube_uploads?' + filter, {
    ...options,
    headers: {
      ...headers(config.admin, config.admin.startsWith('eyJ') ? 'Bearer ' + config.admin : undefined),
      'Content-Type': 'application/json', Prefer: 'return=representation', ...options.headers
    }
  });
  if (!result.ok) throw new RequestError(result.status === 409 ? 409 : 503,
    result.status === 409 ? '이 파일의 업로드 기록이 이미 있습니다. 상태를 먼저 확인해 주세요.' : '유튜브 게시 기록을 처리할 수 없습니다.');
  return result.json();
}

async function uploadSession(account, media, input) {
  const init = await request(GOOGLE + '/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      ...account.authorization, 'Content-Type': 'application/json',
      'X-Upload-Content-Length': String(media.data.length), 'X-Upload-Content-Type': media.mime
    },
    body: JSON.stringify({
      snippet: { title: input.title, description: input.description, categoryId: '24' },
      status: { privacyStatus: input.privacy, selfDeclaredMadeForKids: input.kids, containsSyntheticMedia: input.synthetic }
    })
  });
  if (!init.ok || !init.headers.has('location')) throw new RequestError(502, '유튜브에서 업로드를 시작하지 못했습니다.');
  const url = new URL(init.headers.get('location'));
  if (url.origin !== GOOGLE || !url.pathname.startsWith('/upload/youtube/')) {
    throw new RequestError(502, '유튜브 업로드 주소를 확인할 수 없습니다.');
  }
  return url;
}

async function sendVideo(account, media, uploadUrl) {
  const result = await request(uploadUrl, {
    method: 'PUT',
    headers: { ...account.authorization, 'Content-Type': media.mime, 'Content-Length': String(media.data.length) },
    body: media.data
  });
  if (!result.ok) throw new RequestError(502, '유튜브 스튜디오에서 업로드 결과를 확인해 주세요.');
  const video = await result.json();
  if (!VIDEO_ID.test(video.id || '')) throw new RequestError(502, '유튜브 영상 ID를 확인할 수 없습니다.');
  return video;
}

async function thumbnail(account, videoId, image) {
  const result = await request(GOOGLE + '/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=' + videoId, {
    method: 'POST', headers: { ...account.authorization, 'Content-Type': image.mime },
    body: image.data
  });
  return result.ok ? 'applied' : 'failed';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new RequestError(405, 'POST 요청만 지원합니다.');
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !/^Bearer [A-Za-z0-9._-]+$/.test(auth)) {
      throw new RequestError(401, '로그인해 주세요.');
    }
    const config = profile();
    if (Object.values(config).some(value => !value) || !UUID.test(config.owner) || !CHANNEL_ID.test(config.channel)) {
      throw new RequestError(503, '유튜브 공식 채널이 아직 연결되지 않았습니다.');
    }
    const user = await request(SUPABASE + '/auth/v1/user', { headers: headers(config.key, auth) });
    if (!user.ok) throw new RequestError(401, '로그인 세션을 확인해 주세요.');
    if ((await user.json()).id !== config.owner) throw new RequestError(403, '유튜브 업로드 권한이 없는 계정입니다.');
    let input = req.body;
    if (typeof input === 'string') {
      try { input = JSON.parse(input); } catch { throw new RequestError(400, '잘못된 요청입니다.'); }
    }
    if (input?.action === 'status') {
      const { channel } = await googleAccount(config);
      return res.status(200).json({ id: channel.id, title: channel.snippet.title });
    }
    if (!UUID.test(input?.project || '')) throw new RequestError(400, '제작 프로젝트를 선택해 주세요.');
    const project = await request(SUPABASE + '/rest/v1/charl_video_projects?id=eq.' + input.project + '&select=id', {
      headers: headers(config.key, auth)
    });
    if (!project.ok || !(await project.json()).length) throw new RequestError(404, '프로젝트를 찾을 수 없습니다.');
    const filter = 'owner_id=eq.' + config.owner + '&project_id=eq.' + input.project;
    if (input.action === 'history') {
      const rows = await records(config, filter + '&order=created_at.desc&limit=50');
      return res.status(200).json(rows);
    }
    if (input.action !== 'upload' || input.approved !== true || input.channel !== config.channel ||
        !assetName(input.video, ['mp4']) || (input.thumbnail && !assetName(input.thumbnail, ['png', 'jpg', 'jpeg'])) ||
        typeof input.title !== 'string' || !input.title.trim() || input.title.length > 100 ||
        typeof input.description !== 'string' || Buffer.byteLength(input.description) > 5000 ||
        !PRIVACY.includes(input.privacy) || typeof input.kids !== 'boolean' || typeof input.synthetic !== 'boolean') {
      throw new RequestError(400, '영상, 제목, 공개 범위, 콘텐츠 설정과 최종 승인을 확인해 주세요.');
    }
    const account = await googleAccount(config);
    const [media, image] = await Promise.all([
      download(config.owner, input.project, 'video', input.video, config, auth, LIMIT),
      input.thumbnail ? download(config.owner, input.project, 'image', input.thumbnail, config, auth, 2 * 1024 * 1024) : null
    ]);
    const uploadUrl = await uploadSession(account, media, input);
    const [row] = await records(config, '', {
      method: 'POST', body: JSON.stringify({
        owner_id: config.owner, project_id: input.project, channel_id: config.channel,
        asset_name: input.video, title: input.title, requested_privacy: input.privacy,
        thumbnail_status: image ? 'pending' : null
      })
    });
    const recordFilter = filter + '&id=eq.' + row.id;
    const update = data => records(config, recordFilter, { method: 'PATCH', body: JSON.stringify(data) });
    let video;
    try {
      video = await sendVideo(account, media, uploadUrl);
    } catch (error) {
      await update({ status: 'review' }).catch(() => {});
      throw error;
    }
    const actual = video.status?.privacyStatus;
    const uploaded = { status: 'uploaded', video_id: video.id, actual_privacy: PRIVACY.includes(actual) ? actual : null };
    await update(uploaded);
    if (image) {
      uploaded.thumbnail_status = await thumbnail(account, video.id, image).catch(() => 'failed');
      await update({ thumbnail_status: uploaded.thumbnail_status });
    }
    return res.status(200).json({ ...row, ...uploaded });
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 502;
    return res.status(status).json({ error: error instanceof RequestError ? error.message : '유튜브 연결 또는 업로드 응답을 확인할 수 없습니다. 게시 기록을 확인해 주세요.' });
  }
};
