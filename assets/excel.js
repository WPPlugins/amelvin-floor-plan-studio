// Read Momentus Booth EVP XLSX locally; select only public-profile fields.
async function enrichXlsx(ab, model) {
  const b = new Uint8Array(ab),
    v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 15e6) throw Error('Excel exceeds 15 MB');
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error('Invalid XLSX ZIP');
  let p = v.getUint32(end + 16, true),
    count = v.getUint16(end + 10, true),
    entries = new Map();
  if (count > 1000) throw Error('Too many ZIP entries');
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw Error('Invalid ZIP entry');
    let method = v.getUint16(p + 10, true),
      len = v.getUint32(p + 20, true),
      size = v.getUint32(p + 24, true),
      n = v.getUint16(p + 28, true),
      x = v.getUint16(p + 30, true),
      c = v.getUint16(p + 32, true),
      off = v.getUint32(p + 42, true),
      name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
    entries.set(name, { method, len, size, off });
    p += 46 + n + x + c;
  }
  async function xml(name) {
    let e = entries.get(name);
    if (!e) return null;
    if (e.size > 25e6 || e.off + 30 > b.length || v.getUint32(e.off, true) !== 0x04034b50)
      throw Error('ZIP entry limit');
    let start = e.off + 30 + v.getUint16(e.off + 26, true) + v.getUint16(e.off + 28, true),
      data = b.slice(start, start + e.len);
    if (start + e.len > b.length) throw Error('Truncated ZIP');
    if (e.method === 8) {
      let reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),
        chunks = [],
        size = 0;
      while (true) {
        let r = await reader.read();
        if (r.done) break;
        size += r.value.length;
        if (size > 25e6) {
          await reader.cancel();
          throw Error('ZIP expanded size limit');
        }
        chunks.push(r.value);
      }
      data = new Uint8Array(await new Blob(chunks).arrayBuffer());
    } else if (e.method !== 0) throw Error('Unsupported ZIP compression');
    if (data.length !== e.size) throw Error('ZIP size mismatch');
    let doc = new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Invalid workbook XML');
    return doc;
  }
  const ss = await xml('xl/sharedStrings.xml'),
    strings = ss
      ? Array.from(ss.getElementsByTagNameNS('*', 'si'), (si) =>
          Array.from(si.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join('')
        )
      : [];
  const sheet = await xml('xl/worksheets/sheet1.xml');
  if (!sheet) throw Error('Momentus worksheet not found');
  const rows = Array.from(sheet.getElementsByTagNameNS('*', 'row'), (r) => {
    let o = {};
    for (const c of r.getElementsByTagNameNS('*', 'c')) {
      let key = c.getAttribute('r').replace(/\d/g, ''),
        t = c.getAttribute('t'),
        value = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      o[key] =
        t === 's'
          ? (strings[+value] ?? '')
          : t === 'inlineStr'
            ? (c.getElementsByTagNameNS('*', 't')[0]?.textContent ?? '')
            : value;
    }
    return o;
  });
  let hi = rows.findIndex(
    (r) => Object.values(r).includes('Booth') && Object.values(r).includes('Exhibitor - Booth Order')
  );
  if (hi < 0) throw Error('Expected Booth EVP headers not found');
  let headers = Object.fromEntries(Object.entries(rows[hi]).map(([a, b]) => [b, a])),
    field = (r, k) => String(r[headers[k]] ?? '').trim();
  let data = rows.slice(hi + 1).filter((r) => field(r, 'Booth')),
    events = new Set(data.map((r) => field(r, 'Event ID - Booth Event')).filter(Boolean));
  if (events.size > 1) throw Error('Multiple event IDs in workbook: import one event at a time');
  let warnings = [],
    match = 0,
    dimensions = 0,
    excluded = 0;
  for (let b of model.booths) {
    let records = data.filter((r) => field(r, 'Booth').toUpperCase() === b.code.toUpperCase());
    if (!records.length) {
      warnings.push('No Excel record for ' + b.code);
      b.exhibitors = [];
      b.status = 'Not verified';
      continue;
    }
    match++;
    let eligible = records.filter(
      (r) =>
        field(r, 'Exhibitor Status - Exhibitor').toLowerCase() === 'confirmado' &&
        field(r, 'Show Banner').toLowerCase() === 'yes' &&
        field(r, 'Exhibitor - Booth Order')
    );
    b.exhibitors = [
      ...new Map(
        eligible.map((r) => {
          let name = field(r, 'Exhibitor - Booth Order'),
            sector = field(r, 'Market Segment - Exhibitor');
          return [name, { name, sector }];
        })
      ).values(),
    ];
    b.status = b.exhibitors.length ? 'Confirmed / show banner' : 'No confirmed public exhibitor';
    if (b.name && !b.exhibitors.length) excluded++;
    let vals = records.map((r) => [
      field(r, 'Gross Area'),
      field(r, 'Gross Length'),
      field(r, 'Gross Width'),
    ]);
    let edges = b.points.map(([x, y], i) => {
      let [u, v] = b.points[(i + 1) % b.points.length];
      return Math.hypot(u - x, v - y) / 1000;
    });
    let actual = [Math.min(...edges), Math.max(...edges)];
    if (
      vals.every(
        ([a, l, w]) =>
          a !== '' &&
          l !== '' &&
          w !== '' &&
          Math.abs(Number(a) - b.area) < 0.01 &&
          Math.abs(Math.min(+l, +w) - actual[0]) < 0.01 &&
          Math.abs(Math.max(+l, +w) - actual[1]) < 0.01
      )
    )
      dimensions++;
    else warnings.push('Dimension or area difference: ' + b.code);
  }
  model.warnings.push(...warnings);
  model.enrichment = { matched: match, dimensions, excluded, eventId: [...events][0] || null };
  return model;
}
