// Restricted AC1032 Momentus reader. No external dependencies. Fail closed on ambiguous booth geometry.
function reconstruct(ab) {
  const b = new Uint8Array(ab),
    v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    fail = (m) => {
      throw Error(m);
    };
  if (b.length > 15e6 || new TextDecoder().decode(b.slice(0, 6)) !== 'AC1032')
    fail('Only AutoCAD 2018+ AC1032 exports up to 15 MB are supported in this pilot.');
  function unzip(s) {
    let p = 0,
      o = [],
      read = () => {
        if (p >= s.length) fail('Truncated page');
        return s[p++];
      },
      len = (a, m, e) => {
        let n = a & m;
        if (!n) {
          let t = read();
          while (!t) {
            n += 255;
            t = read();
          }
          n += m + t;
        }
        return n + e;
      },
      lit = (n) => {
        if (p + n > s.length || o.length + n > 2e6) fail('Page bounds');
        for (let i = 0; i < n; i++) o.push(read());
        return read();
      };
    let a = read();
    if (a < 16) a = lit(len(a, 15, 3));
    while (a !== 17) {
      let n, d;
      if (a >= 64) {
        n = (a >> 4) - 1;
        d = ((a >> 2) & 3) + (read() << 2) + 1;
      } else if (a >= 32) {
        n = len(a, 31, 2);
        a = read();
        d = (a >> 2) + (read() << 6) + 1;
      } else if (a >= 16) {
        n = len(a, 7, 2);
        let h = (a & 8) << 11;
        a = read();
        d = h + (a >> 2) + (read() << 6) + 16384;
      } else fail('Bad compression');
      if (d < 1 || d > o.length || o.length + n > 2e6) fail('Bad page offset');
      for (let i = 0; i < n; i++) o.push(o[o.length - d]);
      let k = a & 3;
      if (!k) {
        a = read();
        if (a < 16) k = len(a, 15, 3);
      }
      if (k) a = lit(k);
    }
    return Uint8Array.from(o);
  }
  let groups = [],
    g = [],
    total = 0;
  for (let i = 256; i + 32 < b.length; i++) {
    if ((v.getUint32(i, true) ^ 0x4164536b ^ i) >>> 0 !== 0x4163043b) continue;
    let a = Array.from({ length: 8 }, (_, j) => (v.getUint32(i + j * 4, true) ^ 0x4164536b ^ i) >>> 0);
    if (!a[2] || a[2] > b.length - i - 32 || a[3] > 2e6) continue;
    try {
      let d = unzip(b.subarray(i + 32, i + 32 + a[2]));
      total += d.length;
      if (total > 64e6) fail('Expanded file limit');
      if (!g.length || a[4] === 0 || g.at(-1).off + g.at(-1).data.length !== a[4]) {
        g = [];
        groups.push(g);
      }
      g.push({ off: a[4], data: d });
      i += 31 + a[2];
    } catch (e) {
      if (total > 64e6) throw e;
    }
  }
  const join = (g) => {
    let a = new Uint8Array(g.reduce((n, x) => n + x.data.length, 0)),
      p = 0;
    for (const x of g) {
      a.set(x.data, p);
      p += x.data.length;
    }
    return a;
  };
  let obj = join(groups.sort((a, b) => b.length - a.length)[0] || []);
  if (!obj.length) fail('Object section not found');
  function mc(a, p, signed = false) {
    let n = 0,
      f = 1;
    for (let j = 0; j < 7; j++) {
      if (p >= a.length) fail('Map bounds');
      let x = a[p++];
      if (x & 128) {
        n += (x & 127) * f;
        f *= 128;
      } else return [signed && x & 64 ? -(n + (x & 63) * f) : n + x * f, p];
    }
    fail('Invalid modular integer');
  }
  class Bits {
    constructor(d, p = 0) {
      this.d = d;
      this.p = p;
    }
    read(n) {
      if (this.p < 0 || this.p + n > this.d.length * 8) fail('Bit bounds');
      let x = 0;
      while (n--) {
        x = x * 2 + ((this.d[this.p >> 3] >> (7 - (this.p & 7))) & 1);
        this.p++;
      }
      return x;
    }
    bytes(n) {
      if (n < 0 || n > this.d.length) fail('Byte bounds');
      return Uint8Array.from({ length: n }, () => this.read(8));
    }
    u() {
      return this.read(8);
    }
    rs() {
      return this.u() + this.u() * 256;
    }
    rl() {
      return this.rs() + this.rs() * 65536;
    }
    rd() {
      let a = this.bytes(8);
      return new DataView(a.buffer).getFloat64(0, true);
    }
    bs() {
      let t = this.read(2);
      return t === 0 ? this.rs() : t === 1 ? this.u() : t === 2 ? 0 : 256;
    }
    bl() {
      let t = this.read(2);
      return t === 0 ? this.rl() : t === 1 ? this.u() : t === 2 ? 0 : 256;
    }
    bd() {
      let t = this.read(2);
      return t === 0 ? this.rd() : t === 1 ? 1 : t === 2 ? 0 : NaN;
    }
    h() {
      let c = this.read(4),
        n = this.read(4),
        x = 0;
      while (n--) x = x * 256 + this.u();
      return [c, x];
    }
    bot() {
      let t = this.read(2);
      return t === 0 ? this.u() : t === 1 ? this.u() + 496 : this.rs();
    }
  }
  function map(a) {
    let p = 0,
      all = [];
    while (p + 2 < a.length) {
      let s = a[p] * 256 + a[p + 1];
      if (s === 2) break;
      if (s < 3 || s > 2040 || p + s > a.length) fail('Map page');
      let end = p + s,
        h = 0,
        o = 0;
      p += 2;
      while (p < end) {
        let dh, doff;
        [dh, p] = mc(a, p);
        [doff, p] = mc(a, p, true);
        h += dh;
        o += doff;
        if (o < 0 || o + 3 > obj.length) fail('Object address');
        let n = obj[o] + obj[o + 1] * 256,
          q = o + 2;
        if (n & 32768) {
          n = (n & 32767) + (obj[q] + obj[q + 1] * 256) * 32768;
          q += 2;
        }
        let hs;
        [hs, q] = mc(obj, q);
        if (n < 2 || q + n > obj.length || hs > n * 8) fail('Object size');
        let d = obj.subarray(q, q + n),
          r = new Bits(d),
          type = r.bot();
        all.push({ h, d, type, start: r.p, end: n * 8 - hs });
        if (all.length > 250000) fail('Object limit');
      }
      p = end + 2;
    }
    return all;
  }
  function strings(x) {
    try {
      let r = new Bits(x.d, x.end - 1);
      if (!r.read(1)) return [];
      r = new Bits(x.d, x.end - 17);
      let n = r.rs(),
        tail = x.end - 17;
      if (n & 32768) {
        r = new Bits(x.d, x.end - 33);
        n = (n & 32767) + (r.rs() << 15);
        tail -= 16;
      }
      r = new Bits(x.d, tail - n);
      let ss = [];
      while (r.p < tail) {
        let l = r.bs();
        ss.push(new TextDecoder('utf-16le', { fatal: true }).decode(r.bytes(l * 2)));
      }
      return r.p === tail ? ss : [];
    } catch {
      return [];
    }
  }
  let all = [],
    layers = {};
  for (const group of groups.slice(1)) {
    try {
      let a = map(join(group)),
        l = {};
      for (const x of a)
        if (x.type === 51) {
          let s = strings(x)[0];
          if (s) l[x.h] = s;
        }
      if (Object.values(l).includes('BOOTHLAYER') && Object.values(l).includes('BOOTH_NUMBER')) {
        all = a;
        layers = l;
        break;
      }
    } catch {}
  }
  if (!all.length) fail('Momentus booth layers or object map not found.');
  // CAD colors are presentation metadata only; unsupported color records never reject geometry.
  // AC1032 CMC layer records and ENC entity colors. ACI 7 is adaptive foreground.
  const rgbHex = (n) => '#' + (n & 0xffffff).toString(16).padStart(6, '0');
  function aci(i) {
    const first = [
      null,
      '#ff0000',
      '#ffff00',
      '#00ff00',
      '#00ffff',
      '#0000ff',
      '#ff00ff',
      'foreground',
      '#808080',
      '#c0c0c0',
    ];
    if (i < 10) return first[i] || null;
    if (i >= 250) return ['#333333', '#505050', '#696969', '#828282', '#bebebe', '#ffffff'][i - 250] || null;
    // ACI color families: 24 hues, paired saturation at five value levels.
    const hue = Math.floor((i - 10) / 10) / 4,
      entry = (i - 10) % 10,
      v = [255, 165, 127, 76, 38][entry >> 1],
      sat = entry % 2 ? 0.5 : 1;
    const n = Math.floor(hue),
      f = hue - n,
      lo = v * (1 - sat),
      r = v * (1 - sat * f),
      t = v * (1 - sat * (1 - f));
    const channels = [
      [v, t, lo],
      [r, v, lo],
      [lo, v, t],
      [lo, r, v],
      [t, lo, v],
      [v, lo, r],
    ][n];
    return '#' + channels.map((x) => Math.floor(x).toString(16).padStart(2, '0')).join('');
  }
  const colorsByLayer = {};
  for (const x of all) {
    if (x.type !== 51 || !layers[x.h]) continue;
    try {
      const r = new Bits(x.d, x.start);
      if (r.h()[1] !== x.h) continue;
      let n = r.bs();
      while (n) {
        r.h();
        r.bytes(n);
        n = r.bs();
      }
      const reactors = r.bl();
      if (reactors > 10000) continue;
      r.read(1);
      r.read(1); // extension dictionary and data-store indicators
      const xref = r.bs(),
        state = r.bs(),
        index = r.bs(),
        rgb = r.bl(),
        flags = r.u();
      if (![0, 256].includes(xref) || state > 1023 || flags > 3 || r.p >= x.end) continue;
      const method = rgb >>> 24;
      colorsByLayer[x.h] =
        method === 0xc2
          ? rgbHex(rgb)
          : method === 0xc3
            ? aci(index > 0 && index < 256 ? index : rgb & 255)
            : null;
    } catch {}
  }
  function entityColor(raw, rgb, layer) {
    if (raw & 0x4000) return colorsByLayer[layer] || null; // unsupported color-book reference
    if (raw & 0x8000) return rgb === null ? null : rgbHex(rgb);
    const i = raw & 511;
    return i > 0 && i < 256 ? aci(i) : colorsByLayer[layer] || null;
  }
  function common(x) {
    let r = new Bits(x.d, x.start);
    if (r.h()[1] !== x.h) fail('Handle mismatch');
    let n = r.bs();
    while (n) {
      r.h();
      r.bytes(n);
      n = r.bs();
    }
    if (r.read(1)) fail('Unsupported preview');
    let mode = r.read(2);
    n = r.bl();
    if (n > 10000) fail('Reactor limit');
    let xd = r.read(1);
    r.read(1);
    const raw = r.bs();
    let f = raw >> 8,
      rgb = null;
    if (f & 128 && !(f & 64)) rgb = r.bl();
    if (f & 32) r.bl();
    r.bd();
    r.read(2);
    r.read(2);
    r.read(2);
    r.u();
    r.read(3);
    r.bs();
    r.u();
    let hr = new Bits(x.d, x.end);
    if (!mode) hr.h();
    while (n--) hr.h();
    if (!xd) hr.h();
    if (f & 64) hr.h();
    let [c, l] = hr.h();
    if (c !== 5) fail('Unsupported layer handle');
    return [r, layers[l], mode, entityColor(raw, rgb, l)];
  }
  function dd(r, v) {
    let c = r.read(2);
    if (!c) return v;
    if (c === 3) return r.rd();
    let a = new ArrayBuffer(8),
      d = new DataView(a);
    d.setFloat64(0, v, true);
    for (const i of c === 1 ? [0, 1, 2, 3] : [4, 5, 0, 1, 2, 3]) d.setUint8(i, r.u());
    return d.getFloat64(0, true);
  }
  function poly(r, x) {
    let f = r.bs();
    if (f & 4) r.bd();
    if (f & 8) r.bd();
    if (f & 2) r.bd();
    if (f & 1) {
      let e = [r.bd(), r.bd(), r.bd()];
      if (e.some((v, i) => Math.abs(v - [0, 0, 1][i]) > 1e-8)) fail('Non-planar polygon');
    }
    let n = r.bl();
    if (n < 2 || n > 10000) fail('Vertex limit');
    let nb = f & 16 ? r.bl() : 0,
      ni = f & 1024 ? r.bl() : 0,
      nw = f & 32 ? r.bl() : 0;
    if (Math.max(nb, ni, nw) > 10000) fail('Attribute limit');
    let p = [[r.rd(), r.rd()]];
    for (let i = 1; i < n; i++) p.push([dd(r, p[i - 1][0]), dd(r, p[i - 1][1])]);
    let curved = false;
    while (nb--) if (Math.abs(r.bd()) > 1e-10) curved = true;
    while (ni--) r.bl();
    while (nw--) {
      r.bd();
      r.bd();
    }
    if (r.p !== x.end - 1 || p.flat().some((v) => !Number.isFinite(v))) fail('Polygon decode mismatch');
    return { p, closed: !!(f & 512), curved };
  }
  const techLabels = {
    SUSPENSOES: 'Rigging',
    MODULOS3X3: '3 × 3 modules',
    EXTINÇÃO: 'Fire safety',
    CALEIRAS: 'Gutters',
    BOOTH_AREA: 'Stand areas',
    BOOTH_DIMENSION: 'Stand dimensions',
    EDIFÍCIO_ARCS: 'Building arcs and circles',
  };
  const technical = {};
  const layerData = (key) =>
    technical[key] ||
    (technical[key] = { key, label: techLabels[key], paths: [], pathColors: [], labels: [] });
  function arcPath(r, x) {
    const cx = r.bd(),
      cy = r.bd(),
      cz = r.bd(),
      rad = r.bd();
    const thickness = r.read(1) ? 0 : r.bd();
    const normal = r.read(1) ? [0, 0, 1] : [r.bd(), r.bd(), r.bd()];
    let start = x.type === 17 ? r.bd() : 0,
      end = x.type === 17 ? r.bd() : 2 * Math.PI;
    if (
      r.p !== x.end - 1 ||
      ![cx, cy, cz, rad, start, end, thickness, ...normal].every(Number.isFinite) ||
      rad <= 0 ||
      rad > 1e8 ||
      normal.some((v, i) => Math.abs(v - [0, 0, 1][i]) > 1e-8)
    )
      return null;
    let da = end - start;
    if (da < 0) da += 2 * Math.PI;
    if (da <= 0 || da > 2 * Math.PI + 0.00001) return null;
    const n = Math.min(64, Math.max(4, Math.ceil(da / (Math.PI / 24))));
    return Array.from({ length: n + 1 }, (_, i) => [
      cx + rad * Math.cos(start + (da * i) / n),
      cy + rad * Math.sin(start + (da * i) / n),
    ]);
  }
  const noteLayers = new Set([
    'EDIFÍCIO',
    'DRAWINGLAYER',
    'SUSPENSOES',
    'MODULOS3X3',
    'EXTINÇÃO',
    'CALEIRAS',
  ]);
  function cleanNote(t) {
    return t
      .replace(/\\P/g, '\n')
      .replace(/\\[AaCcFfHhQqTtWw][^;]{0,80};/g, '')
      .replace(/[{}]/g, '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .trim()
      .slice(0, 600);
  }
  function readNote(r, x, l, color) {
    let point,
      height,
      rotation = 0;
    if (x.type === 1) {
      const f = r.u();
      if (!(f & 1)) r.rd();
      point = [r.rd(), r.rd()];
      let align = point;
      if (!(f & 2)) align = [dd(r, point[0]), dd(r, point[1])];
      const norm = r.read(1) ? [0, 0, 1] : [r.bd(), r.bd(), r.bd()];
      if (norm.some((n, i) => Math.abs(n - [0, 0, 1][i]) > 0.001)) return null;
      if (!r.read(1)) r.bd();
      if (!(f & 4)) r.rd();
      if (!(f & 8)) rotation = r.rd();
      height = r.rd();
      if (!(f & 16)) r.rd();
      if (!(f & 32)) r.bs();
      const h = f & 64 ? 0 : r.bs(),
        v = f & 128 ? 0 : r.bs();
      if (h || v) point = align;
    } else if (x.type === 44) {
      point = [r.bd(), r.bd()];
      r.bd();
      const norm = [r.bd(), r.bd(), r.bd()],
        axis = [r.bd(), r.bd(), r.bd()];
      if (norm.some((n, i) => Math.abs(n - [0, 0, 1][i]) > 0.001)) return null;
      r.bd();
      r.bd();
      height = r.bd();
      rotation = Math.atan2(axis[1], axis[0]);
    } else return null;
    const text = cleanNote(strings(x)[0] || '');
    if (
      !text ||
      ![...point, height, rotation].every(Number.isFinite) ||
      height <= 0 ||
      height > 1e5 ||
      r.p >= x.end
    )
      return null;
    return { point, text, height, rotation, color, layer: l };
  }
  let polygons = [],
    polyColors = new Map(),
    labels = [],
    names = [],
    architecture = [],
    architectureColors = [],
    annotations = [],
    warnings = [],
    skipped = 0;
  for (const x of all) {
    if (![1, 17, 18, 44, 77].includes(x.type)) continue;
    let layer;
    try {
      let [r, l, mode, color] = common(x);
      layer = l;
      if (mode === 0) continue;
      if ((x.type === 1 || x.type === 44) && noteLayers.has(l)) {
        const note = readNote(r, x, l, color);
        if (note && annotations.length < 2500) annotations.push(note);
        continue;
      }
      if ((x.type === 17 || x.type === 18) && (l === 'EDIFÍCIO' || Object.hasOwn(techLabels, l))) {
        const path = arcPath(r, x);
        if (path) {
          const g = layerData(l === 'EDIFÍCIO' ? 'EDIFÍCIO_ARCS' : l);
          g.paths.push(path);
          g.pathColors.push(color);
        }
      } else if (x.type === 77 && Object.hasOwn(techLabels, l)) {
        const a = poly(r, x);
        if (!a.curved) {
          const g = layerData(l);
          g.paths.push(a.closed ? [...a.p, a.p[0]] : a.p);
          g.pathColors.push(color);
        }
      } else if (x.type === 1 && (l === 'BOOTH_AREA' || l === 'BOOTH_DIMENSION')) {
        const f = r.u();
        if (!(f & 1)) r.rd();
        let p = [r.rd(), r.rd()];
        if (!(f & 2)) p = [dd(r, p[0]), dd(r, p[1])];
        const t = strings(x)[0];
        if (t && p.every(Number.isFinite)) layerData(l).labels.push({ point: p, text: t, color });
      } else if (x.type === 77 && ['BOOTHLAYER', 'EDIFÍCIO', 'DRAWINGLAYER'].includes(l)) {
        let a = poly(r, x);
        if (l === 'BOOTHLAYER') {
          if (!a.closed || a.curved || a.p.length < 3) fail('Unsupported booth polygon');
          polygons.push(a.p);
          polyColors.set(a.p, color);
        } else if (!a.curved) {
          architecture.push(a.closed ? [...a.p, a.p[0]] : a.p);
          architectureColors.push(color);
        }
      } else if (x.type === 1 && l === 'BOOTH_NUMBER') {
        let f = r.u();
        if (!(f & 1)) r.rd();
        let p = [r.rd(), r.rd()];
        if (!(f & 2)) p = [dd(r, p[0]), dd(r, p[1])];
        let t = strings(x)[0];
        if (!t) fail('Empty booth label');
        labels.push({ t, p, color });
      } else if (x.type === 44 && l === 'COMPANY_NAME') {
        let p = [r.bd(), r.bd()],
          t = strings(x)[0];
        if (t) names.push({ t: t.replace(/\\P/g, ' ').trim(), p, color });
      }
    } catch (e) {
      if (layer === 'BOOTHLAYER' || layer === 'BOOTH_NUMBER' || layer === 'COMPANY_NAME')
        fail(layer + ': ' + e.message);
      skipped++;
    }
  }
  if (!polygons.length || labels.length !== polygons.length)
    fail('Booth boundary and label counts differ: ' + polygons.length + '/' + labels.length);
  function inside(p, a) {
    let hit = false;
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
      let [x, y] = a[i],
        [u, v] = a[j];
      if (y > p[1] !== v > p[1] && p[0] < ((u - x) * (p[1] - y)) / (v - y) + x) hit = !hit;
    }
    return hit;
  }
  let used = new Set(),
    codes = new Set(),
    booths = [];
  for (const l of labels) {
    let matches = polygons.filter((p) => inside(l.p, p));
    if (matches.length !== 1 || used.has(matches[0]) || codes.has(l.t)) fail('Ambiguous booth ' + l.t);
    let p = matches[0];
    used.add(p);
    codes.add(l.t);
    let records = names.filter((n) => inside(n.p, p)),
      ex = records.map((n) => n.t),
      area =
        Math.abs(
          p.reduce((a, [x, y], i) => {
            let [u, v] = p[(i + 1) % p.length];
            return a + x * v - u * y;
          }, 0)
        ) / 2e6;
    booths.push({
      code: l.t,
      points: p,
      name: [...new Set(ex)].join(' / '),
      area: +area.toFixed(3),
      cadOutline: polyColors.get(p) || null,
      cadNumber: l.color || null,
      cadName: records.find((n) => n.color)?.color || null,
    });
  }
  if (names.some((n) => polygons.filter((p) => inside(n.p, p)).length !== 1))
    warnings.push('Some company labels could not be matched uniquely.');
  const rect = (b) => {
    let xs = b.points.map((p) => p[0]),
      ys = b.points.map((p) => p[1]),
      a = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return b.points.length === 4 && Math.abs(((a[2] - a[0]) * (a[3] - a[1])) / 1e6 - b.area) < 0.002
      ? a
      : null;
  };
  if (booths.length <= 1000)
    for (let i = 0; i < booths.length; i++) {
      let a = rect(booths[i]);
      if (!a) continue;
      for (let j = i + 1; j < booths.length; j++) {
        let b = rect(booths[j]);
        if (!b) continue;
        let overlap =
          (Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
            Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))) /
          1e6;
        if (overlap > 0.001)
          warnings.push(
            'Overlap: ' + booths[i].code + ' / ' + booths[j].code + ' (' + overlap.toFixed(3) + ' m²).'
          );
      }
    }
  if (skipped) warnings.push(skipped + ' unsupported non-booth objects skipped.');
  warnings.push('DWG display names are not confirmation of public publication. Review before sharing.');
  return {
    booths,
    architecture,
    architectureColors,
    technical: Object.values(technical),
    annotations,
    warnings,
    layers: Object.values(layers),
    unit: 'mm (Momentus pilot assumption)',
  };
}
if (typeof module !== 'undefined') module.exports = { reconstruct };
