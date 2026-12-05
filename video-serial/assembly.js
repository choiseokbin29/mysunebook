(() => {
  'use strict';
  const $ = id => document.getElementById('assembly-' + id);
  const scenes = $('scenes');
  let projectId;
  let assets = [];
  let approved;
  let fetchAsset;
  let revision = 0;
  const previews = new Map();

  function clearPreviews() {
    revision += 1;
    for (const [container, urls] of previews) {
      container.replaceChildren();
      for (const url of urls) URL.revokeObjectURL(url);
    }
    previews.clear();
  }

  function sync() {
    $('export').disabled = !approved;
  }

  function invalidate() {
    approved = null;
    clearPreviews();
    sync();
    $('status').textContent = '대본과 자료를 확인한 뒤 승인하세요.';
  }

  function field(parent, label, control) {
    const wrapper = document.createElement('label');
    wrapper.append(label, control);
    parent.append(wrapper);
    return control;
  }

  function fileSelect(parent, kind, label) {
    const select = field(parent, label, document.createElement('select'));
    select.name = kind;
    select.append(new Option('선택하세요', ''));
    for (const asset of assets.filter(item => item.kind === kind)) {
      select.append(new Option(asset.name, asset.id));
    }
    return select;
  }

  function addScene() {
    const scene = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = '장면';
    scene.append(legend);
    const text = field(scene, '대본·자막', document.createElement('textarea'));
    text.maxLength = 500;
    text.name = 'text';
    const imageSelect = fileSelect(scene, 'image', '삽화');
    const voiceSelect = fileSelect(scene, 'voice', '낭독·대사 음성');
    const preview = document.createElement('div');
    const play = document.createElement('button');
    play.type = 'button';
    play.textContent = '장면 미리보기';
    play.onclick = async () => {
      if (!imageSelect.value || !voiceSelect.value || !fetchAsset) {
        $('status').textContent = '삽화와 음성을 먼저 선택하세요.';
        return;
      }
      clearPreviews();
      const current = revision;
      $('status').textContent = '장면 자료 불러오는 중…';
      try {
        const [imageBlob, audioBlob] = await Promise.all([
          fetchAsset('image', imageSelect.value), fetchAsset('voice', voiceSelect.value)
        ]);
        if (revision !== current) return;
        const urls = [URL.createObjectURL(imageBlob), URL.createObjectURL(audioBlob)];
        previews.set(preview, urls);
        const image = new Image();
        image.alt = '장면 삽화 미리보기';
        image.style.maxWidth = '100%';
        image.src = urls[0];
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = urls[1];
        const caption = document.createElement('p');
        caption.textContent = text.value;
        preview.append(image, audio, caption);
        $('status').textContent = '장면 삽화와 음성을 확인하세요.';
      } catch (error) {
        if (revision === current) $('status').textContent = error.message;
      }
    };
    scene.append(play, preview);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '장면 삭제';
    remove.onclick = () => { scene.remove(); invalidate(); };
    scene.append(remove);
    scenes.append(scene);
    invalidate();
  }

  function show(project, files, loadAsset) {
    fetchAsset = loadAsset;
    document.getElementById('assembly').hidden = !project;
    assets = files;
    if (projectId === project?.id) {
      for (const scene of scenes.children) {
        for (const select of scene.querySelectorAll('select')) {
          const previous = select.value;
          select.replaceChildren(new Option('선택하세요', ''),
            ...assets.filter(item => item.kind === select.name)
              .map(item => new Option(item.name, item.id)));
          select.value = previous;
          if (select.value !== previous) invalidate();
        }
      }
      return;
    }
    projectId = project?.id;
    scenes.replaceChildren();
    $('title').value = project?.chapter_title ?? '';
    if (project) addScene();
    else invalidate();
  }

  $('title').addEventListener('input', invalidate);
  scenes.addEventListener('input', invalidate);
  scenes.addEventListener('change', invalidate);
  $('add').onclick = addScene;

  $('approve').onclick = () => {
    const title = $('title').value.trim();
    const segments = Array.from(scenes.children, scene => ({
      text: scene.querySelector('[name=text]').value.trim(),
      image: scene.querySelector('[name=image]').value,
      audio: scene.querySelector('[name=voice]').value
    }));
    if (!title || segments.length < 1 || segments.length > 100 ||
        segments.some(scene => !scene.image || !scene.audio)) {
      $('status').textContent = '편 제목과 1~100개 장면을 입력하고 각 장면의 삽화와 음성을 선택하세요.';
      return;
    }
    approved = { format: 'charl-render-request', version: 1, title, segments };
    sync();
    $('status').textContent = '승인했습니다. 이 편의 조립 요청 파일을 저장할 수 있습니다.';
  };

  $('export').onclick = () => {
    if (!approved) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(approved, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'charl-render-request.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  window.CharlAssembly = Object.freeze({ show, sync });
})();
