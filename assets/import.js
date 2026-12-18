/* Local import screen. Nothing is sent to a service. */
(() => {
  const LIMIT = 15000000;
  const choices = { dwg: null, excel: null };
  const units = (bytes) =>
    bytes >= 1000000 ? (bytes / 1000000).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1000)) + ' KB';
  let working = false;
  const title = (key) => (key === 'dwg' ? 'Dwg' : 'Excel');
  function supports(file, key) {
    const suffix = key === 'dwg' ? '.dwg' : '.xlsx';
    if (!file.name.toLowerCase().endsWith(suffix))
      return 'Choose a ' + suffix.toUpperCase().slice(1) + ' file.';
    if (file.size === 0) return 'This file is empty. Choose another copy.';
    if (file.size > LIMIT) return 'This file is larger than 15 MB.';
    return '';
  }
  function sync() {
    $('import').disabled = working || !choices.dwg;
    $('importButtonText').textContent = working ? 'Reconstructing…' : 'Reconstruct floor plan';
    $('trySample').disabled = working;
    $('myPlans').disabled = working;
    $('openJson').disabled = working;
    $('returnPlan').disabled = working;
    $('returnPlan').hidden = !model;
    $('event').disabled = working;
    $('setup').setAttribute('aria-busy', String(working));
    for (const key of ['dwg', 'excel']) {
      const f = choices[key],
        ready = $(key + 'Ready'),
        card = $(key + 'Card');
      card.dataset.state = f ? 'selected' : 'empty';
      ready.hidden = !f;
      card.querySelector('.file-pick').hidden = !!f;
      $(key + 'Name').textContent = f ? f.name : '';
      $(key + 'Size').textContent = f ? units(f.size) + ' · Ready' : '';
      $(key).disabled = working;
      $('browse' + title(key)).disabled = working;
      $('clear' + title(key)).disabled = working;
    }
  }
  function updateFile(key, file, focus) {
    if (working || !file) return;
    const message = supports(file, key);
    $(key + 'Message').textContent = message;
    $(key).setAttribute('aria-invalid', String(!!message));
    if (message) {
      $(key).value = '';
      return;
    }
    choices[key] = file;
    $('error').textContent = '';
    sync();
    if (focus) $('clear' + title(key)).focus();
  }
  for (const key of ['dwg', 'excel']) {
    const input = $(key),
      card = $(key + 'Card');
    $('browse' + title(key)).onclick = () => input.click();
    input.onchange = () =>
      updateFile(key, input.files[0], document.activeElement === $('browse' + title(key)));
    $('clear' + title(key)).onclick = () => {
      choices[key] = null;
      input.value = '';
      $(key + 'Message').textContent = '';
      input.removeAttribute('aria-invalid');
      $('error').textContent = '';
      sync();
      $('browse' + title(key)).focus();
    };
    card.ondragover = (e) => {
      if (working || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      card.dataset.drag = 'true';
    };
    card.ondragleave = (e) => {
      if (!card.contains(e.relatedTarget)) delete card.dataset.drag;
    };
    card.ondrop = (e) => {
      e.preventDefault();
      delete card.dataset.drag;
      if (working) return;
      if (e.dataTransfer.files.length > 1) {
        $(key + 'Message').textContent = 'Drop one file in this area.';
        return;
      }
      updateFile(key, e.dataTransfer.files[0], false);
    };
  }
  window.addEventListener('dragover', (e) => {
    if (!$('setup').hidden && e.dataTransfer.types.includes('Files')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (!$('setup').hidden && e.dataTransfer.types.includes('Files')) e.preventDefault();
  });
  function goToPlan() {
    $('setup').hidden = true;
    $('new').hidden = false;
    $('review').hidden = false;
    $('workspace').hidden = false;
    const heading = $('eventTitle');
    heading.tabIndex = -1;
    heading.focus();
    window.scrollTo(0, 0);
    requestDraw();
  }
  $('new').onclick = () => {
    $('workspace').hidden = true;
    $('review').hidden = true;
    $('setup').hidden = false;
    $('new').hidden = true;
    $('error').textContent = '';
    $('busy').textContent = '';
    sync();
    $('importTitle').tabIndex = -1;
    $('importTitle').focus();
    window.scrollTo(0, 0);
  };
  $('returnPlan').onclick = goToPlan;
  $('event').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('import').disabled) $('import').click();
  });
  async function readCad(file) {
    const ab = await file.arrayBuffer();
    if (new TextDecoder().decode(ab.slice(0, 6)) !== 'AC1032')
      throw Error('Use an AC1032 DWG exported from Momentus. This drawing uses a different format.');
    if (typeof Worker === 'undefined' || !/^https?:$/.test(location.protocol)) return reconstruct(ab);
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('worker.js?ver=1.0.1', document.baseURI)),
        finish = (ok, result) => {
          clearTimeout(timer);
          w.terminate();
          (ok ? resolve : reject)(result);
        };
      const timer = setTimeout(
        () => finish(false, Error('The drawing took too long to open. Try a smaller export.')),
        30000
      );
      w.onmessage = (e) => (e.data.error ? finish(false, Error(e.data.error)) : finish(true, e.data.model));
      w.onerror = (e) => finish(false, Error(e.message || 'The CAD reader could not open this drawing.'));
      w.postMessage(ab, [ab]);
    });
  }
  $('import').onclick = async () => {
    if (working || !choices.dwg || !window.studioMayReplace()) return;
    const f = choices.dwg,
      x = choices.excel,
      event = $('event').value.trim();
    working = true;
    sync();
    $('error').textContent = '';
    $('busy').textContent = 'Reading CAD layers and matching booth labels…';
    let failed = false;
    try {
      let data = await readCad(f);
      if (x) {
        $('busy').textContent = 'Checking workbook dimensions and exhibitor status…';
        data = await enrichXlsx(await x.arrayBuffer(), data);
      }
      data.event = (event || f.name.replace(/\.dwg$/i, '')).slice(0, 100);
      data.mode = '2d';
      activate(data);
      goToPlan();
    } catch (e) {
      failed = true;
      $('error').textContent = e.message || 'These files could not be opened.';
    } finally {
      working = false;
      $('busy').textContent = '';
      sync();
      if (failed) {
        $('error').tabIndex = -1;
        $('error').focus();
      }
    }
  };
  function samplePlan() {
    const ring = (x, y, w, h) => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    const rows = [
      ['A01', 'Fern & Form', 4000, 31000, 10000, 8500],
      ['A02', 'Oriel Lighting', 4000, 20700, 10000, 8500],
      ['A03', 'Meadow Ceramics', 4000, 10500, 10000, 8500],
      ['B01', 'Woven Works', 18300, 31000, 9500, 8500],
      ['B02', 'Kite Paper', 29800, 31000, 14900, 8500],
      ['B03', 'Stone & Seed', 18300, 13400, 11500, 11200],
      ['C01', 'Harbor Objects', 32000, 13400, 12700, 11200],
      ['C02', 'North Loom', 18300, 3100, 10300, 5900],
      ['C03', 'Archive Press', 30400, 3100, 6500, 5900],
      ['C04', 'Vale Design', 38600, 3100, 6100, 5900],
    ];
    const booths = rows.map(([code, name, x, y, w, h]) => ({
      code,
      name,
      points: ring(x, y, w, h),
      area: (w * h) / 1e6,
    }));
    const shell = ring(0, 0, 49000, 42600);
    shell.push(shell[0]);
    const paths = Array.from({ length: 15 }, (_, i) => [
      [3000 + i * 3000, 1200],
      [3000 + i * 3000, 41300],
    ]).concat(
      Array.from({ length: 13 }, (_, i) => [
        [1000, 3000 + i * 3000],
        [47800, 3000 + i * 3000],
      ])
    );
    return {
      event: 'Sample exhibition',
      isSample: true,
      booths,
      architecture: [shell],
      architectureColors: [],
      warnings: ['Fictional demo. No exhibitor data or DWG was uploaded.'],
      annotations: [],
      technical: [{ key: 'MODULOS3X3', label: '3 × 3 modules', paths, pathColors: [], labels: [] }],
    };
  }
  $('trySample').onclick = () => {
    if (working) return;
    if (!window.studioMayReplace()) return;
    activate({ ...samplePlan(), mode: '2d', angle: 0 });
    const first = model.booths.find((b) => b.code === 'C01');
    select(first, false);
    goToPlan();
  };
  window.studioResetFiles = () => {
    for (const k of ['dwg', 'excel']) {
      choices[k] = null;
      $(k).value = '';
      $(k + 'Message').textContent = '';
      $(k).removeAttribute('aria-invalid');
    }
    $('event').value = '';
    sync();
  };
  sync();
})();
