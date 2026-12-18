/* WordPress administration and reviewed publication. No file buffers are sent to WordPress. */
'use strict';
const apiBase = document.body.dataset.rest;
let nonce = document.body.dataset.nonce;
let current = null,
  pending = null,
  library = [],
  dirty = false,
  busy = false,
  replacing = false,
  noticeTimer;
function notify(message, warning = false) {
  clearTimeout(noticeTimer);
  const bar = $('notification');
  bar.textContent = message;
  bar.dataset.warning = String(warning);
  bar.hidden = false;
  noticeTimer = setTimeout(() => (bar.hidden = true), warning ? 10000 : 3600);
}
function endpoint(path) {
  const u = new URL(apiBase, location.href);
  if (u.searchParams.has('rest_route'))
    u.searchParams.set('rest_route', u.searchParams.get('rest_route').replace(/\/$/, '') + path);
  else u.pathname = u.pathname.replace(/\/$/, '') + path;
  return u.href;
}
async function request(path = '', data = null) {
  const opts = {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-WP-Nonce': nonce, Accept: 'application/json' },
  };
  if (data !== null) {
    opts.method = 'POST';
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(data);
    if (new Blob([opts.body]).size > 8 * 1024 * 1024)
      throw Error(
        'The reconstructed plan exceeds 8 MB. Use a smaller drawing or import a reviewed JSON with fewer layers.'
      );
  }
  const r = await fetch(endpoint(path), opts);
  nonce = r.headers.get('X-WP-Nonce') || nonce;
  const response = await r.json().catch(() => null);
  if (r.status === 401 || r.status === 403)
    throw Error('WordPress could not verify your session. Export a local backup before signing in again.');
  if (r.status === 413)
    throw Error(
      'Your server rejected the size of this request. Try a smaller plan or check the request size limit.'
    );
  if (!r.ok || !response)
    throw Error(
      response?.message || 'WordPress could not complete the request. Check the REST API and server limits.'
    );
  return response;
}
async function run(task) {
  if (busy) return;
  busy = true;
  $('notification').hidden = true;
  const disabled = [...document.querySelectorAll('button:disabled')];
  const targets = [...document.querySelectorAll('button')];
  targets.forEach((x) => (x.disabled = true));
  const roots = [$('review'), $('workspace'), $('setup'), $('library')];
  roots.forEach((x) => (x.inert = true));
  try {
    await task();
  } catch (e) {
    if ($('confirmPublish').open) $('publishProblem').textContent = e.message;
    else notify(e.message, true);
  } finally {
    targets.forEach((x) => (x.disabled = disabled.includes(x)));
    roots.forEach((x) => (x.inert = false));
    busy = false;
    $('finalPublish').disabled = !$('confirmReview').checked;
  }
}
function status(item) {
  if (!item?.published) return 'Private draft';
  return item.pending ? 'Published · draft changes' : 'Published';
}
function caption() {
  if (!model) return;
  $('eventTitle').textContent =
    (model.isSample ? 'Sample · ' : '') +
    (current ? status(current) : 'New plan') +
    (dirty ? ' · Unsaved' : '');
  $('publishPlan').textContent = current?.published ? 'Update live map…' : 'Publish…';
  $('liveInfo').hidden = !current?.published;
}
$('planName').addEventListener('input', () => {
  if (model) model.event = $('planName').value.trim() || 'Floor plan';
});
function markDirty() {
  if (!model || busy) return;
  dirty = true;
  $('approval').checked = false;
  caption();
}
window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
window.studioMayReplace = () =>
  !dirty || confirm('Discard the current unsaved changes and open another plan?');
function openPlan(data, item) {
  pending = item || null;
  replacing = false;
  activate(data);
  window.scrollTo(0, 0);
}
document.addEventListener('fps:activate', () => {
  current = replacing ? current : pending;
  dirty = !pending;
  pending = null;
  replacing = false;
  $('library').hidden = true;
  $('planName').value = model.event;
  $('includeNames').checked = model.includeNames !== false;
  $('appearance').open = $('technicalPanel').open = $('downloads').open = false;
  $('liveInfo').replaceChildren();
  if (current?.published) liveStrip();
  caption();
});
for (const id of ['appearance', 'technicalPanel', 'planName', 'includeNames', 'arch', 'labels', 'stands']) {
  $(id).addEventListener('input', markDirty);
  $(id).addEventListener('change', markDirty);
}
for (const id of ['resetStyle', 'resetStack', 'mode2', 'mode3', 'rotL', 'rotR', 'reset'])
  $(id).addEventListener('click', markDirty);
$('mapTechnical').addEventListener('click', (e) => {
  if (e.target.closest('button')) markDirty();
});
cvs.addEventListener('pointermove', (e) => {
  if (e.shiftKey && e.buttons) markDirty();
});
function eventName() {
  const name = $('planName').value.trim();
  if (!name) throw Error('Enter an event name first.');
  model.event = name;
  return name;
}
function baseOptions() {
  return { event: eventName(), mode: view, angle: angle % (2 * Math.PI), isSample: !!model.isSample };
}
function draftData() {
  const data = exportData({ arch: true, keepNames: true, tech: new Set(model.technical.map((g) => g.key)) });
  data.booths.forEach((b, i) => {
    if (model.booths[i].status) b.status = model.booths[i].status;
  });
  return {
    ...data,
    ...baseOptions(),
    showBuilding: $('arch').checked,
    visibleTechnical: [...visibleTechnical],
    includeNames: $('includeNames').checked,
    annotations: model.annotations || [],
    warnings: model.warnings || [],
    enrichment: model.enrichment
      ? { matched: model.enrichment.matched, dimensions: model.enrichment.dimensions }
      : undefined,
  };
}
function publicSnapshot() {
  const tech = new Set([...visibleTechnical].filter((k) => layerOpacity[k] > 0));
  const data = exportData({
    arch: $('arch').checked && layerOpacity.arch > 0,
    labels: $('labels').checked && layerOpacity.labels > 0,
    tech,
  });
  const keys = ['stands', 'labels', 'arch', ...tech];
  data.layerStyle.order = data.layerStyle.order.filter((k) => keys.includes(k));
  data.layerStyle.opacity = Object.fromEntries(keys.map((k) => [k, layerOpacity[k]]));
  return { ...data, ...baseOptions() };
}
function assertReady() {
  eventName();
  if (!$('stands').checked || !(layerOpacity.stands > 0))
    throw Error('Enable stands and set their opacity above zero to show the interactive map.');
}
function liveStrip() {
  $('liveInfo').replaceChildren(el('strong', 'Live embed'), shareActions(current));
}
async function save() {
  if (current && !dirty) return current;
  const response = await request(current ? '/' + current.id : '', {
    revision: current?.revision || 0,
    plan: draftData(),
  });
  current = response.item;
  dirty = false;
  if (current.published) liveStrip();
  caption();
  return current;
}
$('savePlan').onclick = () =>
  run(async () => {
    await save();
    notify(
      current.published ? 'Draft saved. The live map is unchanged.' : 'Private draft saved to WordPress.'
    );
  });
$('publishPlan').onclick = () => {
  try {
    assertReady();
    const data = publicSnapshot();
    const publishedLabels = data.booths.filter((b) => names(b).length).length;
    $('publishHeading').textContent = current?.published ? 'Update the live map?' : 'Publish this map?';
    $('publishSummary').textContent =
      data.event +
      ' · ' +
      data.booths.length +
      ' stands · ' +
      publishedLabels +
      ' stands with names · ' +
      view.toUpperCase();
    const layers = [
      'Stands',
      ...(data.showLabels ? ['Stand labels'] : []),
      ...(data.showBuilding ? ['Building'] : []),
      ...data.technical.map((g) => g.label),
    ];
    $('publicLayers').replaceChildren(...layers.map((label) => el('span', label)));
    $('publishDescription').textContent =
      'Anyone with the map link can access the stand codes, shapes, areas and selected layers' +
      (publishedLabels ? ', including exhibitor names and available sectors.' : '.') +
      (current?.published ? ' All existing embeds will update.' : '');
    const notes = data.technical.some((g) => g.labels.length);
    $('cadAlert').textContent =
      (model.isSample ? 'This is a fictional sample. ' : '') +
      (notes ? 'Selected CAD text is visible, including any names within it. ' : '') +
      (model.enrichment?.matched === 0
        ? 'No stand codes match the workbook. All stands will be listed without exhibitor names. '
        : '') +
      (publishedLabels && !model.enrichment
        ? 'Check that the imported names are approved for publication. '
        : '') +
      (view === '3d' ? 'Technical overlays appear in 2D only. ' : '');
    $('confirmReview').checked = false;
    $('finalPublish').disabled = true;
    $('finalPublish').textContent = current?.published ? 'Update live map' : 'Publish';
    $('publishProblem').textContent = '';
    $('confirmPublish').showModal();
  } catch (e) {
    notify(e.message, true);
  }
};
$('confirmReview').onchange = () => ($('finalPublish').disabled = !$('confirmReview').checked);
$('cancelPublish').onclick = () => $('confirmPublish').close();
$('confirmPublish').oncancel = (e) => {
  if (busy) e.preventDefault();
};
$('finalPublish').onclick = () =>
  run(async () => {
    if (!$('confirmReview').checked) return;
    await save();
    const result = await request('/' + current.id + '/publish', {
      reviewed: true,
      revision: current.revision,
    });
    current = result.item;
    caption();
    liveStrip();
    $('confirmPublish').close();
    $('liveActions').replaceChildren(shareActions(current));
    $('liveDialog').showModal();
  });
$('closeLive').onclick = () => $('liveDialog').close();
async function copyCode(item, button, input) {
  try {
    await navigator.clipboard.writeText(item.shortcode);
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = 'Copy shortcode'), 1800);
  } catch {
    if (input) {
      input.focus();
      input.select();
    } else window.prompt('Copy this shortcode', item.shortcode);
  }
}
function openLink(item) {
  const a = el('a', 'View map');
  a.href = item.url;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}
function shareActions(item) {
  const row = el('div', null, 'share-actions');
  const input = el('input');
  input.readOnly = true;
  input.value = item.shortcode;
  input.setAttribute('aria-label', 'WordPress shortcode');
  input.onclick = () => input.select();
  const copy = btn('Copy shortcode', () => copyCode(item, copy, input));
  row.append(input, copy, openLink(item));
  return row;
}
function listPlans() {
  const term = fold($('filterPlans').value.trim());
  const matches = library.filter((item) => fold(item.title).includes(term));
  const shelf = $('shelf');
  shelf.replaceChildren();
  if (!matches.length)
    shelf.append(
      el(
        'div',
        term
          ? 'No events match this search.'
          : 'You have no saved plans. Choose New plan to import a drawing or open the sample.',
        'card'
      )
    );
  for (const item of matches) {
    const row = el('article', null, 'plan-item'),
      tile = el('div', null, 'plan-tile');
    tile.append(document.querySelector('.studio-mark svg').cloneNode(true));
    const details = el('div', null, 'plan-copy');
    details.append(
      el('span', status(item), 'status'),
      el('h2', item.title),
      el(
        'small',
        item.booths +
          ' stands · ' +
          new Date(item.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      )
    );
    const ops = el('div', null, 'wp-actions');
    ops.append(
      btn(
        'Edit',
        () =>
          run(async () => {
            if (!window.studioMayReplace()) return;
            const result = await request('/' + item.id);
            openPlan(result.plan, result.item);
          }),
        'primary'
      )
    );
    if (item.published) {
      const copy = btn('Copy shortcode', () => copyCode(item, copy));
      ops.append(copy, openLink(item));
    }
    const action = item.published ? 'Unpublish' : 'Delete';
    ops.append(
      btn(
        action,
        () =>
          run(async () => {
            if (
              !confirm(
                action +
                  ' “' +
                  item.title +
                  '”? ' +
                  (item.published
                    ? 'Its public link and all embedded maps will stop working. The private draft will remain.'
                    : 'This permanently deletes the saved draft.')
              )
            )
              return;
            const result = await request('/' + item.id + '/' + action.toLowerCase(), {
              revision: item.revision,
            });
            if (item.id === current?.id) {
              current = result.item || null;
              if (!current) {
                model = null;
                dirty = false;
                $('resume').hidden = true;
                $('returnPlan').hidden = true;
              } else caption();
            }
            library = library.flatMap((p) => (p.id !== item.id ? [p] : result.item ? [result.item] : []));
            listPlans();
            notify(item.published ? 'Map unpublished.' : 'Draft deleted.');
          }),
        'warn'
      )
    );
    row.append(tile, details, ops);
    shelf.append(row);
  }
}
async function showLibrary(initial = false) {
  const result = await request();
  if (
    initial &&
    (!result.plans.length ||
      model ||
      $('event').value ||
      !$('dwgReady').hidden ||
      !$('excelReady').hidden ||
      $('setup').getAttribute('aria-busy') === 'true')
  )
    return;
  library = result.plans;
  $('filterPlans').value = '';
  listPlans();
  $('setup').hidden = $('review').hidden = $('workspace').hidden = true;
  $('library').hidden = $('new').hidden = false;
  $('resume').hidden = !model;
  window.scrollTo(0, 0);
}
$('filterPlans').oninput = listPlans;
$('myPlans').onclick = () => run(() => showLibrary());
$('resume').onclick = () => {
  $('library').hidden = true;
  $('returnPlan').click();
};
const newPlan = $('new').onclick;
function startImport(replace) {
  replacing = replace;
  $('library').hidden = true;
  $('replacing').hidden = !replace;
  if (replace)
    $('replacing').textContent =
      'Replacing “' +
      model.event +
      '”. The saved draft changes only after you save. The live map stays unchanged until you publish.';
  window.studioResetFiles();
  if (replace) $('event').value = model.event;
  newPlan();
  $('trySample').hidden = replace;
}
$('new').onclick = () => startImport(false);
$('replaceFile').onclick = () => startImport(true);
$('returnPlan').addEventListener('click', () => {
  replacing = false;
  caption();
});
$('wideEditor').hidden = !document.fullscreenEnabled;
$('wideEditor').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notify('Full screen is unavailable in this browser.', true);
  }
};
$('openJson').onclick = () => $('loadJson').click();
$('loadJson').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || $('setup').getAttribute('aria-busy') === 'true' || !window.studioMayReplace()) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('The JSON file exceeds 8 MB.');
    const data = JSON.parse(await file.text());
    checkReviewed(data);
    data.event = ($('event').value.trim() || data.event || file.name.replace(/\.json$/i, '')).slice(0, 100);
    data.warnings = ['Imported JSON. Check all visible layers and names before sharing.'];
    activate(data);
    window.scrollTo(0, 0);
  } catch (e) {
    $('error').textContent = 'Cannot open this file. ' + e.message;
  }
};
function checkReviewed(d) {
  const ok = (condition) => {
    if (!condition) throw Error('Choose a reviewed JSON export from Floor Plan Studio.');
  };
  const point = (p) =>
    Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e11);
  const path = (p) => Array.isArray(p) && p.length >= 2 && p.length <= 10001 && p.every(point);
  ok(
    d && typeof d.event === 'string' && Array.isArray(d.booths) && d.booths.length && d.booths.length <= 5000
  );
  ok(Array.isArray(d.architecture) && d.architecture.every(path));
  let count = 0;
  const codes = new Set();
  for (const b of d.booths) {
    ok(
      typeof b.code === 'string' &&
        b.code.trim() &&
        !codes.has(b.code) &&
        path(b.points) &&
        b.points.length >= 3 &&
        Number.isFinite(b.area)
    );
    codes.add(b.code);
    count += b.points.length;
    ok(
      (!b.name || typeof b.name === 'string') &&
        (!b.exhibitors ||
          (Array.isArray(b.exhibitors) &&
            b.exhibitors.every(
              (x) => typeof x.name === 'string' && (!x.sector || typeof x.sector === 'string')
            )))
    );
  }
  ok(count <= 90000);
  const valid = [
    'MODULOS3X3',
    'EXTINÇÃO',
    'EDIFÍCIO_ARCS',
    'SUSPENSOES',
    'CALEIRAS',
    'BOOTH_AREA',
    'BOOTH_DIMENSION',
    'CAD_NOTES',
    'CAD_LEGEND_TEXT',
  ];
  d.technical = d.technical || [];
  ok(Array.isArray(d.technical) && d.technical.length <= valid.length);
  for (const g of d.technical) {
    ok(
      valid.includes(g.key) &&
        typeof g.label === 'string' &&
        Array.isArray(g.paths) &&
        g.paths.every(path) &&
        Array.isArray(g.labels) &&
        g.labels.every((v) => point(v.point) && typeof v.text === 'string')
    );
  }
  d.visibleTechnical = Array.isArray(d.visibleTechnical)
    ? d.visibleTechnical.filter((k) => d.technical.some((g) => g.key === k))
    : [];
  d.appearance = d.appearance || {};
  ok(typeof d.appearance === 'object' && (!d.appearance.overrides || Array.isArray(d.appearance.overrides)));
  d.layerStyle = d.layerStyle || {};
  d.annotations = [];
  delete d.enrichment;
}
async function viewerDocument(plan, offline) {
  const get = async (file) => {
    const r = await fetch(new URL(file + '?ver=1.0.1', document.baseURI));
    if (!r.ok) throw Error('The viewer files could not be loaded.');
    return r.text();
  };
  const markup = await get('viewer.html');
  const json = JSON.stringify(plan).replace(/</g, '\\u003c');
  let css, js;
  if (offline) {
    const parts = await Promise.all(['viewer.css', 'map.js', 'viewer.js'].map(get));
    css = '<style>' + parts[0] + '</style>';
    js =
      '<script>' +
      parts
        .slice(1)
        .join('\n')
        .replace(/<\/script/gi, '<\\/script') +
      '</script>';
  } else {
    css = '<link rel="stylesheet" href="viewer.css?ver=1.0.1">';
    js = '<script src="map.js?ver=1.0.1"></script><script src="viewer.js?ver=1.0.1"></script>';
  }
  return (
    '<!doctype html><html lang="' +
    document.body.dataset.lang +
    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Floor Plan Studio</title>' +
    css +
    '</head><body>' +
    markup +
    '<script type="application/json" id="planData">' +
    json +
    '</script>' +
    js +
    '</body></html>'
  );
}
$('previewPlan').onclick = () =>
  run(async () => {
    assertReady();
    $('previewIframe').srcdoc = await viewerDocument(publicSnapshot(), false);
    $('publicPreview').showModal();
  });
$('closePreview').onclick = () => $('publicPreview').close();
$('publicPreview').onclose = () => $('previewIframe').removeAttribute('srcdoc');
$('downloadViewer').onclick = () =>
  run(async () => {
    assertReady();
    download(await viewerDocument(publicData(), true), 'floorplan-viewer.html', 'text/html');
  });
showLibrary(true).catch((e) => notify(e.message, true));
