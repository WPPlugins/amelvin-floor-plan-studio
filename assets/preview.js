/* PDF preview. Independent export switches never change the interactive map. */
(() => {
  const dialog = $('pdfDialog'),
    screen = $('pdfCanvas'),
    pc = screen.getContext('2d');
  const ids = ['cropX', 'cropY', 'cropW', 'cropH'];
  let frame = [0, 0, 1, 1],
    pick = null,
    base = null,
    world = null,
    mapping = null,
    drag = null,
    raf = 0,
    areaMode = 'pavilion',
    zoomBox = null,
    inspecting = false;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  function updateButtons() {
    for (const id of ['makePdf', 'makePng', 'printFrame']) $(id).disabled = !$('pdfApproved').checked;
  }
  function revokeReview() {
    $('pdfApproved').checked = false;
    updateButtons();
  }
  function rectOf(points, rotate) {
    let x = Infinity,
      y = Infinity,
      a = -Infinity,
      b = -Infinity;
    for (const p of points) {
      const [u, v] = rotate(p);
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      x = Math.min(x, u);
      y = Math.min(y, v);
      a = Math.max(a, u);
      b = Math.max(b, v);
    }
    return { minX: x, minY: y, maxX: a, maxY: b };
  }
  function pavilionBox() {
    const { points, exact } = model.pavilion;
    const fit = rectOf(points, world.rotate);
    const pad = (exact ? 0.018 : 0.11) * Math.min(fit.maxX - fit.minX, fit.maxY - fit.minY);
    return { minX: fit.minX - pad, minY: fit.minY - pad, maxX: fit.maxX + pad, maxY: fit.maxY + pad };
  }
  function viewBox() {
    if (!cvs.clientWidth || !cvs.clientHeight || !scale || !zoom || !world) return null;
    const [x, y] = world.rotate(center),
      w = cvs.clientWidth,
      h = cvs.clientHeight,
      k = scale * zoom,
      kY = k * (view === '3d' ? 0.72 : 1);
    return {
      minX: x + (-w / 2 - pan[0]) / k,
      maxX: x + (w / 2 - pan[0]) / k,
      minY: y + (-h / 2 + pan[1]) / kY,
      maxY: y + (h / 2 + pan[1]) / kY,
    };
  }
  function frameFromBox(b) {
    const w = Math.max(0.001, world.maxX - world.minX),
      h = Math.max(0.001, world.maxY - world.minY);
    const ax = clamp((b.minX - world.minX) / w, 0, 1),
      bx = clamp((b.maxX - world.minX) / w, 0, 1);
    const ay = clamp((world.maxY - b.maxY) / h, 0, 1),
      by = clamp((world.maxY - b.minY) / h, 0, 1);
    return bx - ax >= 0.005 && by - ay >= 0.005 ? [ax, ay, bx - ax, by - ay] : null;
  }
  function chooseArea(mode) {
    if (!world) return;
    const next =
      mode === 'pavilion'
        ? frameFromBox(pavilionBox())
        : mode === 'current'
          ? zoomBox && frameFromBox(zoomBox)
          : [0, 0, 1, 1];
    if (!next) {
      $('pdfNote').textContent =
        'No map area in the current view. Pan back to the drawing or choose Pavilion.';
      return;
    }
    frame = next;
    areaMode = mode;
    inspecting = mode === 'current' || legendLayout() === 'original';
    syncInput();
    revokeReview();
    request();
  }
  function panel() {
    $('pdfLayers')
      .querySelectorAll('label')
      .forEach((x) => x.remove());
    const groups = new Map((model.technical || []).map((g) => [g.key, g.label]));
    const fields = layerOrder
      .filter((key) => key !== 'CAD_LEGEND_TEXT')
      .map((key) => [
        key,
        { stands: 'Stand boundaries', arch: 'Building', labels: 'Stand labels' }[key] || groups.get(key),
        ['stands', 'arch', 'labels'].includes(key) ? pick[key] : pick.tech.has(key),
      ]);
    for (const [key, name, checked] of fields) {
      const label = el('label'),
        input = el('input');
      input.type = 'checkbox';
      input.checked = checked;
      input.addEventListener('change', () => {
        if (key === 'arch' || key === 'labels' || key === 'stands') pick[key] = input.checked;
        else if (input.checked) pick.tech.add(key);
        else pick.tech.delete(key);
        rebuild();
        revokeReview();
      });
      const op = layerOpacity[key] ?? 100;
      label.append(input, document.createTextNode(name + (op !== 100 ? ' · ' + op + '%' : '')));
      $('pdfLayers').append(label);
    }
  }
  function inherit() {
    pick = {
      stands: $('stands').checked,
      arch: $('arch').checked,
      labels: $('labels').checked,
      tech: new Set([...visibleTechnical].filter((k) => k !== 'CAD_LEGEND_TEXT')),
    };
    panel();
    rebuild();
  }
  function rebuild() {
    base = exportData(pick);
    request();
  }
  function legendLayout() {
    return model.legend ? $('legendPlacement').value : 'off';
  }
  function paintInlineLegend(c, legend, pp, k) {
    const outside = legendCorners(legend).map(pp);
    const polygon = (points, close) => {
      c.beginPath();
      points.forEach((v, i) => (i ? c.lineTo(...v) : c.moveTo(...v)));
      if (close) c.closePath();
    };
    c.save();
    polygon(outside, true);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 0.8;
    for (const { p, color } of legend.paths) {
      polygon(p.map(pp), false);
      c.strokeStyle = originalLegendColor(color);
      c.stroke();
    }
    for (const n of legend.annotations) {
      const xy = pp(n.point),
        size = Math.max(2.8, n.height * k * 1.22);
      c.save();
      c.translate(...xy);
      c.rotate(angle - n.rotation);
      c.font = size + 'px Arial,sans-serif';
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      c.fillStyle = originalLegendColor(n.color);
      n.text.split('\n').forEach((l, i) => c.fillText(l, 0, i * size * 1.18));
      c.restore();
    }
    c.restore();
  }
  function drawSheet(c, W, H, region, mode, pad = 12) {
    const inline = mode === 'original' ? model.legend : null;
    const output = inline ? mergePlanBounds(region, legendWorldBounds(inline, world)) : region;
    const w = Math.max(0.001, output.maxX - output.minX),
      h = Math.max(0.001, output.maxY - output.minY);
    const k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h),
      dw = k * w,
      dh = k * h,
      left = (W - dw) / 2,
      top = (H - dh) / 2;
    const toCanvas = ([x, y]) => [left + (x - output.minX) * k, top + (output.maxY - y) * k];
    const pp = (p) => toCanvas(world.rotate(p));
    const roi = toCanvas([region.minX, region.maxY]);
    c.save();
    c.beginPath();
    c.rect(...roi, (region.maxX - region.minX) * k, (region.maxY - region.minY) * k);
    c.clip();
    paint(c, W, H, pp);
    c.restore();
    if (inline) paintInlineLegend(c, inline, pp, k);
  }
  function newWorld() {
    // A fixed coordinate frame keeps a crop in the same place while export layers are toggled.
    world = planWorld(
      exportData({
        arch: true,
        labels: true,
        stands: true,
        tech: new Set((model.technical || []).map((g) => g.key)),
      }),
      angle
    );
    zoomBox = viewBox();
  }
  function request() {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  }
  function syncInput() {
    ids.forEach((id, i) => {
      $(id).value = +(frame[i] * 100).toFixed(1);
    });
    for (const [id, m] of [
      ['cropPavilion', 'pavilion'],
      ['cropCurrent', 'current'],
      ['cropReset', 'full'],
    ])
      $(id).setAttribute('aria-pressed', String(areaMode === m));
  }
  function details() {
    if (!world) return;
    const b = planCrop(world, frame),
      selected = base.booths.filter((x) => planIntersects(x.points.map(world.rotate), b)).length;
    const legend = legendLayout(),
      suffix =
        legend === 'original'
          ? ' · legend at original coordinates'
          : legend === 'separate'
            ? ' · legend separate'
            : '';
    $('pdfNote').textContent =
      selected +
      ' mapped spaces · ' +
      { pavilion: 'Pavilion', current: 'Current zoom', full: 'Full drawing', custom: 'Custom area' }[
        areaMode
      ] +
      '. ' +
      $('pdfPaper').value +
      ' ' +
      $('pdfOrientation').value +
      ' · 2D, fitted to page' +
      suffix +
      '.';
  }
  function paint(pc, W, H, pp) {
    function path(poly, end = false) {
      pc.beginPath();
      poly.forEach((p, i) => {
        const a = pp(p);
        i ? pc.lineTo(...a) : pc.moveTo(...a);
      });
      if (end) pc.closePath();
    }
    pc.fillStyle = mapStyle.bgColor;
    pc.fillRect(0, 0, W, H);
    for (const { key, alpha, group: g } of renderLayers(base)) {
      pc.globalAlpha = alpha;
      if (key === 'arch') {
        pc.lineWidth = 0.55 * mapStyle.lineWidth;
        for (const [i, p] of base.architecture.entries()) {
          path(p);
          pc.strokeStyle = cadPaint(
            base.architectureColors?.[i],
            mapStyle.buildingColor,
            mapStyle,
            'buildingColor'
          );
          pc.stroke();
        }
      } else if (key === 'stands') {
        for (const b of base.booths) {
          path(b.points, true);
          const key = b.name ? 'standColor' : 'spaceColor';
          pc.fillStyle = cadNoFill(mapStyle, key) ? mapStyle.bgColor : mapStyle[key];
          pc.fill();
          pc.strokeStyle = cadPaint(b.cadOutline, mapStyle.lineColor, mapStyle, 'lineColor');
          pc.stroke();
        }
      } else if (key === 'labels') {
        for (const b of base.booths) {
          const p = b.points.map(pp),
            xs = p.map((x) => x[0]),
            ys = p.map((x) => x[1]),
            ww = Math.max(...xs) - Math.min(...xs),
            hh = Math.max(...ys) - Math.min(...ys);
          const numbers = $('pdfLabelDensity').value === 'numbers';
          if (ww < (numbers ? 3 : 6) || hh < (numbers ? 3 : 6)) continue;
          const sz = Math.max(
              numbers ? 3 : 4,
              Math.min((numbers ? 1.12 : 0.84) * mapStyle.textSize, hh * 0.8, ww / 1.6)
            ),
            x = xs.reduce((a, b) => a + b) / xs.length,
            y = ys.reduce((a, b) => a + b) / ys.length;
          pc.font = '600 ' + sz + 'px sans-serif';
          pc.textAlign = 'center';
          pc.textBaseline = 'middle';
          const candidate = numbers
            ? b.code
            : mapStyle.labelMode === 'name'
              ? b.name || b.code
              : mapStyle.labelMode === 'both' && b.name
                ? b.code + ' · ' + b.name
                : b.code;
          const label = pc.measureText(candidate).width <= ww ? candidate : b.code;
          pc.fillStyle = cadPaint(
            label === b.code ? b.cadNumber : b.cadName || b.cadNumber,
            mapStyle.textColor,
            mapStyle,
            'textColor'
          );
          pc.fillText(label, x, y, Math.max(numbers ? 3 : 6, ww - 1));
        }
      } else if (g) {
        for (const [i, p] of g.paths.entries()) {
          path(p);
          pc.strokeStyle = cadPaint(
            g.pathColors?.[i],
            technicalFallback(g.key, mapStyle),
            mapStyle,
            'buildingColor'
          );
          pc.stroke();
        }
        pc.font = Math.max(4, mapStyle.textSize * 0.5) + 'px sans-serif';
        pc.textAlign = 'left';
        pc.textBaseline = 'alphabetic';
        for (const l of g.labels) {
          pc.fillStyle = cadPaint(l.color, mapStyle.textColor, mapStyle, 'textColor');
          pc.fillText(l.text, ...pp(l.point), 90);
        }
      }
    }
    pc.globalAlpha = 1;
  }
  function draw() {
    if (!base || !dialog.open) return;
    const inspect = $('inspectArea');
    inspect.textContent = inspecting ? 'Back to overview' : 'Inspect frame';
    inspect.setAttribute('aria-pressed', String(inspecting));
    $('frameHint').textContent = inspecting
      ? 'Showing only the export frame. Return to the overview to draw a different frame.'
      : 'Drag to draw a custom frame, or use the fields below. The gray area is excluded.';
    const W = screen.width,
      H = screen.height;
    if (inspecting) {
      const b = planCrop(world, frame);
      mapping = null;
      pc.fillStyle = '#e7efef';
      pc.fillRect(0, 0, W, H);
      drawSheet(pc, W, H, b, legendLayout());
      details();
      return;
    }
    const w = Math.max(1, world.maxX - world.minX),
      h = Math.max(1, world.maxY - world.minY);
    const k = Math.min((W - 24) / w, (H - 24) / h),
      dw = k * w,
      dh = k * h,
      left = (W - dw) / 2,
      top = (H - dh) / 2;
    mapping = { left, top, dw, dh };
    const pp = (p) => {
      const [x, y] = world.rotate(p);
      return [left + (x - world.minX) * k, top + (world.maxY - y) * k];
    };
    paint(pc, W, H, pp);
    if (legendLayout() === 'original') paintInlineLegend(pc, model.legend, pp, k);
    const [x, y, ww, hh] = frame,
      [L, T, R, B] = [left + dw * x, top + dh * y, left + dw * (x + ww), top + dh * (y + hh)];
    pc.fillStyle = 'rgba(22,36,45,.55)';
    pc.fillRect(0, 0, W, T);
    pc.fillRect(0, B, W, H - B);
    pc.fillRect(0, T, L, B - T);
    pc.fillRect(R, T, W - R, B - T);
    pc.strokeStyle = '#ffffff';
    pc.lineWidth = 3.5;
    pc.strokeRect(L, T, R - L, B - T);
    pc.strokeStyle = '#087a73';
    pc.lineWidth = 1.5;
    pc.setLineDash([6, 3]);
    pc.strokeRect(L, T, R - L, B - T);
    pc.setLineDash([]);
    details();
  }
  function pointer(e) {
    const rect = screen.getBoundingClientRect(),
      m = mapping;
    return [
      clamp((((e.clientX - rect.left) * screen.width) / rect.width - m.left) / m.dw, 0, 1),
      clamp((((e.clientY - rect.top) * screen.height) / rect.height - m.top) / m.dh, 0, 1),
    ];
  }
  screen.addEventListener('pointerdown', (e) => {
    if (!mapping || e.button !== 0) return;
    drag = pointer(e);
    screen.setPointerCapture(e.pointerId);
  });
  function move(e) {
    if (!drag) return;
    const [x, y] = pointer(e);
    let ax = Math.min(x, drag[0]),
      ay = Math.min(y, drag[1]),
      w = Math.abs(x - drag[0]),
      h = Math.abs(y - drag[1]);
    if (w < 0.005 || h < 0.005) return;
    frame = [ax, ay, w, h];
    areaMode = 'custom';
    syncInput();
    revokeReview();
    request();
  }
  screen.addEventListener('pointermove', move);
  screen.addEventListener('pointerup', (e) => {
    move(e);
    drag = null;
  });
  screen.addEventListener('pointercancel', () => {
    drag = null;
  });
  for (const id of ids)
    $(id).addEventListener('change', () => {
      let [x, y, w, h] = ids.map((k, i) => ($(k).value === '' ? frame[i] : Number($(k).value) / 100));
      x = clamp(x, 0, 0.995);
      y = clamp(y, 0, 0.995);
      w = clamp(w, 0.005, 1 - x);
      h = clamp(h, 0.005, 1 - y);
      frame = [x, y, w, h];
      areaMode = 'custom';
      syncInput();
      revokeReview();
      request();
    });
  $('exportPdf').onclick = () => {
    newWorld();
    $('pdfLabelDensity').value = mapStyle.labelDensity;
    $('legendPlacementHelp').textContent =
      'Optional. Put the legend below the pavilion, where it is in the DWG.';
    $('legendPlacement').value = 'off';
    $('includeLegendControl').hidden = !model.legend;
    revokeReview();
    dialog.showModal();
    inherit();
    chooseArea('pavilion');
    $('cropCurrent').disabled = !zoomBox;
  };
  $('closePdf').onclick = () => dialog.close();
  $('cropPavilion').onclick = () => chooseArea('pavilion');
  $('cropCurrent').onclick = () => chooseArea('current');
  $('cropReset').onclick = () => chooseArea('full');
  $('inspectArea').onclick = () => {
    inspecting = !inspecting;
    request();
  };
  $('syncPdfLayers').onclick = () => {
    inherit();
    revokeReview();
  };
  $('pdfApproved').onchange = updateButtons;
  $('legendPlacement').onchange = () => {
    const mode = legendLayout();
    if (mode === 'original') inspecting = true;
    $('legendPlacementHelp').textContent =
      mode === 'original'
        ? 'Keeps the DWG position. With a tight crop, use a separate page to avoid empty space between the detail and legend.'
        : mode === 'separate'
          ? 'Adds a second page to PDF or print, or a panel below the PNG.'
          : 'Optional. Put the legend below the pavilion, where it is in the DWG.';
    revokeReview();
    request();
  };
  $('pdfPaper').onchange = $('pdfOrientation').onchange = () => {
    revokeReview();
    details();
  };
  $('pdfLabelDensity').onchange = () => {
    request();
    revokeReview();
  };
  function filename() {
    return (
      String(base.event || 'floor-plan')
        .normalize('NFC')
        .replace(/[^\p{L}\p{N} _-]/gu, '-')
        .trim()
        .replace(/ +/g, '-') || 'floor-plan'
    );
  }
  function outputCanvas(include = false) {
    const region = planCrop(world, frame);
    const mode = legendLayout(),
      inline = mode === 'original' ? model.legend : null;
    const output = inline ? mergePlanBounds(region, legendWorldBounds(inline, world)) : region;
    const w = output.maxX - output.minX,
      h = output.maxY - output.minY;
    if (!(w > 0 && h > 0)) throw Error('Select an area before exporting.');
    const K = 960 / Math.max(w, h),
      dw = w * K,
      dh = h * K,
      pad = 14;
    const W = Math.ceil(Math.max(100, dw) + pad * 2),
      H = Math.ceil(Math.max(100, dh) + pad * 2),
      c = el('canvas');
    const legend = include && mode === 'separate' ? model.legend : null;
    const L = legend
      ? Math.min(
          720,
          Math.ceil((W * (legend.box.maxY - legend.box.minY)) / (legend.box.maxX - legend.box.minX) + 48)
        )
      : 0;
    const pixelRatio = Math.min(4, Math.sqrt(10000000 / (W * (H + L))));
    c.width = Math.floor(W * pixelRatio);
    c.height = Math.floor((H + L) * pixelRatio);
    const cx = c.getContext('2d');
    cx.scale(pixelRatio, pixelRatio);
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, W, H + L);
    drawSheet(cx, W, H, region, mode, pad);
    if (legend) {
      cx.save();
      cx.translate(0, H);
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, W, L);
      cx.fillStyle = '#172a38';
      cx.font = '700 18px system-ui';
      cx.textAlign = 'left';
      cx.textBaseline = 'top';
      cx.fillText('Original DWG legend', 14, 8);
      cx.translate(0, 28);
      paintLegend(cx, legend, W, L - 28);
      cx.restore();
    }
    return c;
  }
  $('makePdf').onclick = () => {
    if (!$('pdfApproved').checked) return;
    try {
      const paper = $('pdfPaper').value,
        orientation = $('pdfOrientation').value;
      const out = makePlanPdf(base, mapStyle, {
        paper,
        orientation,
        angle,
        crop: frame,
        world,
        labels: base.showLabels,
        labelMode: mapStyle.labelMode,
        labelDensity: $('pdfLabelDensity').value,
        legend: legendLayout() === 'off' ? null : model.legend,
        legendLayout: legendLayout(),
      });
      download(out, filename() + '-' + paper + '-2D.pdf', 'application/pdf');
      $('pdfNote').textContent = 'PDF exported with the selected area and layers.';
    } catch (e) {
      $('pdfNote').textContent = e.message;
    }
  };
  $('makePng').onclick = () => {
    if (!$('pdfApproved').checked) return;
    try {
      const name = filename();
      outputCanvas(true).toBlob((blob) => {
        if (!blob) {
          $('pdfNote').textContent = 'Could not create an image.';
          return;
        }
        download(blob, name + '-2D.png', 'image/png');
        $('pdfNote').textContent = 'PNG saved with the selected area and layers.';
      }, 'image/png');
    } catch (e) {
      $('pdfNote').textContent = e.message;
    }
  };
  $('printFrame').onclick = () => {
    if (!$('pdfApproved').checked) return;
    const popup = window.open('', '_blank');
    if (!popup) {
      $('pdfNote').textContent = 'Allow pop-ups to open the print view, or download the PDF.';
      return;
    }
    try {
      popup.opener = null;
      const p = popup.document;
      p.title = 'Print floor plan';
      const style = p.createElement('style'),
        paper = $('pdfPaper').value,
        orientation = $('pdfOrientation').value;
      style.textContent =
        '@page{size:' +
        paper +
        ' ' +
        orientation +
        ';margin:9mm}body{margin:0;padding:16px;text-align:center;font:14px system-ui} img{display:block;width:100%;height:auto;max-height:' +
        (orientation === 'landscape' ? '88vh' : '91vh') +
        ';object-fit:contain;object-position:center} @media print{body{padding:0}button{display:none}}';
      p.head.append(style);
      const button = p.createElement('button');
      button.textContent = 'Print';
      button.onclick = () => popup.print();
      const img = p.createElement('img');
      img.alt = 'Selected floor plan area';
      p.body.append(button, img);
      const legend = legendLayout() === 'separate' ? model.legend : null;
      const sources = [img];
      if (legend) {
        const c = p.createElement('canvas');
        c.width = 1840;
        c.height = 900;
        paintLegend(c.getContext('2d'), legend, c.width, c.height);
        const li = p.createElement('img');
        li.alt = 'Original drawing legend';
        li.style.breakBefore = 'page';
        li.style.pageBreakBefore = 'always';
        p.body.append(li);
        sources.push(li);
        li.src = c.toDataURL('image/png');
      }
      img.src = outputCanvas().toDataURL('image/png');
      Promise.all(sources.map((it) => it.decode()))
        .then(() => {
          popup.focus();
          popup.print();
        })
        .catch(() => {});
    } catch (e) {
      popup.close();
      $('pdfNote').textContent = e.message;
    }
  };
})();
