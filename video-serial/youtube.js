(() => {
  'use strict';
  const $ = id => document.getElementById('library-youtube-' + id);
  const panel = document.getElementById('library-youtube');
  const form = $('form');
  let request;
  let withSession;
  let project;
  let channel;
  let files = [];
  const status = message => { $('status').textContent = message; };

  function updateForm() {
    panel.hidden = !project;
    form.hidden = !project || !channel;
    $('history').hidden = form.hidden;
    $('channel').textContent = channel ? '연결된 채널 · ' + channel.title : '';
    const fields = form.elements;
    fields.video.replaceChildren(new Option('MP4를 선택하세요', ''),
      ...files.filter(file => file.kind === 'video').map(file => new Option(file.displayName, file.name)));
    fields.thumbnail.replaceChildren(new Option('유튜브 기본 썸네일', ''),
      ...files.filter(file => file.kind === 'image' && /\.(png|jpe?g)$/.test(file.name))
        .map(file => new Option(file.displayName, file.name)));
    fields.approved.checked = false;
  }

  function show(next, assets) {
    if (!next || project?.id !== next.id) {
      form.reset();
      $('results').replaceChildren();
      status('');
    }
    if (!next) channel = null;
    project = next;
    files = assets;
    updateForm();
  }

  function display(rows) {
    const labels = { private: '비공개', unlisted: '일부 공개', public: '공개' };
    const items = rows.map(row => {
      const li = document.createElement('li');
      const label = row.status === 'uploaded'
        ? '업로드 접수 · ' + (labels[row.actual_privacy] || '공개 범위 확인 중')
        : '유튜브 스튜디오에서 결과 확인 필요';
      li.append(row.title + ' · ' + label);
      if (row.thumbnail_status === 'failed') li.append(' · 썸네일 적용 실패');
      if (row.thumbnail_status === 'pending') li.append(' · 썸네일 적용 여부 확인 필요');
      if (/^[A-Za-z0-9_-]{11}$/.test(row.video_id || '')) {
        const link = document.createElement('a');
        link.href = 'https://www.youtube.com/watch?v=' + row.video_id;
        link.textContent = '유튜브에서 보기';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        li.append(' ', link);
      }
      return li;
    });
    $('results').replaceChildren(...items);
  }

  function perform(task) {
    return withSession(async () => {
      try { await task(); }
      catch (error) { status(error.message); }
    });
  }

  $('check').onclick = () => perform(async () => {
    channel = null;
    updateForm();
    status('공식 채널을 확인하는 중입니다.');
    channel = await request({ action: 'status' });
    updateForm();
    status('공식 채널을 확인했습니다.');
    display(await request({ action: 'history', project: project.id }));
  });

  $('history').onclick = () => perform(async () => {
    const rows = await request({ action: 'history', project: project.id });
    display(rows);
    status(rows.length ? '게시 기록을 불러왔습니다.' : '이 프로젝트의 게시 기록이 없습니다.');
  });

  form.addEventListener('input', event => {
    if (event.target !== form.elements.approved) form.elements.approved.checked = false;
  });

  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    const input = {
      action: 'upload', project: project.id, channel: channel?.id,
      video: data.get('video'), title: data.get('title').trim(),
      description: data.get('description'), thumbnail: data.get('thumbnail'),
      privacy: data.get('privacy'), kids: data.get('kids') === 'yes',
      synthetic: data.get('synthetic') === 'yes', approved: data.get('approved') === 'on'
    };
    form.elements.approved.checked = false;
    return perform(async () => {
      status('유튜브에 영상 파일을 전송하는 중입니다. 이 화면을 열어 두세요.');
      await request(input);
      display(await request({ action: 'history', project: input.project }));
      status('유튜브가 업로드를 접수했습니다. 게시 기록에서 실제 공개 범위를 확인할 수 있습니다.');
    });
  };

  window.CharlYouTube = Object.freeze({
    show,
    connect(run, call) {
      withSession = run;
      request = call;
    }
  });
})();
