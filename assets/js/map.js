/* map.js: the zoomable atlas, drawn with MapLibre GL.
   Base map: a dark OpenStreetMap map (Protomaps) read from one PMTiles file, set in SITE.tiles.
   Without it the map still works: India's states on a plain dark ground.
   On top: everything outside India's official boundary is dimmed (DataMeet outline), then
   state outlines, project routes, metro circles, town labels and airport pins.
   Zoom: + / − buttons, pinch, double-tap, or Ctrl/⌘ + scroll (so the page still scrolls past). */
'use strict';
const IND = [[68, 6.5], [97.5, 37.2]]; // [west, south], [east, north]
let LMAP = null, OBS = [], PM_READY = false;
const segLL = g => g.pts.map(c => [c.lat, c.lon]); // also used by views.js
const VB = 'assets/vendor/basemaps/';
const ABS = p => new URL(p, document.baseURI).href; // project pages set <base href="../../">
const hasBase = () => !!(SITE.tiles && window.pmtiles && window.basemaps);

function cssColours() { // MapLibre needs real colours, so read the CSS variables once
  const pr = document.createElement('i'); document.body.append(pr); const K = {};
  for (const v of ['map', 'land', 'dim', 'sel', 'edge', 'ink', 'b', 'u', 'p', 'card']) { pr.style.color = `var(--${v})`; K[v] = getComputedStyle(pr).color; }
  pr.remove(); return K;
}

function stateTip(n, cats) {
  let t = '<b>' + esc(n) + '</b>';
  if (cats.length === 1) {
    const c = cats[0], so = stats(c, n);
    t += c === 'ai' ? `<br>${so.n.b} open · ${so.n.u} building · ${so.n.p} proposed`
      : `<br>${fmt(so.b)} km built<br>${fmt(so.u)} km under construction<br>${fmt(so.p)} km proposed` + (c === 'me' ? `<br>${so.s} stations open` : '');
  } else {
    const ex = stats('ex', n), me = stats('me', n);
    t += `<br>${fmt(ex.b)} km of expressway open<br>${fmt(me.b)} km of metro · ${me.s} stations`;
  }
  return t;
}

// Protomaps' dark theme, minus every layer that draws or names borders and countries:
// OpenStreetMap shows some of India's borders differently from the official map.
function baseStyle(K) {
  const glyphs = ABS(VB + 'fonts/') + '{fontstack}/{range}.pbf';
  const style = { version: 8, glyphs, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': K.map } }] };
  if (!hasBase()) return style;
  if (!PM_READY) { maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile); PM_READY = true; }
  const HIDE = /^(background|boundaries|places_country|places_region|roads_shields|address_label|pois)/;
  style.sprite = ABS(VB + 'sprites/dark');
  style.sources.protomaps = { type: 'vector', url: 'pmtiles://' + SITE.tiles, attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>' };
  style.layers.push(...basemaps.layers('protomaps', basemaps.namedFlavor('dark'), { lang: 'en' }).filter(l => !HIDE.test(l.id)));
  return style;
}

const fc = features => ({ type: 'FeatureCollection', features });
const pt = (lon, lat, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });

// o: {cats, state, show, focus, box, onState}
function mapInto(fig, o) {
  const K = cssColours(), base = hasBase();
  fig.innerHTML = '<div class="lm"></div>'; const el = fig.firstChild;
  const map = new maplibregl.Map({
    container: el, style: baseStyle(K), bounds: IND, fitBoundsOptions: { padding: 18 },
    minZoom: 2.5, maxZoom: base ? 17 : 11, maxBounds: [[45, -12], [121, 50]],
    cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: { compact: true, customAttribution: 'Boundaries <a href="https://github.com/datameet/maps">DataMeet</a> (Survey of India based) · Routes © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="#terms">Credits</a>' },
  });
  map.touchZoomRotate.disableRotation();
  LMAP = map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: '280px', offset: 12, className: 'tip' });

  map.on('load', () => {
    // on phones keep the credits folded behind the ⓘ button so they don't cover the map
    if (el.clientWidth < 640) el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    // 1. dim everything outside India's official boundary (hides foreign labels and borders too)
    map.addSource('mask', { type: 'geojson', data: ABS(DATA_BASE + 'geo/mask.json') });
    map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': K.map } });

    // 2. states: solid fills without a base map, a light veil with one; outlines; hover
    map.addSource('st', { type: 'geojson', data: D.states, promoteId: 'st_nm' });
    const HOV = ['boolean', ['feature-state', 'hover'], false];
    const land = base ? 'rgba(0,0,0,0)' : K.land, dim = base ? 'rgba(0,0,0,.5)' : K.dim, sel = base ? 'rgba(0,0,0,0)' : K.sel;
    map.addLayer({ id: 'st-fill', type: 'fill', source: 'st', paint: {
      'fill-color': ['case', HOV, base ? 'rgba(255,255,255,.07)' : K.sel, o.state ? ['case', ['==', ['get', 'st_nm'], o.state], sel, dim] : land] } });
    map.addLayer({ id: 'st-line', type: 'line', source: 'st', layout: { 'line-join': 'round' },
      paint: { 'line-color': base ? 'rgba(255,255,255,.4)' : K.edge, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, .7, 9, 1.6] } });
    map.addLayer({ id: 'st-hi', type: 'line', source: 'st', layout: { 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': ['case', HOV, 2, ['==', ['get', 'st_nm'], o.state || ''], 1.8, 0] } });

    // 3. routes
    const items = ALL.filter(p => o.cats.includes(p.c) && (!o.focus || p.id === o.focus));
    const inSt = pl => !o.state || stName(pl.state) === o.state;
    const routes = [], labels = new Map();
    for (const p of items) {
      if (!p.segs) continue;
      const Y = years(p), yy = { y0: Y.start || 0, y1: Y.open || 0, yp: Y.appr || Y.start || 0 };
      for (const g of p.segs) for (const kk of g.k) if (o.show[g.s] && inSt(PL[kk])) labels.set(kk, [PL[kk].lon, PL[kk].lat, NM(kk)]);
      const head = `<b>${esc(p.n)}</b><br>` + (p.kb ? `${fmt(p.kb)} of ${fmt(p.km)} km open` : `${fmt(p.km)} km`);
      if (RT[p.id]) { // real shapes from OpenStreetMap, plus straight lines where OSM has nothing yet
        for (const f of RT[p.id]) {
          const { s, a } = f.properties; if (!o.show[s]) continue;
          routes.push({ type: 'Feature', geometry: f.geometry, properties: { id: p.id, s, a, ...yy,
            tip: `${head}<br>This line: ${LBL[s].toLowerCase()}` + (a ? '<br><i>Rough line between towns: road not yet mapped in OpenStreetMap</i>' : '') } });
        }
        continue;
      }
      for (const g of p.segs) {
        if (!o.show[g.s]) continue;
        routes.push({ type: 'Feature', properties: { id: p.id, s: g.s, a: 1, ...yy, tip: `<b>${esc(p.n)}</b><br>${LBL[g.s]} · ${fmt(g.km)} km<br>${g.k.map(NM).join(' → ')}` },
          geometry: { type: 'LineString', coordinates: g.pts.map(c => [c.lon, c.lat]) } });
      }
    }
    map.addSource('rt', { type: 'geojson', data: fc(routes) });
    const W = (a, b) => ['interpolate', ['linear'], ['zoom'], 4, a, 11, b];
    const REAL = ['!=', ['get', 'a'], 1], SKETCH = ['==', ['get', 'a'], 1];
    if (base) map.addLayer({ id: 'rt-halo', type: 'line', source: 'rt', filter: ['all', REAL, ['!=', ['get', 's'], 'p']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0, 9, .6], 'line-width': W(6, 10) } });
    // rough straight lines (road not in OpenStreetMap yet): same colours, thinner and faint
    for (const s of ['p', 'u', 'b']) map.addLayer({ id: 'rt-a' + s, type: 'line', source: 'rt', filter: ['all', SKETCH, ['==', ['get', 's'], s]],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': K[s], 'line-opacity': .55, 'line-width': W(1.8, 3), 'line-dasharray': s === 'b' ? [3, 1.5] : s === 'u' ? [2, 1.25] : [.6, 1.8] } });
    for (const s of ['p', 'u', 'b']) map.addLayer({ id: 'rt-' + s, type: 'line', source: 'rt', filter: ['all', REAL, ['==', ['get', 's'], s]],
      layout: { 'line-cap': s === 'b' ? 'round' : 'butt', 'line-join': 'round' },
      paint: { 'line-color': K[s], 'line-width': s === 'p' ? W(2, 4) : W(2.6, 6), ...(s === 'u' ? { 'line-dasharray': [2, 1.25] } : s === 'p' ? { 'line-dasharray': [.6, 1.8] } : {}) } });
    map.addLayer({ id: 'rt-hit', type: 'line', source: 'rt', paint: { 'line-color': '#fff', 'line-opacity': 0, 'line-width': 18 } });

    // replay by year: lines appear when works start and turn solid in the year the project first opened.
    // Dates are per project, not per section. Metro circles and airport pins hide while replaying.
    map.biYear = y => {
      const vis = y == null ? 'visible' : 'none';
      if (map.getLayer('me')) map.setLayoutProperty('me', 'visibility', vis);
      el.querySelectorAll('.ai').forEach(d => { d.style.display = y == null ? '' : 'none'; });
      if (y == null) { map.getSource('rt').setData(fc(routes)); return null; }
      const out = [];
      for (const f of routes) {
        const { s, y0, y1, yp } = f.properties;
        const e = s === 'b' ? (y1 && y >= y1 ? 'b' : y0 && y >= y0 ? 'u' : null) : s === 'u' ? (y0 && y >= y0 ? 'u' : null) : (yp && y >= yp ? 'p' : null);
        if (e) out.push({ ...f, properties: { ...f.properties, s: e } });
      }
      map.getSource('rt').setData(fc(out));
      let kb = 0, ku = 0;
      for (const p of items) {
        if (!p.segs || (o.state && !inState(p, o.state))) continue;
        const Y = years(p), b = p.segs.filter(g => g.s === 'b').reduce((t, g) => t + g.km, 0), u = p.segs.filter(g => g.s === 'u').reduce((t, g) => t + g.km, 0);
        if (Y.open && y >= Y.open) { kb += b; if (Y.start && y >= Y.start) ku += u; }
        else if (Y.start && y >= Y.start) ku += b + u;
      }
      return { kb, ku };
    };

    // 4. metro systems: nested circles (proposed, + under construction, built); airports collected for pins
    const big = o.state || o.focus ? 1.5 : 1, mets = [], pins = [];
    for (const p of items.filter(p => p.at && o.show[p.st]).sort((a, b) => ((b.b + b.u + b.p) || 0) - ((a.b + a.u + a.p) || 0))) {
      if (p.c === 'me') {
        const tot = p.b + p.u + p.p, R = v => Math.max(4, Math.sqrt(v)) * big;
        const t = `<b>${esc(p.n)}</b><br>Built ${fmt(p.b)} km · ${p.s} stations<br>Under construction ${fmt(p.u)} km<br>Proposed ${fmt(p.p)} km`;
        [['p', tot], ['u', p.b + p.u], ['b', p.b]].forEach(([st, v], i) => { if (v > 0 && o.show[st]) mets.push(pt(p.at.lon, p.at.lat, { id: p.id, r: R(v), c: K[st], a: st === 'b' ? 1 : .85, z: i, tip: t })); });
        if (inSt(p.at)) labels.set(p.city, [p.at.lon, p.at.lat, NM(p.city)]);
      } else {
        pins.push(p);
        if (inSt(p.at)) labels.set(p.id, [p.at.lon, p.at.lat, p.n.replace(/ \(.*$/, '').replace(/ (International )?Airport.*$/, '')]);
      }
    }
    map.addSource('me', { type: 'geojson', data: fc(mets) });
    map.addLayer({ id: 'me', type: 'circle', source: 'me', layout: { 'circle-sort-key': ['get', 'z'] },
      paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'c'], 'circle-opacity': ['get', 'a'], 'circle-stroke-color': K.card, 'circle-stroke-width': 1.5 } });

    // 5. town labels along the routes (the base map adds its own place names as you zoom in)
    map.addSource('lb', { type: 'geojson', data: fc([...labels.values()].map(([lo, la, n]) => pt(lo, la, { n }))) });
    const minz = o.state || o.focus ? 0 : 5.5;
    map.addLayer({ id: 'lb-dot', type: 'circle', source: 'lb', minzoom: minz, paint: { 'circle-radius': 2.5, 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 1 } });
    map.addLayer({ id: 'lb', type: 'symbol', source: 'lb', minzoom: minz,
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12.5, 'text-anchor': 'left', 'text-offset': [.6, 0] },
      paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.6 } });

    // 6. airports: HTML pins
    const s = Math.round(22 * Math.min(big, 1.3));
    for (const p of pins) {
      const d = document.createElement('div'); d.className = 'ai ' + p.st; d.style.width = d.style.height = s + 'px'; d.textContent = '✈';
      d.setAttribute('role', 'link'); d.setAttribute('aria-label', p.n); d.tabIndex = 0;
      const t = `<b>${esc(p.n)}</b><br>${LBL[p.st]} · ${p.cap} million passengers a year`;
      d.onmouseenter = () => tip.setLngLat([p.at.lon, p.at.lat]).setHTML(t).addTo(map); d.onmouseleave = () => tip.remove();
      d.onclick = () => { location.href = purl(p); }; d.onkeydown = e => { if (e.key === 'Enter') location.href = purl(p); };
      new maplibregl.Marker({ element: d }).setLngLat([p.at.lon, p.at.lat]).addTo(map);
    }

    // hover and click: routes and metro first, then states
    let hov = null;
    const setHov = n => { if (hov === n) return; if (hov != null) map.setFeatureState({ source: 'st', id: hov }, { hover: false }); hov = n; if (n != null) map.setFeatureState({ source: 'st', id: n }, { hover: true }); };
    const hit = e => map.queryRenderedFeatures(e.point, { layers: ['rt-hit', 'me', 'st-fill'] })[0];
    map.on('mousemove', e => {
      const f = hit(e);
      map.getCanvas().style.cursor = f && (f.layer.id !== 'st-fill' || o.onState) ? 'pointer' : '';
      if (!f) { tip.remove(); setHov(null); return; }
      const st = f.layer.id === 'st-fill';
      setHov(st ? f.properties.st_nm : null);
      tip.setLngLat(e.lngLat).setHTML(st ? stateTip(f.properties.st_nm, o.cats) + (o.onState ? '<br><small>Click to focus this state</small>' : '') : f.properties.tip).addTo(map);
    });
    map.getCanvas().addEventListener('mouseleave', () => { tip.remove(); setHov(null); });
    map.on('click', e => {
      const f = hit(e); if (!f) return;
      if (f.layer.id !== 'st-fill') location.href = purl(BY[f.properties.id]);
      else if (o.onState) o.onState(f.properties.st_nm);
    });

    // frame the view: a project's route, a chosen state, or all of India
    let bb = null;
    if (o.box) bb = [[o.box[0][1], o.box[0][0]], [o.box[1][1], o.box[1][0]]];
    else if (o.state) { const f = D.states.features.find(f => f.properties.st_nm === o.state); if (f) bb = bboxOf(f.geometry); }
    if (bb) map.fitBounds(bb, { padding: 24, duration: 0, maxZoom: 11 });
  });
  const ro = new ResizeObserver(() => map.resize()); ro.observe(el); OBS.push(ro);
  return map;
}

function bboxOf(g) {
  let w = 180, s = 90, e = -180, n = -90;
  const walk = c => { if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
  walk(g.coordinates); return [[w, s], [e, n]];
}

function clearMaps() { OBS.forEach(o => o.disconnect()); OBS = []; if (LMAP) { LMAP.remove(); LMAP = null; } }
