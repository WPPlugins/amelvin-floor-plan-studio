/* Private workspace helpers from Floor Plan Studio v7. */
'use strict';
const descriptions = {
  studio: 'Balanced teal and warm neutrals for everyday viewing.',
  dwg: 'Uses supported DWG stroke and label colors. CAD foreground follows the background; missing colors use a fallback.',
  mono: 'Black outlines and gray accents for easy monochrome printing.',
  blueprint: 'A dark navy plan with light blue linework.',
  sand: 'Warm, muted colors for event guides.',
  contrast: 'Clear text and outlines with distinct fills.',
};
function updateLayerBadge() {
  $('layerBadge').textContent = layerOrder.filter(layerIsVisible).length + ' visible';
}
function setupTechnical() {
  visibleTechnical = new Set(model.visibleTechnical || []);
  const state = layerState(model.technical || [], model.layerStyle);
  layerOrder = state.order;
  layerOpacity = state.opacity;
  renderLayerPanel();
}
function renderLayerPanel(focusKey, focusAction) {
  const container = $('mapTechnical'),
    labels = new Map((model.technical || []).map((g) => [g.key, g.label]));
  const scroll = container.scrollTop;
  container.replaceChildren(
    ...layerOrder.map((key, i) => {
      const title = layerNames[key] || labels.get(key),
        row = el('div', null, 'layer-row');
      row.setAttribute('role', 'listitem');
      row.dataset.layer = key;
      row.dataset.on = String(layerIsVisible(key));
      const name = el('label', null, 'layer-name'),
        toggle = el('input');
      toggle.type = 'checkbox';
      toggle.checked = layerIsVisible(key);
      toggle.dataset.action = 'toggle';
      name.append(toggle, document.createTextNode(title));
      toggle.onchange = () => {
        if (Object.hasOwn(layerNames, key)) $(key).checked = toggle.checked;
        else if (toggle.checked) visibleTechnical.add(key);
        else visibleTechnical.delete(key);
        row.dataset.on = String(toggle.checked);
        updateLayerBadge();
        $('approval').checked = false;
        setMode('2d');
      };
      const op = el('label', null, 'layer-opacity'),
        slider = el('input'),
        value = el('output', layerOpacity[key] + '%');
      slider.type = 'range';
      slider.min = 0;
      slider.max = 100;
      slider.step = 1;
      slider.value = layerOpacity[key];
      slider.setAttribute('aria-label', title + ' opacity');
      slider.setAttribute('aria-valuetext', value.textContent);
      slider.oninput = () => {
        layerOpacity[key] = +slider.value;
        value.textContent = slider.value + '%';
        slider.setAttribute('aria-valuetext', value.textContent);
        setMode('2d');
      };
      op.append(slider, value);
      const move = el('div', null, 'layer-move');
      for (const [delta, mark, word] of [
        [-1, '↑', 'up'],
        [1, '↓', 'down'],
      ]) {
        const b = btn(mark, () => {
          const now = layerOrder.indexOf(key),
            next = now + delta;
          if (next < 0 || next >= layerOrder.length) return;
          [layerOrder[now], layerOrder[next]] = [layerOrder[next], layerOrder[now]];
          renderLayerPanel(key, word);
          $('layerStatus').textContent =
            title + ' moved ' + word + ' to position ' + (next + 1) + ' of ' + layerOrder.length + '.';
          setMode('2d');
        });
        b.type = 'button';
        b.disabled = i + delta < 0 || i + delta >= layerOrder.length;
        b.dataset.action = word;
        b.setAttribute('aria-label', 'Move ' + title + ' ' + word);
        b.title = 'Move ' + word;
        move.append(b);
      }
      row.append(name, op, move);
      return row;
    })
  );
  container.scrollTop = scroll;
  updateLayerBadge();
  if (focusKey) {
    const row = Array.from(container.children).find((r) => r.dataset.layer === focusKey);
    const f =
      row?.querySelector('[data-action="' + focusAction + '"]:not(:disabled)') ||
      row?.querySelector('[data-action="toggle"]');
    f?.focus();
  }
}
$('resetStack').onclick = () => {
  const state = layerState(model.technical || []);
  layerOrder = state.order;
  layerOpacity = state.opacity;
  renderLayerPanel();
  $('layerStatus').textContent = 'Default layer order and opacity restored.';
  setMode('2d');
};
function renderStyle() {
  architectureGroups = null;
  document.querySelector('.canvas-wrap').style.setProperty('--map-bg', mapStyle.bgColor);
  $('textSizeValue').value = mapStyle.textSize + ' px';
  $('lineWidthValue').value = mapStyle.lineWidth + '×';
  $('palette').value = mapStyle.overrides.length ? 'custom' : mapStyle.palette;
  const message = descriptions[mapStyle.palette];
  $('paletteHelp').textContent = mapStyle.overrides.length
    ? 'Custom colors. ' +
      (mapStyle.palette === 'dwg'
        ? 'Unchanged strokes and labels still use DWG colors.'
        : 'Choose a template to reset just the colors.')
    : message;
  $('paletteSwatches').replaceChildren(
    ...['bgColor', 'standColor', 'lineColor', 'textColor'].map((k) => {
      const s = el('i');
      s.style.background = mapStyle[k];
      return s;
    })
  );
  requestDraw();
}
function loadStyle(values = {}) {
  const palette = Object.hasOwn(palettes, values.palette) ? values.palette : 'studio';
  mapStyle = { ...defaultStyle, ...palettes[palette], palette, overrides: [] };
  for (const [key, fallback] of Object.entries(defaultStyle)) {
    let val = values[key];
    if (typeof fallback === 'number' && typeof val === 'number' && Number.isFinite(val))
      mapStyle[key] = Math.max(+$(key).min, Math.min(+$(key).max, val));
    else if (key === 'labelMode' && ['number', 'name', 'both'].includes(val)) mapStyle[key] = val;
    else if (key === 'labelDensity' && ['smart', 'numbers'].includes(val)) mapStyle[key] = val;
    else if (colorKeys.includes(key) && typeof val === 'string' && /^#[0-9a-f]{6}$/i.test(val)) {
      mapStyle[key] = val;
      if (val !== palettes[palette][key] || values.overrides?.includes(key)) mapStyle.overrides.push(key);
    }
    $(key).value = mapStyle[key];
  }
  renderStyle();
}
$('palette').addEventListener('change', () => {
  const palette = $('palette').value;
  if (!Object.hasOwn(palettes, palette)) return;
  loadStyle({
    palette,
    labelMode: mapStyle.labelMode,
    labelDensity: mapStyle.labelDensity,
    textSize: mapStyle.textSize,
    lineWidth: mapStyle.lineWidth,
  });
});
for (const [key, fallback] of Object.entries(defaultStyle)) {
  const edit = () => {
    mapStyle[key] = typeof fallback === 'number' ? Number($(key).value) : $(key).value;
    if (colorKeys.includes(key) && !mapStyle.overrides.includes(key)) mapStyle.overrides.push(key);
    renderStyle();
  };
  $(key).addEventListener('input', edit);
  $(key).addEventListener('change', edit);
}
$('resetStyle').onclick = () => loadStyle();
function readLegend(model) {
  const exterior = model.annotations || [],
    outline = model.pavilion,
    B = cadBounds(outline.points);
  const library = [
    exterior.filter((n) => n.point[1] < B.minY),
    exterior.filter((n) => n.point[1] > B.maxY),
    exterior.filter((n) => n.point[0] < B.minX),
    exterior.filter((n) => n.point[0] > B.maxX),
  ];
  const match = (n) =>
    /legend|legenda|\bgrid\b|\bmalha\b|doors|portas|emerg.ncia|emergency|suspens|caleira|gutter|hydrant|sanit.ria|elevator|elevador|socorros|first aid/i.test(
      n.text
    );
  const candidates = library
    .map((items) => [items.filter(match).length, items])
    .filter(([n, items]) => n >= 5 && items.length >= 8)
    .sort((a, b) => b[0] - a[0]);
  if (!candidates.length) return null;
  const annotations = candidates[0][1];
  const textBounds = cadBounds(
    annotations.flatMap((n) => [
      n.point,
      [n.point[0] + Math.min(85, n.text.length) * n.height * 0.71, n.point[1] + n.height * 1.25],
    ])
  );
  const margin = Math.max(1000, (textBounds.maxX - textBounds.minX) * 0.03);
  const box = {
    minX: textBounds.minX - margin,
    minY: textBounds.minY - margin,
    maxX: textBounds.maxX + margin,
    maxY: textBounds.maxY + margin,
  };
  const contains = (p) => p[0] >= box.minX && p[0] <= box.maxX && p[1] >= box.minY && p[1] <= box.maxY;
  const paths = [];
  for (const [i, p] of model.architecture.entries())
    if (p.every(contains)) paths.push({ p, color: model.architectureColors?.[i] });
  for (const g of model.technical || [])
    for (const [i, p] of g.paths.entries())
      if (p.every(contains)) paths.push({ p, color: g.pathColors?.[i] });
  return { box, annotations, paths };
}
function paintLegend(ctx, legend, w, h) {
  const b = legend.box,
    k = Math.min((w - 18) / (b.maxX - b.minX), (h - 18) / (b.maxY - b.minY));
  const x = (w - (b.maxX - b.minX) * k) / 2,
    y = (h - (b.maxY - b.minY) * k) / 2;
  const pp = ([a, z]) => [x + (a - b.minX) * k, y + (b.maxY - z) * k];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 0.8;
  for (const { p, color } of legend.paths) {
    ctx.strokeStyle = originalLegendColor(color);
    ctx.beginPath();
    p.forEach((v, i) => {
      const a = pp(v);
      i ? ctx.lineTo(...a) : ctx.moveTo(...a);
    });
    ctx.stroke();
  }
  for (const n of legend.annotations) {
    const [a, z] = pp(n.point),
      size = Math.max(6, n.height * k * 1.22);
    ctx.save();
    ctx.translate(a, z);
    ctx.rotate(-n.rotation);
    ctx.font = size + 'px Arial,sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = originalLegendColor(n.color);
    n.text.split('\n').forEach((l, i) => ctx.fillText(l, 0, i * size * 1.2));
    ctx.restore();
  }
}
function setupCADNotes() {
  model.pavilion = findPavilionOutline(model);
  model.legend = readLegend(model);
  if (
    model.annotations?.length &&
    !model.technical?.some((g) => ['CAD_NOTES', 'CAD_LEGEND_TEXT'].includes(g.key))
  ) {
    const already = new Set(model.legend?.annotations || []),
      notes = model.annotations.filter((n) => !already.has(n));
    if (notes.length)
      model.technical = (model.technical || []).concat({
        key: 'CAD_NOTES',
        label: 'CAD annotations',
        paths: [],
        pathColors: [],
        labels: notes,
      });
    if (model.legend)
      model.technical = (model.technical || []).concat({
        key: 'CAD_LEGEND_TEXT',
        label: 'DWG legend text',
        paths: [],
        pathColors: [],
        labels: model.legend.annotations,
      });
  }
  $('showCADLegend').hidden = !model.legend;
  $('showCADLegend').open = false;
  if (model.legend) {
    const c = $('cadLegendCanvas');
    paintLegend(c.getContext('2d'), model.legend, c.width, c.height);
  }
}
function activate(data) {
  model = data;
  setupCADNotes();
  $('stands').checked = data.showStands !== false;
  loadStyle(data.appearance);
  $('labels').checked = data.showLabels !== false;
  $('arch').checked = data.showBuilding !== false;
  setupTechnical();
  selected = null;
  view = '3d';
  angle = 0;
  zoom = 1;
  pan = [0, 0];
  $('setup').hidden = true;
  $('workspace').hidden = false;
  $('review').hidden = false;
  $('new').hidden = false;
  $('eventTitle').textContent =
    model.event + (model.isSample ? ' / Fictional data' : ' / Reconstruction review');
  let st = $('stats');
  st.replaceChildren();
  for (const [n, t] of [
    [model.booths.length, 'mapped spaces'],
    [model.booths.filter((b) => names(b).length).length, 'exhibitor stands'],
    [model.architecture.length, model.architecture.length === 1 ? 'building path' : 'building paths'],
    ...(model.enrichment
      ? [
          [model.enrichment.matched + '/' + model.booths.length, 'workbook matches'],
          [model.enrichment.dimensions + '/' + model.booths.length, 'sizes verified'],
        ]
      : []),
  ]) {
    let e = el('div');
    e.append(el('strong', n), document.createTextNode(' ' + t));
    st.append(e);
  }
  $('warnings').replaceChildren(...model.warnings.map((x) => el('li', x)));
  $('checks').open = false;
  $('checks').querySelector('summary').textContent =
    'Import review · ' + model.warnings.length + (model.warnings.length === 1 ? ' note' : ' notes');
  const unmatched = model.enrichment && model.booths.length - model.enrichment.matched;
  $('matchWarning').hidden = !unmatched;
  if (unmatched)
    $('matchWarning').textContent =
      unmatched === model.booths.length
        ? 'No stand codes match this workbook. The directory will show stand numbers only. Check the pavilion and event, then replace the drawing with its matching workbook.'
        : unmatched +
          ' stand(s) have no workbook match. These stands will appear without exhibitor names. See Import review for the codes.';
  $('search').value = '';
  query = '';
  $('approval').checked = false;
  let ss = [
    ...new Set(model.booths.flatMap((b) => (b.exhibitors || []).map((e) => e.sector).filter(Boolean))),
  ].sort();
  $('sector').replaceChildren(new Option('All sectors', ''), ...ss.map((s) => new Option(s, s)));
  $('sector').hidden = !ss.length;
  $('workspace').dataset.view = 'map';
  setupBounds();
  renderList();
  profile();
  setMode(data.mode === '2d' ? '2d' : '3d');
  document.dispatchEvent(new CustomEvent('fps:activate'));
}
function renderList() {
  let rows = model.booths
    .filter((b) => (names(b).length || query) && matches(b))
    .sort((a, b) => title(a).localeCompare(title(b), 'pt'));
  $('count').textContent = rows.length + ' results';
  $('list').replaceChildren(
    ...rows.map((b) => {
      let e = btn(title(b), () => select(b, true), 'result' + (selected === b ? ' selected' : ''));
      e.append(el('small', b.code + ' · ' + area(b)));
      return e;
    })
  );
  if (!rows.length) $('list').append(el('p', 'No exhibitors found.'));
}
function select(b, focus) {
  selected = b;
  profileTab = 'profile';
  if (focus) {
    $('workspace').dataset.view = 'map';
    draw();
    focusBooth(b);
  }
  renderList();
  profile();
  requestDraw();
}
function profile() {
  let p = $('profileBody');
  p.replaceChildren();
  if (!selected) {
    p.append(el('p', 'Select a stand or search for an exhibitor.'));
    return;
  }
  let b = selected;
  p.append(el('span', b.code, 'profile-code'), el('h3', title(b), 'profile-name'));
  let tabs = el('div', null, 'tabs');
  tabs.append(
    btn(
      'Profile',
      () => {
        profileTab = 'profile';
        profile();
      },
      profileTab === 'profile' ? 'active' : ''
    ),
    btn(
      'Location',
      () => {
        profileTab = 'location';
        profile();
      },
      profileTab === 'location' ? 'active' : ''
    )
  );
  p.append(tabs);
  if (profileTab === 'profile') {
    p.append(
      el(
        'p',
        names(b).length ? 'Exhibitors represented at this stand' : 'Special space or no verified exhibitor'
      )
    );
    for (const n of names(b)) p.append(el('div', n));
    for (const e of b.exhibitors || []) if (e.sector) p.append(el('p', e.sector));
    if (b.status) p.append(el('div', b.status, 'note'));
  } else {
    p.append(el('p', 'Booth ' + b.code), el('p', 'Gross area · ' + area(b)));
    let edges = b.points.map(([x, y], i) => {
      let [u, v] = b.points[(i + 1) % b.points.length];
      return Math.hypot(u - x, v - y) / 1000;
    });
    p.append(el('p', 'Edge lengths · ' + [...new Set(edges.map((v) => v.toFixed(2)))].join(' / ') + ' m'));
  }
  p.append(btn('Locate on map', () => select(b, true), 'primary'));
}
$('arch').onchange =
  $('labels').onchange =
  $('stands').onchange =
    () => {
      renderLayerPanel();
      requestDraw();
    };
$('mobileMap').onclick = () => {
  $('workspace').dataset.view = 'map';
  requestDraw();
};
$('mobileList').onclick = () => {
  $('workspace').dataset.view = 'list';
};
function exportData({
  arch = $('arch').checked,
  labels = $('labels').checked,
  stands = $('stands').checked,
  tech = visibleTechnical,
  keepNames = $('includeNames').checked,
} = {}) {
  return {
    event: model.event,
    appearance: { ...mapStyle },
    showLabels: labels,
    showBuilding: arch,
    showStands: stands,
    booths: model.booths.map((b) => ({
      code: b.code,
      points: b.points,
      area: b.area,
      name: keepNames ? names(b).join(' / ') : '',
      exhibitors: !keepNames
        ? undefined
        : b.exhibitors?.map((e) => ({
            name: e.name,
            sector: e.sector,
          })),
      cadOutline: b.cadOutline,
      cadNumber: b.cadNumber,
      cadName: keepNames ? b.cadName : undefined,
    })),
    architecture: arch ? model.architecture : [],
    architectureColors: arch ? model.architectureColors : [],
    technical: (model.technical || []).filter((layer) => tech.has(layer.key)),
    visibleTechnical: [...tech],
    layerStyle: { order: [...layerOrder], opacity: { ...layerOpacity } },
    warnings: ['Reviewed public export; verify permission before hosting.'],
  };
}
function publicData() {
  if (!$('approval').checked) throw Error('Review public content and tick approval before exporting.');
  return publicSnapshot();
}
function download(text, name, type) {
  let a = el('a'),
    u = URL.createObjectURL(new Blob([text], { type }));
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
$('json').onclick = () => {
  try {
    download(JSON.stringify(publicData()), 'floorplan.json', 'application/json');
  } catch (e) {
    alert(e.message);
  }
};
