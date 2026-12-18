/* Floor Plan Studio • shared canvas renderer, projections, layers and navigation. */
'use strict';
const $ = (id) => document.getElementById(id),
  el = (tag, txt, cls) => {
    let e = document.createElement(tag);
    if (txt != null) e.textContent = txt;
    if (cls) e.className = cls;
    return e;
  },
  btn = (txt, fn, cls) => {
    let e = el('button', txt, cls);
    e.onclick = fn;
    return e;
  };
let model = null,
  selected = null,
  view = '3d',
  angle = 0,
  zoom = 1,
  pan = [0, 0],
  center = [0, 0],
  scale = 1,
  hit = [],
  raf = 0,
  profileTab = 'profile',
  drag = null,
  pointers = new Map(),
  pinch = 0,
  query = '';
const cvs = $('map'),
  ctx = cvs.getContext('2d');
const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const names = (b) => (b.exhibitors ? b.exhibitors.map((e) => e.name) : b.name ? [b.name] : []);
const title = (b) => names(b).join(' / ') || b.code;
const area = (b) => `${b.area.toLocaleString(document.documentElement.lang === 'pt' ? 'pt-PT' : 'en-GB')} m²`;
const defaultStyle = Object.freeze({
  labelMode: 'number',
  labelDensity: 'smart',
  textSize: 11,
  lineWidth: 1,
  textColor: '#294a49',
  standColor: '#c9e2dd',
  spaceColor: '#e9dfc5',
  lineColor: '#83aaa3',
  buildingColor: '#bac9c8',
  bgColor: '#eff4f3',
});
const colorKeys = ['textColor', 'standColor', 'spaceColor', 'lineColor', 'buildingColor', 'bgColor'];
const colors = (...values) => Object.fromEntries(colorKeys.map((key, i) => [key, values[i]]));
const palettes = {
  studio: colors('#294a49', '#c9e2dd', '#e9dfc5', '#83aaa3', '#bac9c8', '#eff4f3'),
  dwg: colors('#111111', '#ffffff', '#ffffff', '#111111', '#111111', '#ffffff'),
  mono: colors('#111111', '#ffffff', '#ededed', '#111111', '#626262', '#ffffff'),
  blueprint: colors('#e8f4ff', '#174977', '#293c57', '#74bdf4', '#477697', '#09243e'),
  sand: colors('#492d25', '#f1d0a6', '#f5e7cc', '#9a6750', '#bfae9a', '#fbf7f0'),
  contrast: colors('#10172e', '#f3d54e', '#c5d6ff', '#1c2b54', '#3e516b', '#ffffff'),
};
let mapStyle = { ...defaultStyle },
  architectureGroups = null,
  visibleTechnical = new Set();
const layerNames = {
  labels: 'Stand labels',
  stands: 'Stands',
  arch: 'Building',
};
const frontDefault = [
  'labels',
  'stands',
  'BOOTH_DIMENSION',
  'BOOTH_AREA',
  'EXTINÇÃO',
  'SUSPENSOES',
  'CALEIRAS',
  'MODULOS3X3',
  'EDIFÍCIO_ARCS',
  'CAD_LEGEND_TEXT',
  'arch',
];
const opacityDefault = {
  MODULOS3X3: 25,
  SUSPENSOES: 45,
  CALEIRAS: 48,
  EDIFÍCIO_ARCS: 68,
  EXTINÇÃO: 70,
};
let layerOrder = [],
  layerOpacity = {};
function layerState(tech, settings = {}) {
  const keys = [...Object.keys(layerNames), ...tech.map((g) => g.key)];
  const known = new Set(keys),
    seen = new Set(),
    order = [];
  const saved = Array.isArray(settings.order) ? settings.order : [];
  for (const key of [...saved, ...frontDefault, ...keys])
    if (known.has(key) && !seen.has(key)) {
      seen.add(key);
      order.push(key);
    }
  const alpha = {};
  for (const k of keys) {
    const n = settings.opacity?.[k];
    alpha[k] =
      typeof n === 'number' && Number.isFinite(n)
        ? Math.min(100, Math.max(0, Math.round(n)))
        : (opacityDefault[k] ?? 100);
  }
  return { order, opacity: alpha };
}
function renderLayers(data) {
  const tech = data.technical || [],
    details = new Map(tech.map((x) => [x.key, x]));
  const state = layerState(tech, data.layerStyle);
  return state.order
    .slice()
    .reverse()
    .flatMap((key) => {
      if (
        (key === 'arch' && !data.showBuilding) ||
        (key === 'labels' && !data.showLabels) ||
        (key === 'stands' && !data.showStands) ||
        state.opacity[key] === 0
      )
        return [];
      return [{ key, alpha: state.opacity[key] / 100, group: details.get(key) }];
    });
}
function layerIsVisible(key) {
  return Object.hasOwn(layerNames, key) ? $(key).checked : visibleTechnical.has(key);
}
function drawTechnicalGroup(g) {
  const grouped = new Map();
  for (const [i, p] of g.paths.entries()) {
    const paint = cadPaint(g.pathColors?.[i], technicalFallback(g.key, mapStyle), mapStyle, 'buildingColor');
    if (!grouped.has(paint)) grouped.set(paint, []);
    grouped.get(paint).push(p);
  }
  ctx.lineWidth = 0.85 * mapStyle.lineWidth;
  for (const [paint, paths] of grouped) {
    ctx.beginPath();
    for (const p of paths)
      p.forEach((v, i) => {
        const a = project(v);
        i ? ctx.lineTo(...a) : ctx.moveTo(...a);
      });
    ctx.strokeStyle = paint;
    ctx.stroke();
  }
  for (const v of g.labels) {
    const [x, y] = project(v.point);
    if (g.key === 'CAD_LEGEND_TEXT' || g.key === 'CAD_NOTES') {
      const size = Math.max(7, Math.min(32, v.height * scale * zoom * 1.22));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle - v.rotation);
      ctx.font = size + 'px Arial,sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if (v.color === 'foreground' || !v.color)
        ctx.fillStyle = cadPaint(
          'foreground',
          mapStyle.textColor,
          { ...mapStyle, palette: 'dwg', overrides: [] },
          'textColor'
        );
      else ctx.fillStyle = originalLegendColor(v.color);
      v.text.split('\n').forEach((line, i) => ctx.fillText(line, 0, i * size * 1.2));
      ctx.restore();
    } else {
      ctx.font = Math.max(7, mapStyle.textSize * 0.8) + 'px system-ui';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = cadPaint(v.color, mapStyle.textColor, mapStyle, 'textColor');
      ctx.fillText(v.text, x, y, 100);
    }
  }
}
function draw2d() {
  const layers = renderLayers({
    technical: (model.technical || []).filter((g) => visibleTechnical.has(g.key)),
    showBuilding: $('arch').checked,
    showLabels: $('labels').checked,
    showStands: $('stands').checked,
    layerStyle: { order: layerOrder, opacity: layerOpacity },
  });
  const items = model.booths.map((b) => ({
    b,
    p: b.points.map((q) => project(q)),
  }));
  hit = [];
  for (const { key, alpha, group } of layers) {
    ctx.globalAlpha = alpha;
    if (group) {
      drawTechnicalGroup(group);
      continue;
    }
    if (key === 'arch') {
      ctx.lineWidth = 0.65 * mapStyle.lineWidth;
      for (const [paint, paths] of archGroups(mapStyle)) {
        ctx.beginPath();
        for (const a of paths)
          a.forEach((v, i) => {
            const p = project(v);
            i ? ctx.lineTo(...p) : ctx.moveTo(...p);
          });
        ctx.strokeStyle = paint;
        ctx.stroke();
      }
      continue;
    }
    for (const { b, p } of items) {
      const active = b === selected,
        named = names(b).length > 0,
        styleKey = named ? 'standColor' : 'spaceColor';
      ctx.globalAlpha = alpha * (matches(b) ? 1 : 0.22);
      if (key === 'stands') {
        path(p, true);
        ctx.fillStyle = active
          ? '#147c75'
          : cadNoFill(mapStyle, styleKey)
            ? mapStyle.bgColor
            : mapStyle[styleKey];
        ctx.fill();
        ctx.strokeStyle = active
          ? '#08504b'
          : cadPaint(b.cadOutline, mapStyle.lineColor, mapStyle, 'lineColor');
        ctx.lineWidth = (active ? 2 : 1) * mapStyle.lineWidth;
        ctx.stroke();
        hit.push({ b, p });
      } else {
        const xs = p.map((q) => q[0]),
          ys = p.map((q) => q[1]),
          ww = Math.max(...xs) - Math.min(...xs),
          hh = Math.max(...ys) - Math.min(...ys);
        const numbers = mapStyle.labelDensity === 'numbers';
        if (!active && (ww <= (numbers ? 5 : 13) || hh <= (numbers ? 5 : 8))) continue;
        ctx.font =
          (active ? '700 ' : '600 ') +
          (active
            ? mapStyle.textSize + 1
            : Math.min(mapStyle.textSize, Math.max(numbers ? 6 : 7, ww / 2.5), hh * 0.9)) +
          'px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let label = numbers ? b.code : standLabel(b);
        if (!active && label !== b.code && ctx.measureText(label).width > Math.max(20, ww - 3) * 1.5)
          label = b.code;
        const x = xs.reduce((a, b) => a + b) / xs.length,
          y = ys.reduce((a, b) => a + b) / ys.length;
        ctx.lineWidth = 2;
        ctx.strokeStyle = active && $('stands').checked ? '#147c75' : mapStyle.bgColor;
        ctx.strokeText(label, x, y, Math.max(numbers ? 6 : 16, ww - 2));
        ctx.fillStyle =
          active && $('stands').checked
            ? '#ffffff'
            : cadPaint(
                label === b.code ? b.cadNumber : b.cadName || b.cadNumber,
                mapStyle.textColor,
                mapStyle,
                'textColor'
              );
        ctx.fillText(label, x, y, Math.max(numbers ? 6 : 16, ww - 2));
      }
    }
  }
  ctx.globalAlpha = 1;
}
function technicalFallback(key, style) {
  if (['dwg', 'mono', 'blueprint'].includes(style.palette)) return style.buildingColor;
  return (
    {
      SUSPENSOES: '#704ba6',
      MODULOS3X3: '#657580',
      EXTINÇÃO: '#ab3733',
      CALEIRAS: '#086d91',
      EDIFÍCIO_ARCS: style.buildingColor,
    }[key] || style.buildingColor
  );
}
function cadPaint(source, fallback, style, key) {
  if (style.palette !== 'dwg' || style.overrides?.includes(key) || !source) return fallback;
  if (/^#[0-9a-f]{6}$/i.test(source)) return source;
  if (source !== 'foreground') return fallback;
  const bg = style.bgColor;
  const lum = [1, 3, 5].reduce(
    (n, i, j) => n + parseInt(bg.slice(i, i + 2), 16) * [0.213, 0.715, 0.072][j],
    0
  );
  return lum < 132 ? '#ffffff' : '#000000';
}
function cadNoFill(style, key) {
  return style.palette === 'dwg' && !style.overrides?.includes(key);
}
function archGroups(style) {
  if (architectureGroups) return architectureGroups;
  const out = new Map();
  for (const [i, path] of (model?.architecture || []).entries()) {
    const paint = cadPaint(model.architectureColors?.[i], style.buildingColor, style, 'buildingColor');
    if (!out.has(paint)) out.set(paint, []);
    out.get(paint).push(path);
  }
  return (architectureGroups = out);
}
function standLabel(b) {
  let n = names(b).join(' / ');
  return mapStyle.labelMode === 'name'
    ? n || b.code
    : mapStyle.labelMode === 'both' && n
      ? b.code + ' · ' + n
      : b.code;
}

function cadBounds(points, rotate = (p) => p) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    const [x, y] = rotate(p);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}
function findPavilionOutline(model) {
  // Find the tightest enclosing closed building contour; title blocks and remote details stay out.
  const booths = model.booths.flatMap((b) => b.points),
    r = (p) => p,
    B = cadBounds(booths, r),
    area = (b) => (b.maxX - b.minX) * (b.maxY - b.minY);
  const covered = (p, poly) => {
    if (inside(p, poly)) return true;
    return poly.some((a, i) => {
      const b = poly[(i + 1) % poly.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 1;
    });
  };
  const shells = [];
  for (const p of model.architecture) {
    if (p.length < 4 || p.length > 350 || Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) > 1)
      continue;
    const box = cadBounds(p, r),
      a = area(box);
    if (
      a < area(B) ||
      a > area(B) * 3.2 ||
      box.minX > B.minX + 1 ||
      box.maxX < B.maxX - 1 ||
      box.minY > B.minY + 1 ||
      box.maxY < B.maxY - 1
    )
      continue;
    if (booths.every((q) => covered(q, p))) shells.push([a, p]);
  }
  shells.sort((a, b) => a[0] - b[0]);
  return {
    points: shells.length ? shells[0][1] : booths,
    exact: !!shells.length,
  };
}
function originalLegendColor(c) {
  return typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c) ? c : '#172a38';
}
function matches(b) {
  return (
    fold(title(b) + ' ' + b.code).includes(query) &&
    (!$('sector').value || (b.exhibitors || []).some((e) => e.sector === $('sector').value))
  );
}
function setMode(m) {
  view = m;
  $('mode2').setAttribute('aria-pressed', m === '2d');
  $('mode3').setAttribute('aria-pressed', m === '3d');
  $('mode2').classList.toggle('active', m === '2d');
  $('mode3').classList.toggle('active', m === '3d');
  requestDraw();
}
function requestDraw() {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
}
function project(p, z = 0) {
  let dx = p[0] - center[0],
    dy = -(p[1] - center[1]),
    a = Math.cos(angle),
    b = Math.sin(angle),
    x = dx * a - dy * b,
    y = dx * b + dy * a;
  let tilt = view === '3d' ? 0.72 : 1;
  return [
    cvs.clientWidth / 2 + pan[0] + x * scale * zoom,
    cvs.clientHeight / 2 + pan[1] + (y * tilt - z * (view === '3d' ? 0.7 : 0)) * scale * zoom,
  ];
}
function darken(hex) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.76)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}
function path(pts, close = false) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  if (close) ctx.closePath();
}
let lastViewport = null;
function draw() {
  if (!model || !cvs.clientWidth || !cvs.clientHeight) return;
  let w = cvs.clientWidth,
    h = cvs.clientHeight,
    d = Math.min(devicePixelRatio || 1, 2);
  if (cvs.width !== Math.round(w * d) || cvs.height !== Math.round(h * d)) {
    cvs.width = Math.round(w * d);
    cvs.height = Math.round(h * d);
  }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const c = Math.abs(Math.cos(model.initialAngle)),
    s = Math.abs(Math.sin(model.initialAngle));
  const wide = model.extent[0] * c + model.extent[1] * s,
    tall = model.extent[1] * c + model.extent[0] * s;
  scale = Math.min(Math.max(1, w - 45) / wide, Math.max(1, h - 45) / (tall * (view === '3d' ? 0.72 : 1)));
  // Keep the same world point under the centre when an embed is resized or rotated.
  if (
    lastViewport?.model === model &&
    lastViewport.scale > 0 &&
    (lastViewport.width !== w || lastViewport.height !== h || lastViewport.view !== view)
  ) {
    const ratio = scale / lastViewport.scale;
    pan = [
      pan[0] * ratio,
      (pan[1] * ratio * (view === '3d' ? 0.72 : 1)) / (lastViewport.view === '3d' ? 0.72 : 1),
    ];
  }
  lastViewport = { model, scale, width: w, height: h, view };
  if (view === '2d') {
    draw2d();
    return;
  }
  if ($('arch').checked) {
    ctx.lineWidth = 0.65 * mapStyle.lineWidth;
    for (const [paint, paths] of archGroups(mapStyle)) {
      ctx.beginPath();
      for (const a of paths)
        for (let i = 0; i < a.length; i++) {
          let p = project(a[i]);
          i ? ctx.lineTo(...p) : ctx.moveTo(...p);
        }
      ctx.strokeStyle = paint;
      ctx.stroke();
    }
  }
  let items = model.booths
    .map((b) => {
      let base = b.points.map((p) => project(p)),
        top = b.points.map((p) => project(p, view === '3d' ? 1500 : 0));
      return { b, base, top, depth: Math.max(...base.map((p) => p[1])) };
    })
    .sort((a, b) => a.depth - b.depth);
  hit = [];
  for (const { b, base, top } of items) {
    let active = b === selected,
      visible = matches(b),
      named = names(b).length > 0;
    ctx.globalAlpha = visible ? 1 : 0.22;
    if ($('stands').checked && view === '3d') {
      for (let i = 0; i < base.length; i++) {
        let j = (i + 1) % base.length;
        path([base[i], base[j], top[j], top[i]], true);
        ctx.fillStyle = active ? '#14635f' : darken(named ? mapStyle.standColor : mapStyle.spaceColor);
        if (active || !cadNoFill(mapStyle, named ? 'standColor' : 'spaceColor')) ctx.fill();
        ctx.strokeStyle = cadPaint(b.cadOutline, mapStyle.lineColor, mapStyle, 'lineColor');
        ctx.lineWidth = 0.5 * mapStyle.lineWidth;
        ctx.stroke();
      }
    }
    if ($('stands').checked) {
      path(top, true);
      ctx.fillStyle = active ? '#147c75' : named ? mapStyle.standColor : mapStyle.spaceColor;
      if (active || !cadNoFill(mapStyle, named ? 'standColor' : 'spaceColor')) ctx.fill();
      ctx.strokeStyle = active
        ? '#08504b'
        : cadPaint(b.cadOutline, mapStyle.lineColor, mapStyle, 'lineColor');
      ctx.lineWidth = (active ? 2 : 1) * mapStyle.lineWidth;
      ctx.stroke();
      hit.push({ b, p: top });
    }
    if ($('labels').checked || active) {
      let x = top.reduce((n, p) => n + p[0], 0) / top.length,
        y = top.reduce((n, p) => n + p[1], 0) / top.length;
      let width = Math.max(...top.map((p) => p[0])) - Math.min(...top.map((p) => p[0]));
      if (width > 13 || active) {
        ctx.font = `${active ? mapStyle.textSize + 1 : Math.min(mapStyle.textSize, Math.max(7, width / 2.5))}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let label = standLabel(b);
        if (!active && label !== b.code && ctx.measureText(label).width > Math.max(20, width - 3) * 1.5)
          label = b.code;
        ctx.fillStyle = active
          ? 'white'
          : cadPaint(
              label === b.code ? b.cadNumber : b.cadName || b.cadNumber,
              mapStyle.textColor,
              mapStyle,
              'textColor'
            );
        ctx.fillText(label, x, y, Math.max(20, width - 3));
      }
    }
    ctx.globalAlpha = 1;
  }
}
function setZoom(z, x = 0, y = 0) {
  const previous = zoom;
  zoom = Math.max(0.4, Math.min(18, z));
  pan = [x + ((pan[0] - x) * zoom) / previous, y + ((pan[1] - y) * zoom) / previous];
  requestDraw();
}
$('mode2').onclick = () => setMode('2d');
$('mode3').onclick = () => setMode('3d');
$('rotL').onclick = () => {
  angle -= Math.PI / 12;
  requestDraw();
};
$('rotR').onclick = () => {
  angle += Math.PI / 12;
  requestDraw();
};
$('zoomIn').onclick = () => setZoom(zoom * 1.25);
$('zoomOut').onclick = () => setZoom(zoom / 1.25);
$('reset').onclick = () => {
  angle = model.initialAngle;
  zoom = 1;
  pan = [0, 0];
  requestDraw();
};
$('search').oninput = (e) => {
  query = fold(e.target.value.trim());
  renderList();
  requestDraw();
};
$('sector').onchange = () => {
  renderList();
  requestDraw();
};
new ResizeObserver(requestDraw).observe(cvs);
cvs.onwheel = (e) => {
  e.preventDefault();
  setZoom(
    zoom * Math.exp(-e.deltaY * 0.0015),
    e.offsetX - cvs.clientWidth / 2,
    e.offsetY - cvs.clientHeight / 2
  );
};
function inside(p, a) {
  let hit = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    let [x, y] = a[i],
      [u, v] = a[j];
    if (y > p[1] !== v > p[1] && p[0] < ((u - x) * (p[1] - y)) / (v - y) + x) hit = !hit;
  }
  return hit;
}
cvs.onpointerdown = (e) => {
  cvs.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  drag = { x: e.clientX, y: e.clientY, moved: false };
  if (pointers.size === 2) {
    let [a, b] = [...pointers.values()];
    pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
    drag.moved = true;
  }
};
cvs.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) return;
  let old = pointers.get(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    let [a, b] = [...pointers.values()],
      d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch > 0) {
      const r = cvs.getBoundingClientRect();
      setZoom((zoom * d) / pinch, (a[0] + b[0] - r.width) / 2 - r.x, (a[1] + b[1] - r.height) / 2 - r.y);
    }
    pinch = d;
    drag.moved = true;
  } else if (drag) {
    let dx = e.clientX - old[0],
      dy = e.clientY - old[1];
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
    if (e.shiftKey) angle += dx * 0.009;
    else {
      pan[0] += dx;
      pan[1] += dy;
    }
    requestDraw();
  }
};
cvs.onpointerup = (e) => {
  let rect = cvs.getBoundingClientRect();
  if (drag && !drag.moved && pointers.size === 1) {
    let p = [e.clientX - rect.x, e.clientY - rect.y],
      h = [...hit].reverse().find((h) => inside(p, h.p));
    if (h) select(h.b, false);
  }
  pointers.delete(e.pointerId);
  if (!pointers.size) drag = null;
  pinch = 0;
};
cvs.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  drag = null;
  pinch = 0;
};

function setupBounds() {
  const coords = model.booths.flatMap((b) => b.points);
  if ($('arch').checked && model.pavilion?.exact) coords.push(...model.pavilion.points);
  const a = cadBounds(coords);
  center = [(a.minX + a.maxX) / 2, (a.minY + a.maxY) / 2];
  model.extent = [Math.max(1, a.maxX - a.minX), Math.max(1, a.maxY - a.minY)];
  angle = Number.isFinite(model.angle)
    ? model.angle
    : model.extent[0] > model.extent[1] * 1.18
      ? Math.PI / 2
      : 0;
  model.initialAngle = angle;
  zoom = 1;
  pan = [0, 0];
}
function focusBooth(b) {
  const [x, y] = b.points.reduce(
    ([a, c], [u, v]) => [a + u / b.points.length, c + v / b.points.length],
    [0, 0]
  );
  pan = [0, 0];
  const box = cadBounds(b.points);
  const width = Math.max(1, box.maxX - box.minX),
    height = Math.max(1, box.maxY - box.minY);
  zoom = Math.min(
    12,
    Math.max(1.6, (Math.min(cvs.clientWidth / width, cvs.clientHeight / height) * 0.34) / scale)
  );
  const p = project([x, y], view === '3d' ? 1500 : 0);
  pan = [cvs.clientWidth / 2 - p[0], cvs.clientHeight / 2 - p[1]];
  requestDraw();
}
cvs.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const delta = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] }[ev.key];
  if (delta) {
    pan[0] += delta[0];
    pan[1] += delta[1];
    requestDraw();
  } else if (ev.key === '+' || ev.key === '=') $('zoomIn').click();
  else if (ev.key === '-') $('zoomOut').click();
  else if (ev.key === '0' || ev.key === 'Home') $('reset').click();
  else return;
  ev.preventDefault();
});
