/* Vector-only PDF writer for the reviewed 2D plan. No runtime network calls. */
function makePlanPdf(data, style, settings) {
  const num = (n) => Number(n.toFixed(3)).toString();
  const color = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
  const glyphs = {
    '€': 128,
    '–': 150,
    '—': 151,
    '‘': 145,
    '’': 146,
    '“': 147,
    '”': 148,
    '…': 133,
    '•': 149,
    Ł: 76,
    ł: 108,
  };
  const textHex = (s) =>
    '<' +
    Array.from(String(s ?? ''), (c) =>
      (glyphs[c] ?? (c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 255 ? c.charCodeAt(0) : 63))
        .toString(16)
        .padStart(2, '0')
    ).join('') +
    '>';
  // A4/A3 ISO 216 dimensions, converted from millimetres to PDF points.
  let [W, H] = (settings.paper === 'A3' ? [297, 420] : [210, 297]).map((x) => (x * 72) / 25.4);
  if (settings.orientation === 'landscape') [W, H] = [H, W];
  const M = 30,
    bottom = M + 15,
    top = H - M - 57;
  if (!data.booths.length) throw Error('There are no spaces to export.');
  const world = settings.world || planWorld(data, settings.angle);
  const box = planCrop(world, settings.crop);
  const inline = settings.legendLayout === 'original' ? settings.legend : null;
  const inlineBounds = inline ? legendWorldBounds(inline, world) : null;
  const pageBox = inlineBounds ? mergePlanBounds(box, inlineBounds) : box;
  const planWidth = Math.max(0.001, pageBox.maxX - pageBox.minX),
    planHeight = Math.max(0.001, pageBox.maxY - pageBox.minY);
  const k = Math.min((W - 2 * M - 12) / planWidth, (top - bottom - 12) / planHeight);
  const dw = planWidth * k,
    dh = planHeight * k;
  const X = (W - dw) / 2,
    Y = (top + bottom - dh) / 2;
  const projected = ([x, y]) => [X + (x - pageBox.minX) * k, Y + (y - pageBox.minY) * k];
  const project = (p) => projected(world.rotate(p));
  const shown = data.booths.filter((b) => planIntersects(b.points.map(world.rotate), box));
  const point = (xy) => xy.map(num).join(' ');
  const seq = [];
  const add = (...x) => seq.push(...x);
  function polygon(poly, close) {
    if (poly.length < 2) return false;
    add(point(poly[0]) + ' m', ...poly.slice(1).map((p) => point(p) + ' l'));
    if (close) add('h');
    return true;
  }
  function text(s, x, y, size, fill = '#172a38', font = 'F1', horizontal = 100) {
    add(
      'BT',
      color(fill) + ' rg',
      '/' + font + ' ' + num(size) + ' Tf',
      num(horizontal) + ' Tz',
      point([x, y]) + ' Td',
      textHex(s) + ' Tj',
      'ET'
    );
  }
  const safeName = String(data.event || 'Floor plan').slice(0, 100);
  const titleSize = Math.min(22, (W - 2 * M) / (Math.max(1, safeName.length) * 0.92));
  add('1 J', '1 j');
  text(safeName, M, H - M - 20, titleSize, '#172a38', 'F2');
  text('2D FLOOR PLAN  /  ' + shown.length + ' MAPPED SPACES', M, H - M - 43, 9, '#49616a', 'F2');
  text('Floor Plan Studio  |  From DWG  |  Fitted to page (not a fixed scale)', M, M - 5, 8, '#49616a');
  const roi = projected([box.minX, box.minY]);
  add(
    'q',
    point(roi) + ' ' + num((box.maxX - box.minX) * k) + ' ' + num((box.maxY - box.minY) * k) + ' re',
    'W n',
    color(style.bgColor) + ' rg',
    point([X, Y]) + ' ' + num(dw) + ' ' + num(dh) + ' re',
    'f'
  );
  const states = new Set();
  for (const { key, alpha, group: g } of renderLayers(data)) {
    add('q');
    const state = Math.round(alpha * 100);
    if (state < 100) {
      states.add(state);
      add('/A' + state + ' gs');
    }
    if (key === 'arch') {
      add(num(0.42 * style.lineWidth) + ' w');
      let lastStroke;
      for (const [i, a] of data.architecture.entries())
        if (polygon(a.map(project), false)) {
          const paint = cadPaint(data.architectureColors?.[i], style.buildingColor, style, 'buildingColor');
          if (paint !== lastStroke) add(color(paint) + ' RG');
          lastStroke = paint;
          add('S');
        }
    } else if (key === 'stands') {
      for (const b of shown) {
        const p = b.points.map(project);
        if (!polygon(p, true)) continue;
        add(
          color(
            cadNoFill(style, b.name ? 'standColor' : 'spaceColor')
              ? style.bgColor
              : b.name
                ? style.standColor
                : style.spaceColor
          ) + ' rg',
          color(cadPaint(b.cadOutline, style.lineColor, style, 'lineColor')) + ' RG',
          num(0.68 * style.lineWidth) + ' w',
          'B'
        );
      }
    } else if (key === 'labels') {
      for (const b of shown) {
        const numbers = settings.labelDensity === 'numbers';
        let label = numbers
          ? b.code
          : settings.labelMode === 'name'
            ? b.name || b.code
            : settings.labelMode === 'both' && b.name
              ? b.code + ' · ' + b.name
              : b.code;
        label = String(label || '').slice(0, 90);
        const p = b.points.map(project),
          bx = p.map((x) => x[0]),
          by = p.map((x) => x[1]);
        const w = Math.max(...bx) - Math.min(...bx),
          h = Math.max(...by) - Math.min(...by);
        if (w < (numbers ? 2.8 : 5) || h < (numbers ? 2.8 : 5)) continue;
        const size = Math.max(
          numbers ? 2.7 : 3,
          Math.min(style.textSize * (numbers ? 0.88 : 0.69), h * 0.8, w / (numbers ? 1.6 : 2.05))
        );
        // Keep dense labels legible without placing text over neighbouring stands.
        const short = label.length > Math.max(4, Math.floor(w / (size * 0.34))) ? b.code : label;
        const est = String(short).length * size * 0.6,
          max = Math.max(3, w - 2),
          pct = est > max ? (max / est) * 100 : 100;
        const x = bx.reduce((a, b) => a + b, 0) / p.length - Math.min(max, est) / 2;
        const y = by.reduce((a, b) => a + b, 0) / p.length - size * 0.3;
        text(
          short,
          x,
          y,
          size,
          cadPaint(
            short === b.code ? b.cadNumber : b.cadName || b.cadNumber,
            style.textColor,
            style,
            'textColor'
          ),
          'F2',
          pct
        );
      }
    } else if (g) {
      add(num(0.55 * style.lineWidth) + ' w');
      for (const [i, p] of g.paths.entries())
        if (polygon(p.map(project), false))
          add(
            color(cadPaint(g.pathColors?.[i], technicalFallback(g.key, style), style, 'buildingColor')) +
              ' RG',
            'S'
          );
      for (const l of g.labels) {
        const [x, y] = project(l.point);
        text(
          l.text,
          x,
          y,
          Math.max(4, style.textSize * 0.5),
          cadPaint(l.color, style.textColor, style, 'textColor')
        );
      }
    }
    add('Q');
  }
  add('Q');
  if (inline) {
    const white = legendCorners(inline).map(project);
    if (polygon(white, true)) add('1 1 1 rg', 'f');
    add('.52 w');
    for (const { p, color: c } of inline.paths)
      if (polygon(p.map(project), false)) add(color(originalLegendColor(c)) + ' RG', 'S');
    for (const n of inline.annotations) {
      const xy = project(n.point),
        size = Math.max(2.8, n.height * k * 1.22),
        r = n.rotation - settings.angle,
        cos = Math.cos(r),
        sin = Math.sin(r);
      add('q', num(cos) + ' ' + num(sin) + ' ' + num(-sin) + ' ' + num(cos) + ' ' + point(xy) + ' cm');
      for (const [j, l] of n.text.split('\n').entries())
        text(l, 0, -j * size * 1.18, size, originalLegendColor(n.color));
      add('Q');
    }
  }
  const pages = [seq.join('\n') + '\n'];
  if (settings.legend && settings.legendLayout === 'separate') {
    seq.length = 0;
    const { box, paths, annotations } = settings.legend;
    const scale = Math.min((W - 2 * M) / (box.maxX - box.minX), (H - 2 * M - 95) / (box.maxY - box.minY));
    const dx = (W - (box.maxX - box.minX) * scale) / 2,
      dy = H - M - 75 - (box.maxY - box.minY) * scale;
    const pos = ([x, y]) => [dx + (x - box.minX) * scale, dy + (y - box.minY) * scale];
    text('Original DWG legend', M, H - M - 20, 20, '#172a38', 'F2');
    text(safeName, M, H - M - 41, 9, '#49616a', 'F2');
    add('.55 w');
    for (const { p, color: c } of paths)
      if (polygon(p.map(pos), false)) add(color(originalLegendColor(c)) + ' RG', 'S');
    for (const n of annotations) {
      const xy = pos(n.point),
        size = Math.max(5.5, n.height * scale * 1.22),
        cos = Math.cos(n.rotation),
        sin = Math.sin(n.rotation);
      add('q', num(cos) + ' ' + num(sin) + ' ' + num(-sin) + ' ' + num(cos) + ' ' + point(xy) + ' cm');
      for (const [j, l] of n.text.split('\n').entries())
        text(l, 0, -j * size * 1.18, size, originalLegendColor(n.color));
      add('Q');
    }
    text(
      'Floor Plan Studio  |  Text and supported symbols recovered from the original drawing',
      M,
      M - 5,
      8,
      '#49616a'
    );
    pages.push(seq.join('\n') + '\n');
  }
  if (settings.labels && settings.labelMode !== 'number' && settings.labelDensity !== 'numbers') {
    const exhibitors = shown
      .filter((b) => b.name)
      .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    const rowHeight = 18,
      topRow = H - 105,
      perPage = Math.max(1, Math.floor((topRow - M - 25) / rowHeight));
    for (let start = 0; start < exhibitors.length; start += perPage) {
      seq.length = 0;
      text(safeName, M, H - M - 20, titleSize, '#172a38', 'F2');
      text('EXHIBITOR DIRECTORY', M, H - M - 43, 9, '#49616a', 'F2');
      text('BOOTH', M + 8, topRow + 12, 8, '#49616a', 'F2');
      text('EXHIBITOR', M + 100, topRow + 12, 8, '#49616a', 'F2');
      for (const [i, b] of exhibitors.slice(start, start + perPage).entries()) {
        const y = topRow - i * rowHeight;
        if (i % 2 === 0)
          add(
            '0.964 0.977 0.973 rg',
            point([M, y - 11]) + ' ' + num(W - 2 * M) + ' ' + rowHeight + ' re',
            'f'
          );
        text(b.code, M + 8, y - 5, 9, '#172a38', 'F2');
        const n = String(b.name),
          approx = n.length * 10 * 0.62,
          max = W - 2 * M - 111;
        text(n, M + 100, y - 5, 10, '#172a38', 'F1', Math.min(100, (max / Math.max(1, approx)) * 100));
      }
      text('Floor Plan Studio  |  Exhibitor directory  |  ' + (pages.length + 1), M, M - 5, 8, '#49616a');
      pages.push(seq.join('\n') + '\n');
    }
  }
  const opacityResources = [...states]
    .map((n) => '/A' + n + ' << /Type /ExtGState /ca ' + num(n / 100) + ' /CA ' + num(n / 100) + ' >>')
    .join(' ');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' +
      pages.map((_, i) => 5 + 2 * i + ' 0 R').join(' ') +
      '] /Count ' +
      pages.length +
      ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  for (const [i, stream] of pages.entries()) {
    objs.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        point([W, H]) +
        '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /ExtGState << ' +
        opacityResources +
        ' >> >> /Contents ' +
        (6 + 2 * i) +
        ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream'
    );
  }
  const titleHex =
    '<FEFF' +
    safeName
      .split('')
      .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
      .join('') +
    '>';
  const info = objs.push('<< /Title ' + titleHex + ' /Creator (Floor Plan Studio) >>');
  let out = '%PDF-1.4\n',
    offsets = [0];
  objs.forEach((v, i) => {
    offsets.push(out.length);
    out += i + 1 + ' 0 obj\n' + v + '\nendobj\n';
  });
  const end = out.length;
  out +=
    'xref\n0 ' +
    offsets.length +
    '\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((i) => String(i).padStart(10, '0') + ' 00000 n \n')
      .join('') +
    'trailer\n<< /Size ' +
    offsets.length +
    ' /Root 1 0 R /Info ' +
    info +
    ' 0 R >>\nstartxref\n' +
    end +
    '\n%%EOF\n';
  return out;
}

// Shared world transform for on-screen crop and PDF so their boundaries agree.
function planWorld(data, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    rotate = ([x, y]) => [x * c + y * s, -x * s + y * c];
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  function include(p) {
    const [x, y] = rotate(p);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (const b of data.booths) b.points.forEach(include);
  for (const p of data.architecture) p.forEach(include);
  for (const g of data.technical || []) {
    for (const p of g.paths) p.forEach(include);
    for (const l of g.labels) include(l.point);
  }
  return { rotate, minX, minY, maxX, maxY };
}
function planCrop(w, rect = [0, 0, 1, 1]) {
  const [x, y, a, b] = rect,
    W = w.maxX - w.minX,
    H = w.maxY - w.minY;
  return {
    minX: w.minX + x * W,
    maxX: w.minX + (x + a) * W,
    minY: w.maxY - (y + b) * H,
    maxY: w.maxY - y * H,
  };
}
function planIntersects(p, box) {
  // Clip polygon to the rectangle before including it in the PDF directory.
  let out = p;
  for (const [axis, edge, sign] of [
    [0, box.minX, 1],
    [0, box.maxX, -1],
    [1, box.minY, 1],
    [1, box.maxY, -1],
  ]) {
    const inside = (v) => (v[axis] - edge) * sign >= 0;
    let input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[i],
        b = input[(i + 1) % input.length],
        u = inside(a),
        v = inside(b);
      if (u) out.push(a);
      if (u !== v) {
        const t = (edge - a[axis]) / (b[axis] - a[axis]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return (
    out.length >= 3 &&
    Math.abs(
      out.reduce((n, [x, y], i) => {
        const [u, v] = out[(i + 1) % out.length];
        return n + x * v - u * y;
      }, 0)
    ) > 0.001
  );
}

function legendCorners(legend) {
  const b = legend.box;
  return [
    [b.minX, b.minY],
    [b.maxX, b.minY],
    [b.maxX, b.maxY],
    [b.minX, b.maxY],
  ];
}
function legendWorldBounds(legend, world) {
  return cadBounds(legendCorners(legend), world.rotate);
}
function mergePlanBounds(a, b) {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}
