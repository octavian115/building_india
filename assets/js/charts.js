/* charts.js: small hand-made SVG charts (no library). Each returns an SVG string sized to w x h pixels. */
'use strict';
const CH = {
  pad: { l: 64, r: 18, t: 18, b: 30 },
  sc(d0, d1, r0, r1) { return v => r0 + (v - d0) / (d1 - d0 || 1) * (r1 - r0); },

  // lines: [{pts:[[x,y]...], color, dash, width, label, area}], marks: [{x,y,label,color}]
  line({ w, h, lines, x0, x1, y0, y1, yfmt = v => v, yticks = 4, xticks, marks = [], band }) {
    const P = this.pad, X = this.sc(x0, x1, P.l, w - P.r), Y = this.sc(y0, y1, h - P.b, P.t);
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">`;
    if (band) s += `<rect x="${P.l}" y="${Y(band[1])}" width="${w - P.l - P.r}" height="${Math.max(0, Y(band[0]) - Y(band[1]))}" fill="${band[2]}" />`;
    for (let i = 0; i <= yticks; i++) { const v = y0 + (y1 - y0) * i / yticks, y = Y(v); s += `<line x1="${P.l}" x2="${w - P.r}" y1="${y}" y2="${y}" stroke="#222"/><text x="${P.l - 8}" y="${y + 4}" text-anchor="end">${yfmt(v)}</text>`; }
    for (const x of (xticks || [x0, x1])) s += `<text x="${X(x)}" y="${h - 8}" text-anchor="middle">${x}</text>`;
    for (const l of lines) {
      const d = l.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
      if (l.area) s += `<path d="${d}L${X(l.pts[l.pts.length - 1][0])} ${h - P.b}L${X(l.pts[0][0])} ${h - P.b}Z" fill="${l.color}" opacity=".12"/>`;
      s += `<path class="ln" d="${d}" fill="none" stroke="${l.color}" stroke-width="${l.width || 2.5}" stroke-linejoin="round" stroke-linecap="round" ${l.dash ? `stroke-dasharray="${l.dash}"` : ''}/>`;
      if (l.label) { const p = l.pts[l.pts.length - 1]; s += `<text class="lbl" x="${Math.min(X(p[0]), w - P.r) - 4}" y="${Y(p[1]) - 10}" text-anchor="end" style="fill:${l.color}">${esc(l.label)}</text>`; }
    }
    for (const m of marks) s += `<circle cx="${X(m.x)}" cy="${Y(m.y)}" r="5" fill="${m.color || '#fff'}" stroke="#000" stroke-width="2"/>` + (m.label ? `<text class="lbl" x="${X(m.x) + (m.left ? -10 : 10)}" y="${Y(m.y) + (m.dy || 4)}" text-anchor="${m.left ? 'end' : 'start'}">${esc(m.label)}</text>` : '');
    return s + '</svg>';
  },

  // vertical bars: data [[label, value]], hi: Set of labels to highlight
  bars({ w, h, data, yfmt = v => v, hi = new Set(), color = '#fff', dim = '#3a3a3a', top }) {
    const P = this.pad, n = data.length, max = Math.max(...data.map(d => d[1])) * 1.12;
    const Y = this.sc(0, max, h - P.b, P.t), bw = (w - P.l - P.r) / n;
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">`;
    const step = [1, 2, 3, 5, 10, 20, 50].find(k => max / k <= 5) || max / 4; // round numbers on the axis
    for (let v = 0; v <= max; v += step) { const y = Y(v); s += `<line x1="${P.l}" x2="${w - P.r}" y1="${y}" y2="${y}" stroke="#222"/><text x="${P.l - 8}" y="${y + 4}" text-anchor="end">${yfmt(v)}</text>`; }
    data.forEach(([k, v], i) => {
      const x = P.l + i * bw + bw * .15, on = hi.has(k);
      s += `<rect class="br" x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw * .7).toFixed(1)}" height="${(h - P.b - Y(v)).toFixed(1)}" rx="2" fill="${on ? color : dim}" style="--i:${i}"/>`;
      if (n <= 14 && (i % (n > 8 ? 2 : 1) === 0 || i === n - 1)) s += `<text x="${x + bw * .35}" y="${h - 8}" text-anchor="middle">${esc(k)}</text>`;
      if (on && top) s += `<text class="lbl" x="${x + bw * .35}" y="${Y(v) - 8}" text-anchor="middle">${top(v)}</text>`;
    });
    return s + '</svg>';
  },

  // then vs now rows: [{label, from, to, fy, ty, fmt, color}]
  thenNow({ w, h, rows }) {
    const n = rows.length, rh = Math.min(120, (h - 10) / n), L = 0, R = w - 8;
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">`;
    rows.forEach((r, i) => {
      const y = 10 + i * rh, max = Math.max(r.from, r.to) || 1, W = v => (R - L) * v / max, f = r.fmt || fmt;
      s += `<text class="lbl" x="${L}" y="${y + 14}">${esc(r.label)}</text>`;
      s += `<rect x="${L}" y="${y + 24}" width="${Math.max(2, W(r.from))}" height="${rh * .2}" rx="3" fill="#3a3a3a"/><text x="${L + Math.max(2, W(r.from)) + 8}" y="${y + 24 + rh * .2 - 4}">${r.fy}: ${f(r.from)}</text>`;
      s += `<rect class="br" x="${L}" y="${y + 30 + rh * .2}" width="${W(r.to)}" height="${rh * .28}" rx="3" fill="${r.color || '#fff'}"/><text class="big" x="${L + 10}" y="${y + 30 + rh * .2 + rh * .28 - 7}" style="fill:#000;font-size:${Math.min(20, rh * .2)}px">${r.ty}: ${f(r.to)}</text>`;
    });
    return s + '</svg>';
  },

  // A project drawn small on the outline of its states: the road's real shape (RT, from OpenStreetMap), a city's
  // metro lines in their own colours, or an airport's place in its state. Metro lines load after the page, so
  // the svg carries data-net and paintNets() swaps in the drawing. thumb: small, no names.
  map(p, { w = 320, h = 180, thumb = false, net = null } = {}) {
    if (!D.states) return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" data-card="${p.id}" data-w="${w}" data-h="${h}"${thumb ? ' data-thumb="1"' : ''}><rect width="${w}" height="${h}" fill="#000"/></svg>`; // shapes still loading: paintCards() draws it
    const col = { b: '#7fe3a5', u: '#ffad5c', p: '#98a2ad' }, k = thumb ? 1.6 : 1; // k: heavier strokes when small
    let lines = [], frame = [];
    if (p.segs) {
      lines = RT[p.id] ? RT[p.id].flatMap(f => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).map(c => ({ c, s: f.properties.s, rough: f.properties.a, pt: f.properties.pt })))
        : p.segs.map(g => ({ c: g.pts.map(q => [q.lon, q.lat]), s: g.s, rough: 1 }));
      frame = lines.flatMap(l => l.c);
    } else if (p.c === 'me' && net) {
      lines = net.filter(f => f.properties.sys === p.id && f.properties.line).flatMap(f => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).map(c => ({ c, s: f.properties.s, colour: f.properties.colour })));
      frame = lines.flatMap(l => l.c);
    }
    if (!frame.length) {
      const f = p.c === 'ai' && D.states.features.find(f => f.properties.st_nm === stName(p.at.state));
      frame = f ? stBox(f) : [[p.at.lon - .4, p.at.lat - .3], [p.at.lon + .4, p.at.lat + .3]];
    }
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
    for (const [x, y] of frame) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, c = Math.cos(cy * D2R), pad = thumb ? 8 : 26;
    const span = Math.max((x1 - x0) * c / (w - 2 * pad), (y1 - y0) / (h - 2 * pad), .0012); // degrees per pixel
    const X = x => w / 2 + (x - cx) * c / span, Y = y => h / 2 - (y - cy) / span;
    const path = (pts, close) => { // skip points closer than about a pixel, so a card stays a few KB
      let d = '', lx = 1e9, ly = 1e9;
      pts.forEach(([a, b], i) => { const x = X(a), y = Y(b); if (i && i < pts.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 1.2) return; d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); lx = x; ly = y; });
      return d + (close ? 'Z' : '');
    };
    let land = '';
    for (const f of D.states.features) {
      const [[a, b], [e, g]] = stBox(f); if (X(e) < 0 || X(a) > w || Y(b) < 0 || Y(g) > h) continue;
      for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) for (const ring of poly) land += path(ring, true); // inner rings are lagoons
    }
    let s = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"${p.c === 'me' && !net ? ` data-net="${p.id}"` : ''}><rect width="${w}" height="${h}" fill="#000"/><path d="${land}" fill="#17191c" fill-rule="evenodd" stroke="#34383e" stroke-width="${thumb ? 1 : .8}"/>`;
    for (const l of lines) if (l.pt) s += `<path d="${path(l.c)}" fill="none" stroke="${col.b}" stroke-width="${(3 * k).toFixed(1)}" stroke-linejoin="round"/>`; // partly open: green under the orange dashes
    for (const st of ['p', 'u', 'b']) for (const l of lines) if (l.s === st)
      s += `<path d="${path(l.c)}" fill="none" stroke="${l.colour || col[st]}" stroke-width="${((l.colour ? 2 : st === 'p' ? 2 : 3) * k).toFixed(1)}" stroke-linejoin="round" ${l.rough ? 'opacity=".6"' : ''} ${st === 'u' ? 'stroke-dasharray="6 3.5"' : st === 'p' ? 'stroke-dasharray="1.6 4"' : 'stroke-linecap="round"'}/>`;
    const name = (x, y, t) => { const right = x < w / 2; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#fff" stroke="#000"/><text x="${(x + (right ? 9 : -9)).toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(t)}</text>`; };
    if (p.segs && !thumb) for (const key of new Set([p.segs[0].k[0], p.segs[p.segs.length - 1].k.slice(-1)[0]])) s += name(X(PL[key].lon), Y(PL[key].lat), NM(key));
    if (p.c === 'ai') { const r = thumb ? 30 : 26; s += `<g transform="translate(${(X(p.at.lon) - r / 2).toFixed(1)} ${(Y(p.at.lat) - r / 2).toFixed(1)}) scale(${r / 24})"><path d="${PLANE}" fill="${col[p.st]}" stroke="#000" stroke-width="2.5" paint-order="stroke"/></g>`; }
    return s + '</svg>';
  }
};
// an aeroplane seen from above, in a 24 x 24 box (map pins, cards)
const PLANE = 'M12 1.5L13.6 4V9.2L22.5 14.6V16.8L13.6 14V18.6L16.2 20.6V22.4L12 21.2L7.8 22.4V20.6L10.4 18.6V14L1.5 16.8V14.6L10.4 9.2V4Z';
const stBox = f => f._box || (f._box = bboxOf(f.geometry));
// draw the cards that were waiting for the map shapes, then the metro ones
const paintCards = () => {
  if (!document.querySelector('[data-card]')) return paintNets();
  geo().then(() => { document.querySelectorAll('[data-card]').forEach(e => { const d = e.dataset; e.outerHTML = CH.map(BY[d.card], { w: +d.w, h: +d.h, thumb: !!d.thumb }); }); paintNets(); }).catch(() => {}); // cards stay plain
};
const paintNets = () => { if (document.querySelector('[data-net]')) metroGeo().then(g => { if (g) document.querySelectorAll('[data-net]').forEach(e => { e.outerHTML = CH.map(BY[e.dataset.net], { net: g.features }); }); }); };
