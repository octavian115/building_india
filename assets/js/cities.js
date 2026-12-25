/* cities.js: the 3D city views (#cities, #city-<id>).
   Each city is one small PMTiles file cut from the Protomaps OpenStreetMap build (scripts/build_cities.sh),
   drawn tilted, with buildings raised to their height. Most Indian buildings have no height in
   OpenStreetMap, so those get an illustrative one between 7 and 19 m. Our tracked routes are drawn on top. */
'use strict';
const CITIES = () => D.cities?.cities || [];
const inBox = (b, lon, lat) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

// tracked projects inside a city's area: its metro system, routes that pass through, airports on site
function cityProjects(c) {
  const out = [], seen = new Set(), add = p => { if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); } };
  add(BY[c.metro]);
  for (const [id, fs] of Object.entries(RT)) if (BY[id] && fs.some(f => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates.flat() : f.geometry.coordinates).some(([x, y]) => inBox(c.bbox, x, y)))) add(BY[id]);
  for (const p of ALL) if (p.c === 'ai' && inBox(c.bbox, p.at.lon, p.at.lat)) add(p);
  return out;
}

// needs the road shapes, so on a first visit the list fills in with the map (mountCity)
const cityList = c => !D.states ? '<p class="note">Loading…</p>' : cityProjects(c).map(p => `<a href="${purl(p)}"><b>${esc(p.n)}</b>${pillOf(p)}</a>`).join('') || '<p class="note">None in this part of the city yet.</p>';

function citiesView(id) {
  const cs = CITIES(); if (!cs.length) return '<div class="wrap band">The city list could not load.</div>';
  const c = cs.find(x => x.id === id) || cs[0];
  return `<section class="band"><div class="wrap"><div class="hd2"><div><h1>India's cities in 3D</h1><p>Tilt and turn each city, with the projects we track drawn on top. Right-drag or use two fingers to tilt and turn.</p></div></div>
   <div class="cities" role="tablist" aria-label="Choose a city">${cs.map(x => `<a role="tab" href="#city-${x.id}" aria-selected="${x === c}">${esc(x.name)}</a>`).join('')}</div>
   <div class="atlas"><div class="mapbox city" id="map3d"></div><aside class="legend"><div><span class="note">3D city</span><h3>${esc(c.name)}</h3></div>
    <div class="cbtn"><button class="btn" id="spin">Fly around</button><button class="btn" id="flat">Flat view</button></div>
    <div><span class="note">Projects we track here</span><div class="mix" id="cprj" style="margin-top:8px">${cityList(c)}</div></div>
    <p class="note">Buildings: © OpenStreetMap contributors, via Protomaps. Only a small share of buildings in India have a recorded height; the rest are shown at an illustrative 7 to 19 m. Lines: lit is open, dashed is being built.</p></aside></div></div></section>`;
}

function mountCity(id) {
  const fig = $('map3d'), cs = CITIES(), c = cs.find(x => x.id === id) || cs[0]; if (!fig || !c) return;
  geo().catch(() => {}).then(() => { if (fig.isConnected && D.states) $('cprj').innerHTML = cityList(c); });
  Promise.all([mapLib(true), geo().catch(() => {})]).then(() => { if (fig.isConnected) cityMap(fig, c); }).catch(e => {
    console.error('3D map', e); if (fig.isConnected) fig.innerHTML = '<p class="mapnote">The 3D map could not load. Reload the page to try again.</p>'; });
}

function cityMap(fig, c) {
  const K = cssColours(), b = c.bbox, pad = .03;
  if (!PM_READY && window.pmtiles) { maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile); PM_READY = true; }
  const style = { version: 8, glyphs: ABS(VB + 'fonts/') + '{fontstack}/{range}.pbf', sprite: ABS(VB + 'sprites/dark'),
    light: { anchor: 'map', color: '#fff4e6', intensity: .45, position: [1.5, 210, 40] },
    sources: { city: { type: 'vector', url: 'pmtiles://' + ABS(DATA_BASE + 'cities/' + c.id + '.pmtiles'), attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>' } },
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': K.map } }] };
  const HIDE = /^(background|boundaries|places_country|places_region|roads_shields|address_label|pois|buildings)/;
  if (window.basemaps) style.layers.push(...basemaps.layers('city', basemaps.namedFlavor('dark'), { lang: 'en' }).filter(l => !HIDE.test(l.id)));
  // a height for every building: the OpenStreetMap one if recorded, else 7-19 m picked from the building's id
  const H = ['coalesce', ['get', 'height'], ['+', 7, ['*', 3, ['%', ['to-number', ['id'], 0], 5]]]];
  const placeLayer = style.layers.find(l => l.type === 'symbol')?.id;
  style.layers.splice(placeLayer ? style.layers.findIndex(l => l.id === placeLayer) : style.layers.length, 0,
    { id: 'b3d', type: 'fill-extrusion', source: 'city', 'source-layer': 'buildings', minzoom: 12.5,
      paint: { 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.5, H], 'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0], 'fill-extrusion-opacity': .92,
        'fill-extrusion-color': ['case', ['has', 'height'], ['interpolate', ['linear'], ['get', 'height'], 10, '#8d9bab', 80, '#e8f0fb'], '#5d6570'] } });
  fig.innerHTML = '<div class="lm"></div>';
  const map = new maplibregl.Map({ container: fig.firstChild, style, center: c.view.center, zoom: c.view.zoom, bearing: c.view.bearing, pitch: c.view.pitch,
    minZoom: 11, maxZoom: 17.5, maxPitch: 75, maxBounds: [[b[0] - pad, b[1] - pad], [b[2] + pad, b[3] + pad]], cooperativeGestures: true,
    attributionControl: { compact: true, customAttribution: 'Routes © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="#terms">Credits</a>' } });
  LMAP = map;
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left');
  let warned = false;
  map.on('error', e => { if (warned || !/pmtiles|city|fetch|404/i.test(String(e.error?.message || e.error))) return; warned = true;
    const n = document.createElement('p'); n.className = 'mapnote'; n.textContent = 'The 3D map for this city is not available right now. Try again later.'; fig.append(n); });
  map.on('load', () => {
    const fs = [];
    for (const [pid, list] of Object.entries(RT)) for (const f of list) if (f.properties.s !== 'p' && !f.properties.a) fs.push({ type: 'Feature', geometry: f.geometry, properties: { s: f.properties.s, id: pid } });
    map.addSource('rt', { type: 'geojson', data: { type: 'FeatureCollection', features: fs } });
    map.addLayer({ id: 'rt-glow', type: 'line', source: 'rt', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['match', ['get', 's'], 'b', K.b, K.u], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 6, 16, 26], 'line-opacity': .18, 'line-blur': 6 } });
    map.addLayer({ id: 'rt-line', type: 'line', source: 'rt', layout: { 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 's'], 'b', K.b, K.u], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 16, 6], 'line-dasharray': ['match', ['get', 's'], 'u', ['literal', [2, 1.2]], ['literal', [1, 0]]] } });
    map.on('click', 'rt-line', e => { const p = BY[e.features[0]?.properties.id]; if (p) location.href = purl(p); });
    map.on('mouseenter', 'rt-line', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'rt-line', () => { map.getCanvas().style.cursor = ''; });
  });
  let spin = false;
  const turn = () => { if (spin) map.rotateTo((map.getBearing() + 45) % 360, { duration: 7000, easing: t => t }); };
  map.on('moveend', turn);
  const stop = () => { if (!spin) return; spin = false; map.stop(); $('spin').textContent = 'Fly around'; };
  map.on('mousedown', stop); map.on('touchstart', stop); map.on('wheel', stop);
  $('spin').onclick = () => { if (spin) return stop(); spin = true; $('spin').textContent = 'Stop'; turn(); };
  $('flat').onclick = () => { stop(); const f = map.getPitch() > 10; map.easeTo({ pitch: f ? 0 : c.view.pitch, bearing: f ? 0 : c.view.bearing, duration: 900 }); $('flat').textContent = f ? '3D view' : 'Flat view'; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) $('spin').hidden = true;
  const ro = new ResizeObserver(() => map.resize()); ro.observe(fig); OBS.push(ro);
}
