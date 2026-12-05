(() => {
  'use strict';
  const base = 'https://eakartbmmbsfdmrjmkee.supabase.co';
  const key = 'sb_publishable_jTblunFrN5Q4-7Ud1h2ljQ_dlTANALl';
  const sessionKey = 'charl-auth';
  const bucket = 'charl-private-media';
  const formats = {
    image: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' },
    voice: { mp3: 'audio/mpeg', wav: 'audio/wav' },
    music: { mp3: 'audio/mpeg', wav: 'audio/wav' },
    effect: { mp3: 'audio/mpeg', wav: 'audio/wav' },
    subtitle: { srt: 'text/plain', ass: 'text/plain' },
    video: { mp4: 'video/mp4' },
    manuscript: { txt: 'text/plain', json: 'application/json' }
  };
  const $ = id => document.getElementById('library-' + id);
  let session;
  let projects = [];
  let active = false;
  let refreshing;
  const status = message => { $('status').textContent = message; };

  async function request(path, { method = 'GET', data, file, contentType, auth = true, raw = false } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        apikey: key,
        ...(auth && session ? { Authorization: 'Bearer ' + session.access_token } : {}),
        ...(data || file ? { 'Content-Type': contentType || 'application/json' } : {}),
        ...(method === 'POST' && path.startsWith('/rest/') ? { Prefer: 'return=representation' } : {})
      },
      body: file || (data ? JSON.stringify(data) : undefined)
    });
    if (response.ok && raw) return response.blob();
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.message || result?.msg || result?.error_description || '서버 연결에 실패했습니다.');
    return result;
  }

  function setSession(value) {
    session = value;
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
    $('login').hidden = Boolean(value);
    $('account').hidden = !value;
    if (!value) {
      $('assets').replaceChildren();
      window.CharlAssembly.show(null, []);
    }
  }

  async function refresh() {
    if (session?.expires_at > Date.now() / 1000 + 60) return;
    if (!refreshing) {
      refreshing = request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', auth: false, data: { refresh_token: session?.refresh_token }
      }).then(setSession).catch(() => {
        setSession(null);
        throw new Error('로그인 시간이 만료됐습니다. 다시 로그인해 주세요.');
      }).finally(() => { refreshing = null; });
    }
    await refreshing;
  }

  async function run(task, authenticated = true) {
    if (active) return;
    active = true;
    document.querySelectorAll('#cloud-library button, #cloud-library select, #cloud-library input').forEach(el => { el.disabled = true; });
    try {
      if (authenticated) await refresh();
      await task();
    } catch (error) {
      status(error.message);
    } finally {
      active = false;
      document.querySelectorAll('#cloud-library button, #cloud-library select, #cloud-library input').forEach(el => { el.disabled = false; });
      window.CharlAssembly.sync();
    }
  }

  async function listProjects(preferred) {
    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const page = await request('/rest/v1/charl_video_projects?select=id,book_title,chapter_title&order=created_at.desc,id.asc&limit=100&offset=' + offset);
      rows.push(...page);
      if (page.length < 100) break;
    }
    projects = rows;
    $('project').replaceChildren(new Option('프로젝트를 선택하세요', ''),
      ...rows.map(row => new Option(row.book_title + ' · ' + row.chapter_title, row.id)));
    $('project').value = preferred && rows.some(row => row.id === preferred) ? preferred : '';
    await showProject();
  }

  const selected = () => projects.find(row => row.id === $('project').value);
  const prefix = project => session.user.id + '/' + project.id;

  async function listKind(project, kind) {
    const result = [];
    for (let offset = 0; ; offset += 100) {
      const page = await request('/storage/v1/object/list/' + bucket, {
        method: 'POST',
        data: { prefix: prefix(project) + '/' + kind, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }
      });
      result.push(...page.filter(file => file.id).map(file => ({ ...file, kind })));
      if (page.length < 100) return result;
    }
  }

  function originalName(name) {
    try { return decodeURIComponent(atob(name.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))); }
    catch { return name; }
  }

  function objectPath(project, kind, name) {
    return bucket + '/' + prefix(project) + '/' + kind + '/' + encodeURIComponent(name);
  }

  async function download(project, file, assembly = false) {
    const blob = await request('/storage/v1/object/authenticated/' + objectPath(project, file.kind, file.name), { raw: true });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = assembly ? file.name : originalName(file.name);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function showProject() {
    const project = selected();
    $('assets').replaceChildren();
    $('upload').hidden = !project;
    $('open-plan').hidden = true;
    if (!project) { window.CharlAssembly.show(null, []); return; }
    const [details, ...groups] = await Promise.all([
      request('/rest/v1/charl_video_projects?id=eq.' + project.id + '&select=plan_json'),
      ...Object.keys(formats).map(kind => listKind(project, kind))
    ]);
    $('open-plan').hidden = !details[0]?.plan_json;
    const files = groups.flat();
    window.CharlAssembly.show(project, files.map(file => ({
      id: file.name, kind: file.kind, name: originalName(file.name)
    })), async (kind, id) => {
      if (!files.some(file => file.kind === kind && file.name === id)) {
        throw new Error('현재 프로젝트에서 자료를 찾을 수 없습니다.');
      }
      await refresh();
      return request('/storage/v1/object/authenticated/' + objectPath(project, kind, id), { raw: true });
    });
    for (const file of files) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = originalName(file.name) + ' 다운로드';
      button.onclick = () => run(() => download(project, file));
      item.append(button);
      if (file.kind === 'image' || file.kind === 'voice') {
        const assemblyDownload = document.createElement('button');
        assemblyDownload.type = 'button';
        assemblyDownload.textContent = '조립용 저장';
        assemblyDownload.setAttribute('aria-label', originalName(file.name) + ' 조립용 저장');
        assemblyDownload.onclick = () => run(() => download(project, file, true));
        item.append(assemblyDownload);
      }
      $('assets').append(item);
    }
  }

  async function create(book, chapter, plan) {
    const [project] = await request('/rest/v1/charl_video_projects', {
      method: 'POST', data: { book_title: book, chapter_title: chapter, plan_json: plan }
    });
    await listProjects(project.id);
    status('제작 프로젝트를 비공개로 저장했습니다.');
  }

  async function upload(project, kind, file) {
    const ext = file.name.split('.').pop().toLowerCase();
    const mime = Object.hasOwn(formats[kind], ext) && formats[kind][ext];
    if (!mime || !file.size || file.size > 52428800) {
      throw new Error('자료 종류에 맞는 50MB 이하 파일을 선택해 주세요.');
    }
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if ((await listKind(project, kind)).some(item => item.name.startsWith(hash + '.'))) return false;
    const encoded = btoa(encodeURIComponent(file.name)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    if (encoded.length > 430) throw new Error('파일 이름을 짧게 바꾼 뒤 다시 올려 주세요.');
    await request('/storage/v1/object/' + objectPath(project, kind, hash + '.' + encoded + '.' + ext), {
      method: 'POST', file, contentType: mime
    });
    return true;
  }

  $('login').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return run(async () => {
      setSession(await request('/auth/v1/token?grant_type=password', {
        method: 'POST', auth: false, data: { email: form.get('email').trim(), password: form.get('password') }
      }));
      $('login').reset();
      await listProjects();
      status('내 제작 자료실에 로그인했습니다.');
    }, false);
  };

  $('logout').onclick = () => run(async () => {
    await request('/auth/v1/logout?scope=local', { method: 'POST' });
    setSession(null);
    projects = [];
    $('project').replaceChildren();
    status('로그아웃했습니다.');
  });

  $('create').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return run(() => create(form.get('book').trim(), form.get('chapter').trim(), null));
  };

  $('import').onclick = () => run(async () => {
    const plan = window.CharlStudioPlans.selected();
    if (!plan) throw new Error('아래 보관한 분할안에서 가져올 항목을 선택해 주세요.');
    await create(plan.bookTitle, plan.chapterTitle, plan);
  });

  $('project').onchange = () => { window.CharlAssembly.show(null, []); return run(showProject); };
  $('open-plan').onclick = () => run(async () => {
    const [row] = await request('/rest/v1/charl_video_projects?id=eq.' + selected().id + '&select=plan_json');
    if (row?.plan_json) window.CharlStudioPlans.open(row.plan_json);
  });

  $('upload').onsubmit = event => {
    event.preventDefault();
    const project = selected();
    const form = new FormData(event.currentTarget);
    return run(async () => {
      const messages = [];
      for (const file of form.getAll('files')) {
        status(file.name + ' 올리는 중…');
        try {
          const added = await upload(project, form.get('kind'), file);
          messages.push(file.name + (added ? ' 저장 완료' : ' 이미 저장됨'));
        } catch (error) {
          messages.push(file.name + ' 저장 실패 · ' + error.message);
        }
      }
      status(messages.join('\n'));
      await showProject();
    });
  };

  try { session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null'); }
  catch { sessionStorage.removeItem(sessionKey); }
  if (session) {
    setSession(session);
    run(listProjects);
  }
})();
