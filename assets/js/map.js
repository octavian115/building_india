/* map.js: the zoomable atlas, drawn with MapLibre GL.
   Base map: a dark OpenStreetMap map (Protomaps) read from one PMTiles file, set in SITE.tiles.
   Without it the map still works: India's states on a plain dark ground.
   On top: everything outside India's official boundary is dimmed (DataMeet outline), then
   state outlines, project routes, metro circles, town labels and airport pins.
   On a metro system's page, and on the metro page with a state chosen (o.lines), each city's
   network is drawn line by line in its own colour from data/geo/metro.json (OpenStreetMap).
   Zoom: + / − buttons, pinch, double-tap, or Ctrl/⌘ + scroll (so the page still scrolls past). */
'use strict';
const IND = [[68, 6.5], [97.5, 37.2]]; // [west, south], [east, north]
let LMAP = null, OBS = [], PM_READY = false;
const segLL = g => g.pts.map(c => [c.lat, c.lon]); // also used by views.js
const VB = 'assets/vendor/basemaps/';
const ABS = p => new URL(p, document.baseURI).href; // project pages set <base href="../../">
// The map library (and, for street maps, the tile reader and street style) is big, so it loads only when a map is wanted.
// Tags go first in <head>, so the library's stylesheet stays ahead of site.css, which overrides it.
const addTag = (tag, props) => new Promise((ok, no) => { const e = Object.assign(document.createElement(tag), props); e.onload = ok; e.onerror = () => { e.remove(); no(new Error('could not load ' + (props.src || props.href))); }; document.head.prepend(e); });
const TAGS = {}, once = (url, tag, props) => TAGS[url] || (TAGS[url] = addTag(tag, props).catch(e => { delete TAGS[url]; throw e; }));
const script = src => once(src, 'script', { src });
const mapLib = streets => Promise.all([once('css', 'link', { rel: 'stylesheet', href: 'assets/vendor/maplibre/maplibre-gl.css' }), script('assets/vendor/maplibre/maplibre-gl.js'),
  ...(streets ? [script('assets/vendor/pmtiles/pmtiles.js'), script(VB + 'basemaps.js')] : [])]);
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

// Put a map in a box. The library and the shapes download together; whichever way round they arrive, the shapes are
// first drawn as a still picture in the same place (sketch), and the live map takes over once it is ready.
// o: {cats, state, show, focus, box, onState, lines, cityZoom, onReady}
function mapInto(fig, o) {
  fig.innerHTML = '<div class="lm"></div><div class="sketch"><p class="note">Loading the map…</p></div>';
  const el = fig.firstChild, cover = el.nextSibling;
  const drawn = geo().then(() => { if (el.isConnected) sketch(cover, o); });
  Promise.all([mapLib(!!SITE.tiles), drawn]).then(() => { if (el.isConnected) liveMap(el, cover, o); }).catch(e => {
    console.error('map', e); if (!el.isConnected) return;
    const n = document.createElement('p'); n.className = 'mapnote'; n.textContent = 'The live map could not load. Reload the page to try again.';
    cover.querySelector('p')?.remove(); fig.append(n);
  });
}

// the box a map opens on: [[west, south], [east, north]], and the space kept around it
function frameOf(o) {
  if (o.box) return { bb: [[o.box[0][1], o.box[0][0]], [o.box[1][1], o.box[1][0]]], pad: 24 };
  const f = o.state && D.states.features.find(f => f.properties.st_nm === o.state);
  return f ? { bb: bboxOf(f.geometry), pad: 24 } : { bb: IND, pad: 18 };
}

// A still picture of the states and routes, placed exactly where the live map will draw them (same Mercator projection and frame).
function sketch(cover, o) {
  const w = cover.clientWidth, h = cover.clientHeight, { bb, pad } = frameOf(o); if (!w || !h) return;
  const mx = lon => lon * D2R, my = lat => -Math.log(Math.tan(Math.PI / 4 + lat * D2R / 2));
  const x0 = mx(bb[0][0]), x1 = mx(bb[1][0]), y0 = my(bb[1][1]), y1 = my(bb[0][1]), k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const X = lon => w / 2 + (mx(lon) - (x0 + x1) / 2) * k, Y = lat => h / 2 + (my(lat) - (y0 + y1) / 2) * k;
  const path = pts => { let d = '', lx = 1e9, ly = 1e9; pts.forEach(([a, b], i) => { const x = X(a), y = Y(b); if (i && i < pts.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 1.2) return; d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); lx = x; ly = y; }); return d; };
  const parts = g => g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.coordinates;
  let s = D.states.features.map(f => `<path class="${o.state && f.properties.st_nm !== o.state ? 'dim' : 'land'}" d="${parts(f.geometry).map(r => path(r) + 'Z').join('')}"/>`).join('');
  const ps = ALL.filter(p => p.segs && o.cats.includes(p.c) && (!o.focus || p.id === o.focus));
  // rough lines (road not in OpenStreetMap yet) first and fainter, as on the live map
  const lines = (p, st, rough) => RT[p.id] ? RT[p.id].filter(f => f.properties.s === st && !!f.properties.a === rough).flatMap(f => parts(f.geometry)) : rough ? p.segs.filter(g => g.s === st).map(g => g.pts.map(c => [c.lon, c.lat])) : [];
  const half = ps.flatMap(p => (RT[p.id] || []).filter(f => f.properties.pt).flatMap(f => parts(f.geometry))); // partly open: green under the orange dashes
  if (o.show.u && half.length) s += `<path class="b" d="${half.map(path).join('')}"/>`;
  for (const rough of [true, false]) for (const st of ['p', 'u', 'b']) if (o.show[st]) s += `<path class="${st}${rough ? ' rough' : ''}" d="${ps.flatMap(p => lines(p, st, rough)).map(path).join('')}"/>`;
  cover.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${s}</svg>`;
}

function liveMap(el, cover, o) {
  const K = cssColours(), base = hasBase();
  const map = new maplibregl.Map({
    container: el, style: baseStyle(K), bounds: IND, fitBoundsOptions: { padding: 18 },
    minZoom: 2.5, maxZoom: base ? 17 : o.lines ? 13 : 11, maxBounds: [[45, -12], [121, 50]],
    cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: { compact: true, customAttribution: `Boundaries <a href="https://github.com/datameet/maps">DataMeet</a> (Survey of India based) · Coast${o.lines ? ', routes and metro lines' : ' and routes'} © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="#terms">Credits</a>` },
  });
  map.touchZoomRotate.disableRotation();
  LMAP = map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: '280px', offset: 12, className: 'tip' });

  map.on('load', () => {
    // on phones keep the credits folded behind the ⓘ button so they don't cover the map
    if (el.clientWidth < 640) el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    // 1. dim everything outside India's official boundary (hides foreign labels and borders too)
    if (base) { // without a base map there is nothing out there to hide
      map.addSource('mask', { type: 'geojson', data: ABS(DATA_BASE + 'geo/mask.json') });
      map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': K.map } });
    }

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
    const items = ALL.filter(p => o.cats.includes(p.c) && (!o.focus || p.id === o.focus) && (!o.only || o.only.has(p.id)));
    const inSt = pl => !o.state || stName(pl.state) === o.state;
    const routes = [], labels = new Map();
    for (const p of items) {
      if (!p.segs) continue;
      const Y = years(p), yy = { y0: Y.start || 0, y1: Y.open || 0, yp: Y.appr || Y.start || 0 };
      for (const g of p.segs) for (const kk of g.k) if (o.show[g.s] && inSt(PL[kk])) labels.set(kk, [PL[kk].lon, PL[kk].lat, NM(kk)]);
      const head = `<b>${esc(p.n)}</b><br>` + (p.kb ? `${fmt(p.kb)} of ${fmt(p.km)} km open` : `${fmt(p.km)} km`);
      if (RT[p.id]) { // real shapes from OpenStreetMap, plus straight lines where OSM has nothing yet
        for (const f of RT[p.id]) {
          const { s, a, pt } = f.properties; if (!o.show[s]) continue;
          routes.push({ type: 'Feature', geometry: f.geometry, properties: { id: p.id, s, a, pt: pt ? 1 : 0, ...yy,
            tip: `${head}<br>This line: ${pt ? partText(p).toLowerCase() : LBL[s].toLowerCase()}` + (a ? '<br><i>Rough line between towns: road not yet mapped in OpenStreetMap</i>' : '') } });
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
    if (o.context) contextLayers(map, o);
    // on a project page the project itself gets a soft glow, so it reads as "this one" against the blue network
    if (o.context) map.addLayer({ id: 'rt-glow', type: 'line', source: 'rt', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-opacity': .16, 'line-width': W(12, 20), 'line-blur': 5 } });
    if (base) map.addLayer({ id: 'rt-halo', type: 'line', source: 'rt', filter: ['all', REAL, ['!=', ['get', 's'], 'p']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0, 9, .6], 'line-width': W(6, 10) } });
    // without streets underneath, open roads are lit: a soft glow, so the network reads at a glance
    if (!base && !o.context) map.addLayer({ id: 'rt-lit', type: 'line', source: 'rt', filter: ['all', REAL, ['==', ['get', 's'], 'b']], layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': K.b, 'line-opacity': .3, 'line-width': W(11, 20), 'line-blur': W(8, 14) } });
    // rough straight lines (road not in OpenStreetMap yet): same colours, thinner and faint
    for (const s of ['p', 'u', 'b']) map.addLayer({ id: 'rt-a' + s, type: 'line', source: 'rt', filter: ['all', SKETCH, ['==', ['get', 's'], s]],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': K[s], 'line-opacity': .55, 'line-width': W(1.8, 3), 'line-dasharray': s === 'b' ? [3, 1.5] : s === 'u' ? [2, 1.25] : [.6, 1.8] } });
    for (const s of ['p', 'u', 'b']) map.addLayer({ id: 'rt-' + s, type: 'line', source: 'rt', filter: ['all', REAL, ['==', ['get', 's'], s]],
      layout: { 'line-cap': s === 'b' ? 'round' : 'butt', 'line-join': 'round' },
      paint: { 'line-color': K[s], 'line-width': s === 'p' ? W(2, 4) : W(2.6, 6), ...(s === 'u' ? { 'line-dasharray': [2, 1.25] } : s === 'p' ? { 'line-dasharray': [.6, 1.8] } : {}) } });
    // partly open: green between the orange dashes, so it reads as neither open nor closed
    map.addLayer({ id: 'rt-pt', type: 'line', source: 'rt', filter: ['all', REAL, ['==', ['get', 'pt'], 1]], layout: { 'line-join': 'round' }, paint: { 'line-color': K.b, 'line-width': W(2.6, 6) } }, 'rt-u');
    map.addLayer({ id: 'rt-hit', type: 'line', source: 'rt', paint: { 'line-color': '#fff', 'line-opacity': 0, 'line-width': 18 } });

    // replay by year: lines appear when works start and turn solid in the year the project first opened.
    // Dates are per project, not per section. Metro circles and airport pins hide while replaying.
    map.biYear = y => {
      const vis = y == null ? 'visible' : 'none';
      if (map.getLayer('me')) map.setLayoutProperty('me', 'visibility', vis);
      for (const l of ['ai-pin', 'ai-lb', 'ai-hi']) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', vis);
      if (y == null) { map.getSource('rt').setData(fc(routes)); return null; }
      const out = [];
      for (const f of routes) {
        const { s, y0, y1, yp } = f.properties;
        const e = s === 'b' ? (y1 && y >= y1 ? 'b' : y0 && y >= y0 ? 'u' : null) : s === 'u' ? (y0 && y >= y0 ? 'u' : null) : (yp && y >= yp ? 'p' : null);
        if (e) out.push({ ...f, properties: { ...f.properties, s: e, pt: 0 } });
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
    const big = o.state || o.focus ? 1.5 : o.home ? .62 : 1, mets = [], pins = [];
    for (const p of items.filter(p => p.at && o.show[p.st]).sort((a, b) => ((b.b + b.u + b.p) || 0) - ((a.b + a.u + a.p) || 0))) {
      if (p.c === 'me') {
        const tot = p.b + p.u + p.p, R = v => Math.max(4, Math.sqrt(v)) * big;
        const t = `<b>${esc(p.n)}</b><br>Built ${fmt(p.b)} km · ${p.s} stations<br>Under construction ${fmt(p.u)} km<br>Proposed ${fmt(p.p)} km`;
        [['p', tot], ['u', p.b + p.u], ['b', p.b]].forEach(([st, v], i) => { if (v > 0 && o.show[st]) mets.push(pt(p.at.lon, p.at.lat, { id: p.id, r: R(v), c: K[st], a: st === 'b' ? 1 : .85, z: i, ln: 0, tip: t })); });
        if (inSt(p.at)) labels.set(p.city, [p.at.lon, p.at.lat, p.cn]);
      } else {
        pins.push(p);
      }
    }
    map.addSource('me', { type: 'geojson', data: fc(mets) });
    // circles of a city whose lines are drawn (ln = 1) fade out as you zoom in on its network
    const FADE = (a, b) => ['interpolate', ['linear'], ['zoom'], 7, a, 9, ['case', ['==', ['get', 'ln'], 1], 0, b]];
    map.addLayer({ id: 'me', type: 'circle', source: 'me', layout: { 'circle-sort-key': ['get', 'z'] },
      paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'c'], 'circle-opacity': FADE(['get', 'a'], ['get', 'a']), 'circle-stroke-color': K.card, 'circle-stroke-width': 1.5, 'circle-stroke-opacity': FADE(1, 1) } });
    if (o.lines) metroLines(map, o, items.filter(p => p.c === 'me'), mets);
    if (o.vb && typeof vbLayers === 'function' && VBD) vbLayers(map, o, K); // Vande Bharat routes (vande.js)

    // 5. town labels along the routes (the base map adds its own place names as you zoom in)
    map.addSource('lb', { type: 'geojson', data: fc([...labels.values()].map(([lo, la, n]) => pt(lo, la, { n }))) });
    const minz = o.state || o.focus ? 0 : 5.5;
    map.addLayer({ id: 'lb-dot', type: 'circle', source: 'lb', minzoom: minz, paint: { 'circle-radius': 2.5, 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 1 } });
    map.addLayer({ id: 'lb', type: 'symbol', source: 'lb', minzoom: minz,
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12.5, 'text-anchor': 'left', 'text-offset': [.6, 0] },
      paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.6 } });

    // a few big cities to steer by while the whole country is in view
    if (!o.state && !o.focus && !base && !o.vb && !(o.cats.length === 1 && o.cats[0] === 'ai')) {
      map.addSource('big', { type: 'geojson', data: fc([['Delhi', 77.2, 28.6, 'l'], ['Mumbai', 72.85, 19.05, 'r'], ['Bengaluru', 77.6, 12.97, 'r'], ['Chennai', 80.25, 13.05, 'l'], ['Kolkata', 88.36, 22.55, 'l'], ['Hyderabad', 78.47, 17.4, 'l']].map(([n, x, y, a]) => pt(x, y, { n, a }))) });
      for (const a of ['l', 'r']) map.addLayer({ id: 'big-' + a, type: 'symbol', source: 'big', maxzoom: 5.5, filter: ['==', ['get', 'a'], a],
        layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': a === 'l' ? 'left' : 'right', 'text-offset': [a === 'l' ? 1.1 : -1.1, 0], 'text-allow-overlap': true },
        paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.8 } });
    }

    // 6. airports: pins drawn by the map (round = new airport, square = new terminal), named beside them.
    // Being map symbols, names move around or hide instead of running under another pin.
    for (const st of ['b', 'u', 'p']) for (const k of ['new', 'terminal']) if (!map.hasImage(`ai-${st}-${k}`)) map.addImage(`ai-${st}-${k}`, pinImage(K[st], k === 'terminal'), { pixelRatio: 2 });
    if (o.home) for (const st of ['b', 'u', 'p']) if (!map.hasImage('fly-' + st)) map.addImage('fly-' + st, planeImage(K[st]), { pixelRatio: 2 }); // home: small planes, so pins don't bury the roads
    map.addSource('ai', { type: 'geojson', data: fc(pins.map(p => pt(p.at.lon, p.at.lat, { id: p.id, img: o.home && !o.state ? 'fly-' + p.st : `ai-${p.st}-${p.kind}`, n: inSt(p.at) ? p.short || p.n : '', z: 'bup'.indexOf(p.st),
      tip: `<b>${esc(p.n)}</b><br>${esc(airLine(p))}` + (p.cap ? `<br>${fmt1(p.cap)} million passengers a year` : '') }))) });
    map.addLayer({ id: 'ai-hi', type: 'circle', source: 'ai', filter: ['==', ['get', 'id'], ''], paint: { 'circle-radius': 19 * Math.min(big, 1.3), 'circle-color': 'rgba(255,255,255,.18)', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    // names first in code but below the pins: the map places the top layer first, so names avoid every pin
    const ps = Math.min(big, 1.3);
    map.addLayer({ id: 'ai-lb', type: 'symbol', source: 'ai', minzoom: o.cats.length === 1 || o.state || o.focus ? 0 : 5.5, layout: { 'symbol-sort-key': ['get', 'z'], 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12.5,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom', 'top-left', 'bottom-left'], 'text-radial-offset': 1.15 * ps, 'text-justify': 'auto' },
      paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.6 } });
    map.addLayer({ id: 'ai-pin', type: 'symbol', source: 'ai', layout: { 'symbol-sort-key': ['get', 'z'], 'icon-image': ['get', 'img'], 'icon-size': o.home && !o.state ? ['interpolate', ['linear'], ['zoom'], 3, .8, 7, 1.5] : ps, 'icon-allow-overlap': true } });
    map.hiAirport = id => map.getLayer('ai-hi') && map.setFilter('ai-hi', ['==', ['get', 'id'], id || '']);

    // hover and click: routes and metro first, then states
    let hov = null;
    const setHov = n => { if (hov === n) return; if (hov != null) map.setFeatureState({ source: 'st', id: hov }, { hover: false }); hov = n; if (n != null) map.setFeatureState({ source: 'st', id: n }, { hover: true }); };
    const HIT = ['ai-pin', 'ml-hit', 'vb-hit', 'rt-hit', 'cx-hit', 'me', 'st-fill'], seen = id => !!map.getLayer(id);
    const hit = e => { const fs = map.queryRenderedFeatures(e.point, { layers: HIT.filter(seen) }).filter(f => f.layer.id !== 'me' || map.getZoom() < 9 || f.properties.ln !== 1);
      return HIT.map(id => fs.find(f => f.layer.id === id)).find(Boolean); };
    map.on('mousemove', e => {
      const f = hit(e);
      if (map.hiContext) map.hiContext(f && f.layer.id === 'cx-hit' ? f.properties.id : '');
      map.getCanvas().style.cursor = f && (f.layer.id !== 'st-fill' || o.onState) ? 'pointer' : '';
      if (!f || ((o.cityZoom || o.vb) && f.layer.id === 'st-fill')) { tip.remove(); setHov(null); if (f) map.getCanvas().style.cursor = ''; return; } // metro page: no state totals
      const st = f.layer.id === 'st-fill';
      setHov(st ? f.properties.st_nm : null);
      tip.setLngLat(e.lngLat).setHTML(st ? stateTip(f.properties.st_nm, o.cats) + (o.onState ? '<br><small>Click to focus this state</small>' : '') : f.properties.tip).addTo(map);
    });
    map.getCanvas().addEventListener('mouseleave', () => { tip.remove(); setHov(null); if (map.hiContext) map.hiContext(''); });
    map.on('click', e => {
      const f = hit(e); if (!f) return;
      if (o.cityZoom && map.getZoom() < 9) { const c = map.queryRenderedFeatures(e.point, { layers: ['me'] })[0]; if (c) { map.flyTo({ center: c.geometry.coordinates, zoom: 10.5 }); return; } } // metro page: zoom in on the city's lines
      if (f.layer.id === 'vb-hit') { o.onVb && o.onVb(f.properties.id); return; }
      if (f.layer.id === 'ml-hit') { if (f.properties.id !== o.focus && BY[f.properties.id]) location.href = purl(BY[f.properties.id]); }
      else if (f.layer.id !== 'st-fill') location.href = purl(BY[f.properties.id]);
      else if (o.onState) o.onState(f.properties.st_nm);
    });

    // frame the view: a project's route, a chosen state, or all of India
    const { bb, pad } = frameOf(o);
    if (bb !== IND) map.fitBounds(bb, { padding: pad, duration: 0, maxZoom: 11 });

    // the live map is on screen: take the still picture away
    let done = false; const ready = () => { if (done || LMAP !== map) return; done = true; cover.remove(); if (o.onReady) o.onReady(map); };
    map.once('idle', ready); setTimeout(ready, 4000);
  });
  const ro = new ResizeObserver(() => map.resize()); ro.observe(el); OBS.push(ro);
}

// Project pages: every other expressway that is open or being built, drawn thin and pale blue behind the project,
// so you can see what it joins up with. Blue keeps them apart from the base map's grey streets. Open roads solid, roads being built dashed; proposed ones are left out.
// Hover one to see its name (it lights up); click it to open that expressway's page.
function contextLayers(map, o) {
  const out = [];
  for (const p of ALL) {
    if (p.c !== 'ex' || p.id === o.focus || !p.segs) continue;
    const tip = `<b>${esc(p.n)}</b><br>Another expressway · ${p.st === 'b' ? 'open' : p.st === 'u' ? (p.kb ? fmt(p.kb) + ' of ' + fmt(p.km) + ' km open' : 'being built') : 'partly open'}<br><small>Click to open its page</small>`;
    const add = (geometry, s, a) => { if (s === 'b' || s === 'u') out.push({ type: 'Feature', geometry, properties: { id: p.id, s, a: a ? 1 : 0, n: p.short || p.n, tip } }); };
    if (RT[p.id]) for (const f of RT[p.id]) add(f.geometry, f.properties.s, f.properties.a);
    else for (const g of p.segs) add({ type: 'LineString', coordinates: g.pts.map(c => [c.lon, c.lat]) }, g.s, 1);
  }
  if (!out.length) return;
  // one name per road, at the middle of its longest mapped stretch (OSM pieces are too short for names along the line)
  const best = new Map(), len = c => c.reduce((t, q, i) => i ? t + Math.hypot(q[0] - c[i - 1][0], q[1] - c[i - 1][1]) : 0, 0);
  for (const f of out) for (const c of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) {
    const L = len(c), b = best.get(f.properties.id); if (!b || L > b.L) best.set(f.properties.id, { L, c: c[Math.floor(c.length / 2)], n: f.properties.n });
  }
  map.addSource('cx-n', { type: 'geojson', data: fc([...best.values()].map(b => pt(b.c[0], b.c[1], { n: b.n }))) });
  map.addSource('cx', { type: 'geojson', data: fc(out), promoteId: 'id' });
  const HI = ['boolean', ['feature-state', 'hi'], false], GREY = '#7fa3e0';
  const op = a => ['case', HI, 1, a], HW = (a, b, x, y) => ['interpolate', ['linear'], ['zoom'], 4, ['case', HI, x, a], 11, ['case', HI, y, b]]; // width, wider when lit
  map.addLayer({ id: 'cx-b', type: 'line', source: 'cx', filter: ['==', ['get', 's'], 'b'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['case', HI, '#fff', GREY], 'line-opacity': op(['case', ['==', ['get', 'a'], 1], .4, .8]), 'line-width': HW(1.6, 2.8, 2.6, 4.6) } });
  map.addLayer({ id: 'cx-u', type: 'line', source: 'cx', filter: ['==', ['get', 's'], 'u'], layout: { 'line-join': 'round' },
    paint: { 'line-color': ['case', HI, '#fff', GREY], 'line-opacity': op(['case', ['==', ['get', 'a'], 1], .4, .8]), 'line-width': HW(1.5, 2.5, 2.4, 4.2), 'line-dasharray': [2.2, 1.6] } });
  map.addLayer({ id: 'cx-lb', type: 'symbol', source: 'cx-n', minzoom: 6,
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-max-width': 9, 'text-padding': 6 },
    paint: { 'text-color': '#a9c2ec', 'text-halo-color': '#000', 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'cx-hit', type: 'line', source: 'cx', paint: { 'line-color': '#fff', 'line-opacity': 0, 'line-width': 14 } });
  let hi = '';
  map.hiContext = id => { if (id === hi) return; if (hi) map.setFeatureState({ source: 'cx', id: hi }, { hi: false }); hi = id; if (id) map.setFeatureState({ source: 'cx', id }, { hi: true }); };
  map.showContext = on => { for (const l of ['cx-b', 'cx-u', 'cx-lb', 'cx-hit']) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'); };
}

// the key under a project page's map: this project in colour, the rest of the network in blue, and a switch to hide it
function contextKey(fig, p) {
  const k = document.createElement('div'); k.className = 'cxkey';
  const sw = p.segs ? `<i class="sw ${p.lb ? 'b' : p.st}"></i>` : `<i class="sw pin ${p.st}"></i>`;
  const o = p.c === 'ex' ? 'Other expressways' : 'Expressways', half = p.segs?.some(g => g.pt) ? `<div class="own"><i class="sw pt"></i>${esc(partText(p))}</div>` : '';
  k.innerHTML = `<div>${sw}<b>${esc(p.short || p.n)}</b></div>${half}<div><i class="sw cx"></i>${o}, open</div><div><i class="sw cx u"></i>${o}, being built</div>
    <button type="button" aria-pressed="true">Hide ${o.toLowerCase()}</button>`;
  const b = k.querySelector('button');
  b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.textContent = (on ? 'Hide ' : 'Show ') + o.toLowerCase(); k.classList.toggle('off', !on); LMAP?.showContext?.(on); };
  fig.after(k); // under the map, so it never covers the route
}

// A city's metro network, line by line, in each line's own colour (data/geo/metro.json, from OpenStreetMap).
// Open lines are solid, lines under construction dashed, proposed lines dotted and fainter. Open stations
// appear as you zoom in. A system's circles fade out once its lines are on the map.
function metroLines(map, o, systems, mets) {
  const ids = new Set(systems.filter(p => !o.state || inState(p, o.state)).map(p => p.id));
  if (!ids.size) return;
  metroGeo().then(geo => {
    if (!geo || LMAP !== map || !map.getLayer('me')) return;
    const sname = id => BY[id] ? BY[id].n : '';
    const lines = geo.features.filter(f => f.properties.line && ids.has(f.properties.sys) && o.show[f.properties.s])
      .map(f => ({ ...f, properties: { ...f.properties, id: f.properties.sys, lab: labelColour(f.properties.colour), tip: `<b style="color:${esc(f.properties.colour)}">■</b> <b>${esc(f.properties.line)}</b><br>${esc(sname(f.properties.sys))} · ${LBL[f.properties.s]}${f.properties.a ? ', rough sketch' : ''}` } }));
    const st = geo.features.filter(f => f.properties.kind === 'station' && ids.has(f.properties.sys) && o.show.b);
    const has = new Set(lines.map(f => f.properties.sys));
    if (!has.size) return;
    map.getSource('me').setData(fc(mets.map(f => ({ ...f, properties: { ...f.properties, ln: has.has(f.properties.id) ? 1 : 0 } }))));
    map.addSource('ml', { type: 'geojson', data: fc(lines) });
    map.addSource('ms', { type: 'geojson', data: fc(st) });
    const W = (a, b) => ['interpolate', ['linear'], ['zoom'], 6, a, 10, b, 14, b * 1.8];
    const C = ['get', 'colour'], S = s => ['==', ['get', 's'], s];
    map.addLayer({ id: 'ml-case', type: 'line', source: 'ml', filter: ['!=', ['get', 's'], 'p'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#000', 'line-opacity': .7, 'line-width': W(3, 6.5) } }, 'me');
    map.addLayer({ id: 'ml-p', type: 'line', source: 'ml', filter: S('p'), layout: { 'line-join': 'round' }, paint: { 'line-color': C, 'line-opacity': .75, 'line-width': W(1.6, 3), 'line-dasharray': [.6, 1.6] } }, 'me');
    map.addLayer({ id: 'ml-u', type: 'line', source: 'ml', filter: S('u'), layout: { 'line-join': 'round' }, paint: { 'line-color': C, 'line-opacity': .9, 'line-width': W(1.8, 3.6), 'line-dasharray': [2, 1.2] } }, 'me');
    map.addLayer({ id: 'ml-b', type: 'line', source: 'ml', filter: S('b'), layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': C, 'line-width': W(2, 4) } }, 'me');
    map.addLayer({ id: 'ml-hit', type: 'line', source: 'ml', paint: { 'line-color': '#fff', 'line-opacity': 0, 'line-width': 14 } }, 'me');
    map.addLayer({ id: 'ms', type: 'circle', source: 'ms', minzoom: 10.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 2, 14, 4.5], 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 1.2 } }, 'me');
    const lb = map.getLayer('lb') ? 'lb-dot' : undefined;
    map.addLayer({ id: 'ms-lb', type: 'symbol', source: 'ms', minzoom: 12, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-anchor': 'left', 'text-offset': [.7, 0], 'text-optional': true },
      paint: { 'text-color': '#e8e8e8', 'text-halo-color': '#000', 'text-halo-width': 1.4 } }, lb);
    map.addLayer({ id: 'ml-lb', type: 'symbol', source: 'ml', minzoom: 9.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'line'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-max-angle': 30, 'text-padding': 6 },
      paint: { 'text-color': ['get', 'lab'], 'text-halo-color': '#000', 'text-halo-width': 2 } }, lb);
    if (o.focus) { // frame the core of this city's open network (long regional lines run off the edge), circles off
      map.setFilter('me', ['!=', ['get', 'ln'], 1]);
      const xs = [], ys = [], walk = c => { if (typeof c[0] === 'number') { xs.push(c[0]); ys.push(c[1]); } else c.forEach(walk); };
      const core = lines.filter(f => f.properties.s === 'b'); (core.length ? core : lines).forEach(f => walk(f.geometry.coordinates));
      const q = (a, t) => { a.sort((m, n) => m - n); return a[Math.min(a.length - 1, Math.max(0, Math.round(t * (a.length - 1))))]; };
      if (xs.length > 1) map.fitBounds([[q(xs, .03), q(ys, .03)], [q(xs, .97), q(ys, .97)]], { padding: 30, duration: 0, maxZoom: 12.5 });
    }
    map.fire('metrolines', { lines });
  });
}

// line names are written in the line's colour, lightened when it is too dark to read on black
function labelColour(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#fff';
  const n = parseInt(m[1], 16), rgb = [n >> 16, (n >> 8) & 255, n & 255], L = (.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]) / 255;
  if (L >= .45) return c;
  const k = Math.min(.7, (.45 - L) / .45 + .25);
  return 'rgb(' + rgb.map(v => Math.round(v + (255 - v) * k)).join(',') + ')';
}

// an airport pin: a coloured disc (new airport) or rounded square (new terminal) with a plane, drawn at 2x
function pinImage(col, square) {
  const S = 44, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.beginPath(); if (square) x.roundRect(3, 3, S - 6, S - 6, 9); else x.arc(S / 2, S / 2, S / 2 - 3, 0, 2 * Math.PI);
  x.fillStyle = col; x.fill(); x.lineWidth = 4; x.strokeStyle = '#000'; x.stroke();
  x.fillStyle = '#000'; x.translate(10, 10); x.fill(new Path2D(PLANE)); // drawn, not the ✈ character, which phones turn into an emoji
  return x.getImageData(0, 0, S, S);
}

function planeImage(col) {
  const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'), P = new Path2D(PLANE);
  x.translate(6, 6); x.scale(28 / 24, 28 / 24); x.lineWidth = 5; x.lineJoin = 'round'; x.strokeStyle = '#000'; x.stroke(P); x.fillStyle = col; x.fill(P);
  return x.getImageData(0, 0, 40, 40);
}

function bboxOf(g, cb) {
  let w = 180, s = 90, e = -180, n = -90;
  const walk = c => { if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
  walk(g.coordinates); const b = [[w, s], [e, n]]; if (cb) cb(b); return b;
}

function clearMaps() { OBS.forEach(o => o.disconnect()); OBS = []; if (LMAP) { LMAP.remove(); LMAP = null; } }
