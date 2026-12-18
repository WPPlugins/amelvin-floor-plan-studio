/* Read-only exhibition viewer. No administrator API requests. */
'use strict';
const params = new URLSearchParams(location.search);
const translations = {
  en: {
    title: 'Exhibition map',
    sample: 'Demo map',
    stand: 'Stand',
    directory: 'Directory',
    search: 'Name or stand number',
    sector: 'All sectors',
    empty: 'No matches. Try a stand number or a different name.',
    hint: 'Drag to move · Scroll or pinch to zoom',
    short: 'Tap a stand to see details',
    map: 'Map',
    reset: 'Fit plan',
    rotL: 'Rotate left',
    rotR: 'Rotate right',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    expand: 'Full screen',
    dismiss: 'Close details',
    locate: 'Locate',
    share: 'Copy stand link',
    done: 'Link copied',
    language: 'Ver em português',
    mapLabel: 'Interactive floor plan. Use arrow keys to pan, + and − to zoom and 0 to reset.',
    dimensions: 'Edge lengths',
    height: '3D heights are illustrative',
    other: 'Stand',
    fallback: 'Copy this link',
  },
  pt: {
    title: 'Planta da exposição',
    sample: 'Exposição de exemplo',
    stand: 'Stand',
    directory: 'Diretório',
    search: 'Nome ou stand',
    sector: 'Todos os setores',
    empty: 'Sem resultados. Experimente outro nome ou número de stand.',
    hint: 'Arraste para mover · Use a roda do rato ou dois dedos para ampliar',
    short: 'Toque num stand para ver os detalhes',
    map: 'Mapa',
    reset: 'Enquadrar planta',
    rotL: 'Rodar à esquerda',
    rotR: 'Rodar à direita',
    zoomIn: 'Ampliar',
    zoomOut: 'Reduzir',
    expand: 'Ecrã inteiro',
    dismiss: 'Fechar detalhes',
    locate: 'Localizar',
    share: 'Copiar ligação',
    done: 'Ligação copiada',
    language: 'View in English',
    mapLabel:
      'Planta interativa. Use as setas para mover, + e − para ampliar ou reduzir e 0 para repor a vista.',
    dimensions: 'Medidas dos lados',
    height: 'Alturas 3D ilustrativas',
    other: 'Stand',
    fallback: 'Copie esta ligação',
  },
};
let lang = (params.get('fps_lang') || document.documentElement.lang || navigator.language).startsWith('pt')
  ? 'pt'
  : 'en';
let t = translations[lang];
const compact = matchMedia('(max-width:720px)');
const hosted = /^https?:$/.test(location.protocol);

function listing(enabled) {
  $('viewer').classList.toggle('listing', enabled);
  $('mapView').classList.toggle('active', !enabled);
  $('listView').classList.toggle('active', enabled);
  $('mapView').setAttribute('aria-pressed', !enabled);
  $('listView').setAttribute('aria-pressed', enabled);
  if (enabled) $('search').focus();
}
function renderList() {
  const items = model.booths
    .filter(matches)
    .sort((a, b) => title(a).localeCompare(title(b), lang, { numeric: true }));
  $('count').textContent = items.length + ' / ' + model.booths.length;
  const rows = items.map((b) => {
    const row = btn(null, () => select(b, true), selected === b ? 'selected' : '');
    const label = el('span', names(b).length ? title(b) : t.stand + ' ' + b.code);
    const sectors = [...new Set((b.exhibitors || []).map((e) => e.sector).filter(Boolean))].join(' · ');
    label.append(el('small', sectors || area(b)));
    row.append(label, el('b', b.code));
    row.setAttribute('aria-pressed', String(selected === b));
    return row;
  });
  $('list').replaceChildren(...rows);
  if (!items.length) $('list').append(el('p', t.empty));
}
function detail() {
  $('detail').hidden = !selected;
  if (!selected) return;
  const b = selected;
  $('company').textContent = names(b).length ? title(b) : t.stand + ' ' + b.code;
  $('badge').textContent = b.code;
  const sectors = [...new Set((b.exhibitors || []).map((e) => e.sector).filter(Boolean))];
  const sizes = [
    ...new Set(
      b.points.map(([x, y], i) => {
        const [u, v] = b.points[(i + 1) % b.points.length];
        return +(Math.hypot(u - x, v - y) / 1000).toFixed(2);
      })
    ),
  ].filter((n) => n > 0);
  const info = [...sectors, area(b)];
  if (sizes.length && sizes.length <= 5)
    info.push(t.dimensions + ' · ' + sizes.map((n) => n.toLocaleString(lang)).join(' / ') + ' m');
  $('meta').textContent = info.join('  ·  ');
  $('share').textContent = t.share;
}
function select(b, focus) {
  const fromList = !!document.activeElement?.closest('#list');
  selected = b;
  listing(false);
  renderList();
  detail();
  draw();
  if (focus) focusBooth(b);
  else {
    const row = $('list').querySelector('.selected');
    if (row)
      $('list').scrollTop = Math.max(0, row.offsetTop - $('list').offsetTop - $('list').clientHeight / 2);
  }
  $('hint').hidden = true;
  if (focus && fromList) cvs.focus({ preventScroll: true });
  requestDraw();
}
function dismiss() {
  selected = null;
  detail();
  renderList();
  $('hint').hidden = false;
  requestDraw();
}
function hint() {
  $('hint').textContent = view === '3d' ? t.height : compact.matches ? t.short : t.hint;
}
function translate() {
  t = translations[lang];
  document.documentElement.lang = lang;
  $('kicker').textContent = model.isSample ? t.sample : t.title;
  $('language').textContent = lang === 'en' ? 'PT' : 'EN';
  $('directoryName').textContent = $('listView').textContent = t.directory;
  $('mapView').textContent = t.map;
  $('search').placeholder = t.search;
  $('search').setAttribute('aria-label', t.search);
  $('sector').setAttribute('aria-label', t.sector);
  $('sector').options[0].textContent = t.sector;
  cvs.setAttribute('aria-label', t.mapLabel);
  for (const key of ['rotL', 'rotR', 'zoomIn', 'zoomOut', 'expand', 'dismiss', 'reset', 'language']) {
    $(key).title = t[key];
    $(key).setAttribute('aria-label', t[key]);
  }
  $('locate').textContent = t.locate;
  hint();
  renderList();
  detail();
}
function followHash() {
  const code = new URLSearchParams(location.hash.slice(1)).get('stand');
  const target = model.booths.find((b) => b.code === code);
  if (target) select(target, true);
}
function startViewer() {
  model = JSON.parse($('planData').textContent);
  $('eventName').textContent = $('eventName').title = model.event;
  document.title = model.event;
  $('arch').checked = model.showBuilding !== false;
  $('labels').checked = model.showLabels !== false;
  $('stands').checked = model.showStands !== false;
  mapStyle = { ...defaultStyle, ...model.appearance };
  $('surface').style.setProperty('--bg', mapStyle.bgColor);
  const layers = layerState(model.technical || [], model.layerStyle);
  layerOrder = layers.order;
  layerOpacity = layers.opacity;
  visibleTechnical = new Set(model.visibleTechnical || []);
  const sectors = [
    ...new Set(model.booths.flatMap((b) => (b.exhibitors || []).map((e) => e.sector).filter(Boolean))),
  ].sort();
  $('sector').replaceChildren(new Option('', ''), ...sectors.map((v) => new Option(v, v)));
  $('sector').hidden = !sectors.length;
  model.pavilion = findPavilionOutline(model);
  setupBounds();
  const mode = params.get('fps_mode') || model.mode;
  setMode(mode === '3d' ? '3d' : '2d');
  for (const id of ['mode2', 'mode3', 'rotL', 'rotR'])
    $(id).addEventListener('click', () => {
      hint();
      if (selected) {
        draw();
        focusBooth(selected);
      }
    });
  $('language').onclick = () => {
    lang = lang === 'pt' ? 'en' : 'pt';
    translate();
  };
  $('locate').onclick = () => select(selected, true);
  $('dismiss').onclick = dismiss;
  $('reset').addEventListener('click', () => {
    dismiss();
    query = '';
    $('search').value = '';
    $('sector').value = '';
    renderList();
  });
  $('mapView').onclick = () => listing(false);
  $('listView').onclick = () => listing(true);
  $('share').hidden = !hosted;
  $('share').onclick = async () => {
    const url = new URL(location.href);
    url.hash = new URLSearchParams({ stand: selected.code }).toString();
    url.searchParams.set('fps_lang', lang);
    try {
      await navigator.clipboard.writeText(url.href);
      $('share').textContent = t.done;
    } catch {
      window.prompt(t.fallback, url.href);
    }
  };
  $('expand').hidden = !document.fullscreenEnabled && (!hosted || window.top === window);
  $('expand').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      if (hosted) window.open(location.href, '_blank', 'noopener');
    }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      listing(false);
      dismiss();
    }
  });
  compact.addEventListener('change', () => {
    listing(false);
    hint();
  });
  window.addEventListener('hashchange', followHash);
  listing(false);
  translate();
  draw();
  followHash();
}
startViewer();
