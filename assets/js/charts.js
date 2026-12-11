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
    for (let i = 0; i <= 4; i++) { const v = max * i / 4, y = Y(v); s += `<line x1="${P.l}" x2="${w - P.r}" y1="${y}" y2="${y}" stroke="#222"/><text x="${P.l - 8}" y="${y + 4}" text-anchor="end">${yfmt(v)}</text>`; }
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

  // a project's route drawn on its own, for cards (no basemap)
  route(p, w = 320, h = 150) {
    let s = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="#06080a"/>`;
    const grid = []; for (let x = 20; x < w; x += 20) grid.push(`M${x} 0V${h}`); for (let y = 20; y < h; y += 20) grid.push(`M0 ${y}H${w}`);
    s += `<path d="${grid.join('')}" stroke="#ffffff08"/>`;
    const col = { b: '#7fe3a5', u: '#ffad5c', p: '#98a2ad' };
    if (p.segs) {
      const pts = p.segs.flatMap(g => g.pts), lo = pts.map(q => q.lon), la = pts.map(q => q.lat);
      const cx = (Math.min(...lo) + Math.max(...lo)) / 2, cy = (Math.min(...la) + Math.max(...la)) / 2, k = Math.cos(cy * D2R);
      const span = Math.max((Math.max(...lo) - Math.min(...lo)) * k / (w - 70), (Math.max(...la) - Math.min(...la)) / (h - 44), .004);
      const P = q => [(w / 2 + (q.lon - cx) * k / span).toFixed(1), (h / 2 - (q.lat - cy) / span).toFixed(1)];
      for (const g of p.segs) s += `<polyline points="${g.pts.map(P).join(' ')}" fill="none" stroke="${col[g.s]}" stroke-width="${g.s === 'p' ? 3 : 4}" stroke-linecap="round" stroke-linejoin="round" ${g.s === 'u' ? 'stroke-dasharray="8 5"' : g.s === 'p' ? 'stroke-dasharray="1.5 6"' : ''}/>`;
      const ends = [p.segs[0].k[0], p.segs[p.segs.length - 1].k.slice(-1)[0]];
      ends.forEach((key, i) => { const [x, y] = P(PL[key]); const right = +x < w / 2; s += `<circle cx="${x}" cy="${y}" r="4" fill="#fff"/><text x="${+x + (right ? 8 : -8)}" y="${+y + 4}" text-anchor="${right ? 'start' : 'end'}" fill="#fff" font-size="13" font-weight="600" font-family="IBM Plex Sans, sans-serif" paint-order="stroke" stroke="#06080a" stroke-width="4">${esc(NM(key))}</text>`; });
    } else if (p.c === 'me') {
      const t = p.b + p.u + p.p || 1, R = v => 8 + 52 * Math.sqrt(v / t);
      for (const [k, v] of [['p', t], ['u', p.b + p.u], ['b', p.b]]) if (v > 0) s += `<circle cx="${w / 2}" cy="${h / 2}" r="${R(v)}" fill="${col[k]}" opacity="${k === 'b' ? 1 : .55}"/>`;
      s += `<text x="${w / 2}" y="${h / 2 + 5}" text-anchor="middle" fill="#000" font-size="14" font-weight="600" font-family="IBM Plex Sans, sans-serif">${esc(NM(p.city))}</text>`;
    } else {
      s += `<path d="M40 ${h - 40}L${w - 40} ${h - 70}" stroke="#333" stroke-width="16" stroke-linecap="round"/><path d="M40 ${h - 40}L${w - 40} ${h - 70}" stroke="${col[p.st]}" stroke-width="2" stroke-dasharray="10 8"/>`;
      s += `<text x="${w / 2}" y="${h / 2 - 12}" text-anchor="middle" fill="${col[p.st]}" font-size="34">✈</text>`;
    }
    return s + '</svg>';
  }
};
