/* vande.js: the Vande Bharat page (#vande-bharat). Every route running today, chair car and sleeper,
   drawn on the map through its stops. Tap a route on the map or in the list for its timings, stops,
   distance, speed and launch date; #vb-<id> opens the page with that route chosen.
   Data: data/vande_bharat.json (by hand, checked monthly against Wikipedia's list by
   scripts/check_vande_bharat.py). */
'use strict';
const VBC = { chair: '#7cc4ff', sleeper: '#ffd27a' }; // chair car blue, sleeper gold
const VBN = { chair: 'Chair car', sleeper: 'Sleeper' };
const ZONES = { NR: 'Northern Railway', WR: 'Western Railway', CR: 'Central Railway', SR: 'Southern Railway', ER: 'Eastern Railway', SER: 'South Eastern Railway', SCR: 'South Central Railway',
  SCoR: 'South Coast Railway', SWR: 'South Western Railway', SECR: 'South East Central Railway', ECR: 'East Central Railway', ECoR: 'East Coast Railway', NER: 'North Eastern Railway',
  NFR: 'Northeast Frontier Railway', NWR: 'North Western Railway', NCR: 'North Central Railway', WCR: 'West Central Railway' };
const VS = { kind: { chair: 1, sleeper: 1 }, sel: '', q: '', f: '', all: false, year: 0 }; // f: list filter '' | chair | sleeper
let VBD = null; // data/vande_bharat.json once loaded, with derived fields

const vbData = () => VBD ? Promise.resolve(VBD) : fetch(DATA_BASE + 'vande_bharat.json', NC).then(r => { if (!r.ok) throw new Error('vande_bharat ' + r.status); return r.json(); }).then(d => (VBD = vbDerive(d)));

const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const hm = m => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// "Mon Tue Wed Fri Sat Sun" -> "Not on Thursdays"; all seven -> "Daily"
const runs = d => { const on = DAYS.filter(x => (d || '').includes(x)); if (!on.length) return ''; if (on.length === 7) return 'Daily';
  const off = DAYS.filter(x => !on.includes(x)); return on.length >= 4 ? 'Not on ' + off.map(x => ({ Mon: 'Mondays', Tue: 'Tuesdays', Wed: 'Wednesdays', Thu: 'Thursdays', Fri: 'Fridays', Sat: 'Saturdays', Sun: 'Sundays' })[x]).join(' or ') : on.join(', '); };

function vbDerive(d) {
  const ST = d.stations;
  for (const r of d.routes) {
    for (const t of r.trains) { // journey time from the timetable: each stop is [code, arrive, depart, km, day]
      const a = t.stops[0], z = t.stops[t.stops.length - 1];
      t.dep = a[2]; t.arr = z[1]; t.min = (z[4] - a[4]) * 1440 + mins(z[1]) - mins(a[2]);
      t.km = z[3] - a[3]; t.from = a[0]; t.to = z[0];
    }
    const t0 = r.trains[0];
    r.km = r.km || t0.km; r.min = Math.min(...r.trains.map(t => t.min)); r.avg = r.km / (r.min / 60);
    r.path = t0.stops.map(s => s[0]).filter(c => ST[c]);
    r.from = t0.from; r.to = t0.to;
    r.y = +String(r.launched).slice(0, 4);
    r.cities = [...new Set(t0.stops.map(s => (ST[s[0]] || {}).n || s[0]))];
  }
  d.routes.sort((a, b) => (a.launched < b.launched ? -1 : 1));
  d.byId = Object.fromEntries(d.routes.map(r => [r.id, r]));
  return d;
}
const vbName = c => (VBD.stations[c] || {}).n || c;
const vbRunning = () => VBD.routes.filter(r => r.status === 'running');

function vbView() {
  if (!VBD) return '<div class="wrap band">Loading…</div>';
  const R = vbRunning(), ch = R.filter(r => r.kind === 'chair'), sl = R.filter(r => r.kind === 'sleeper');
  const trains = R.reduce((t, r) => t + r.trains.length, 0), stn = new Set(R.flatMap(r => r.trains.flatMap(t => t.stops.map(s => s[0])))).size;
  const y0 = Math.min(...R.map(r => r.y)), y1 = TODAY.getFullYear();
  return `<section class="band"><div class="wrap"><div class="hd2"><div><h1>Vande Bharat</h1><p>Every Vande Bharat train running today: the day-time chair cars and the new overnight sleepers. Tap a route on the map or in the list for its timings, stops and speed.</p></div></div>
   <div class="atlas vbatlas"><div class="mapbox" id="map"></div><aside class="legend" id="vbside">${vbSide()}</aside></div>
   <div class="replay vbr"><div class="rh"><b>Watch the network grow</b><span id="vry">Today</span></div>
    <div class="rc"><button class="btn rp" id="vplay" aria-label="Play the years">Play</button><input type="range" id="vrr" min="${y0}" max="${y1}" value="${VS.year || y1}" style="--v:${VS.year ? 100 * (VS.year - y0) / (y1 - y0) : 100}%" aria-label="Year"></div>
    <p class="note" id="vrk">The first Vande Bharat ran New Delhi to Varanasi in February ${y0}. Drag back in time to see each year's new routes.</p></div></div></section>
  <section class="band sbar"><div class="wrap"><div class="hd2"><div><h2 id="vlh"></h2><p>Fastest average speed first within each kind. Tap a route to see it on the map.</p></div></div>
   <div class="ptools"><label class="srch"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2"/></svg>
    <input id="vq" type="search" placeholder="Search a city or station, e.g. Pune" value="${esc(VS.q)}" aria-label="Search Vande Bharat routes" autocomplete="off"></label><div class="fl" id="vfl" role="group" aria-label="Filter by kind"></div></div>
   <div class="plist" id="vlist"></div><div id="vmore"></div>
   <p class="note" style="margin-top:18px">${trains} trains (${R.length} routes, each run both ways) calling at ${stn} stations. Timings are from the Indian Railways timetable and can change; check <a href="https://enquiry.indianrail.gov.in/mntes/">NTES</a> or IRCTC before you travel. Route list checked ${dmy(VBD.checked)} against the <a href="${esc(VBD.sources[0].url)}">Ministry of Railways</a> list and later launches. ${sl.length} sleeper and ${ch.length} chair-car routes. Spot something missing? <a href="#method-fix">Tell us</a>.</p></div></section>`;
}

// the panel beside the map: network totals, or the chosen route's details
function vbSide() {
  const r = VBD.byId[VS.sel];
  if (r) return vbDetail(r);
  const R = vbRunning(), n = k => R.filter(r => r.kind === k).length;
  const fast = [...R].sort((a, b) => b.avg - a.avg)[0], long = [...R].sort((a, b) => b.km - a.km)[0];
  const next = VBD.next || [];
  return `<div><span class="note">Running today</span><h3>${R.length} routes</h3></div>
   <div class="lg">${['chair', 'sleeper'].map(k => `<button class="tg" data-vk="${k}" aria-pressed="${!!VS.kind[k]}"><span class="sw vb" style="--lc:${VBC[k]}"></span><span>${VBN[k]}<small>${k === 'chair' ? 'Day trains, seats only' : 'Overnight, with berths'}</small></span><span class="v">${n(k)}</span></button>`).join('')}</div>
   <div class="kv"><div><b>${fmt(R.reduce((t, r) => t + r.km, 0))} km</b><span>of routes, added up</span></div><div><b>${fmt(R.reduce((t, r) => t + r.trains.length, 0))}</b><span>trains, counting each direction</span></div>
    <div><b>${fmt(fast.avg)} km/h</b><span>fastest average: <a href="#vb-${fast.id}">${esc(fast.name)}</a></span></div><div><b>${fmt(long.km)} km</b><span>longest: <a href="#vb-${long.id}">${esc(long.name)}</a></span></div></div>
   ${next.length ? `<p class="note"><b style="color:#fff">Coming next:</b> ${next.map(r => `${esc(r.name)}: ${esc(r.note || '')} (<a href="${esc(r.sources[0].url)}" target="_blank" rel="noopener">${esc(r.sources[0].label)}</a>)`).join('; ')}.</p>` : ''}
   <p class="note">Lines are drawn through each train's stops, not along the track. Tap a kind to show or hide it.</p>`;
}

function vbDetail(r) {
  const stops = t => `<ol class="vstops">${t.stops.map((s, i) => `<li><span>${esc(vbName(s[0]))}</span><time>${i ? esc(s[1]) : ''}${i && i < t.stops.length - 1 ? ' · ' : ''}${i < t.stops.length - 1 ? esc(s[2]) : ''}${s[4] ? ` <small>+${s[4]}</small>` : ''}</time></li>`).join('')}</ol>`;
  const trow = t => `<div class="vtr"><div><b>${esc(t.no)}</b> ${esc(vbName(t.from))} → ${esc(vbName(t.to))}</div>
    <div class="vt"><span><b>${esc(t.dep)}</b> departs</span><span><b>${esc(t.arr)}</b> arrives${t.stops[t.stops.length - 1][4] ? ' next day' : ''}</span><span><b>${hm(t.min)}</b></span></div>
    <small>${esc(runs(t.days))}${t.stops.length > 2 ? ` · ${t.stops.length - 2} stops` : ''}</small>
    <details><summary>Every stop and time</summary>${stops(t)}</details></div>`;
  return `<div class="vhd"><button class="zb" data-vsel="" aria-label="Back to all routes">‹ All routes</button><span class="pill" style="background:${VBC[r.kind]}26;color:${VBC[r.kind]}">${VBN[r.kind]}</span></div>
   <div><h3>${esc(r.name)}</h3><p class="note" style="margin:4px 0 0">Running since ${dmy(r.launched)}${r.zone ? ` · ${esc(ZONES[r.zone] || r.zone)}` : ''}</p></div>
   <div class="kv"><div><b>${fmt(r.km)} km</b><span>end to end${r.km_note ? ` <abbr title="${esc(r.km_note)}">ⓘ</abbr>` : ''}</span></div><div><b>${hm(r.min)}</b><span>fastest run</span></div><div><b>${fmt(r.avg)} km/h</b><span>average speed${r.max_kmh ? `, top ${r.max_kmh}` : ''}</span></div><div><b>${r.cars || '—'}</b><span>coaches</span></div></div>
   ${r.trains.map(trow).join('')}
   ${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}
   <p class="note">Sources: ${r.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ')}</p>`;
}

const VLIST_N = 12;
function vbList() {
  const box = $('vlist'); if (!box || !VBD) return;
  const q = VS.q.trim().toLowerCase(), R = vbRunning();
  const hay = r => [r.name, ...r.cities, ...r.trains.map(t => t.no)].join(' ').toLowerCase();
  const L = R.filter(r => (!VS.f || r.kind === VS.f) && (!q || hay(r).includes(q))).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'sleeper' ? -1 : 1) || b.avg - a.avg);
  const cnt = k => R.filter(r => !k || r.kind === k).length, n = VS.all || q ? L.length : Math.min(VLIST_N, L.length);
  $('vfl').innerHTML = [['', 'All'], ['sleeper', 'Sleeper'], ['chair', 'Chair car']].map(([k, l]) => `<button class="chip" data-vf="${k}" aria-pressed="${VS.f === k}">${k ? `<span class="dot" style="background:${VBC[k]}"></span>` : ''}${l} <small>${cnt(k)}</small></button>`).join('');
  $('vlh').textContent = L.length === R.length ? `${R.length} routes` : `${L.length} of ${R.length} routes`;
  box.innerHTML = L.slice(0, n).map(r => `<a class="prow${r.id === VS.sel ? ' on' : ''}" href="#vb-${r.id}" data-vsel="${r.id}"><span class="dot" style="background:${VBC[r.kind]}" title="${VBN[r.kind]}"></span>
    <span class="pn"><b>${esc(r.name)}</b><small>${fmt(r.km)} km · ${hm(r.min)} · ${r.trains.map(t => esc(t.no)).join(' / ')}</small></span>
    <span class="pw"><b class="g" style="color:${VBC[r.kind]}">${fmt(r.avg)} km/h</b><small>Since ${md(r.launched.slice(0, 7))}</small></span></a>`).join('') || `<div class="empty">No route stops at “${esc(VS.q)}”. Try a big city such as Pune or Patna.</div>`;
  $('vmore').innerHTML = L.length > n ? `<button class="more" data-vmore="1">Show all ${L.length}</button>` : VS.all && L.length > VLIST_N && !q ? '<button class="more" data-vmore="0">Show fewer</button>' : '';
}

// map layers: one line per route through its stops, end stations as dots, the chosen route's stops named
function vbLayers(map, o, K) {
  const ST = VBD.stations, R = VBD.routes.filter(r => r.status === 'running');
  const feats = R.map(r => ({ type: 'Feature', properties: { id: r.id, k: r.kind, y: r.y, c: VBC[r.kind],
    tip: `<b>${esc(r.name)}</b><br>${VBN[r.kind]} · ${fmt(r.km)} km · ${hm(r.min)}<br>${fmt(r.avg)} km/h average · since ${md(r.launched.slice(0, 7))}<br><small>Tap for timings and stops</small>` },
    geometry: { type: 'LineString', coordinates: r.path.map(c => [ST[c].lon, ST[c].lat]) } }));
  const ends = new Map(); for (const r of R) for (const c of [r.from, r.to]) if (ST[c]) ends.set(c, pt(ST[c].lon, ST[c].lat, { n: ST[c].city || ST[c].n, id: c }));
  map.addSource('vb', { type: 'geojson', data: fc(feats) });
  map.addSource('vbe', { type: 'geojson', data: fc([...ends.values()]) });
  map.addSource('vbs', { type: 'geojson', data: fc([]) });
  const W = (a, b) => ['interpolate', ['linear'], ['zoom'], 4, a, 10, b];
  map.addLayer({ id: 'vb-case', type: 'line', source: 'vb', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#000', 'line-opacity': .55, 'line-width': W(3.6, 7) } });
  map.addLayer({ id: 'vb-line', type: 'line', source: 'vb', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['case', ['==', ['get', 'k'], 'sleeper'], 2, 1] },
    paint: { 'line-color': ['get', 'c'], 'line-opacity': .8, 'line-width': W(1.6, 3.5) } });
  map.addLayer({ id: 'vb-sel', type: 'line', source: 'vb', filter: ['==', ['get', 'id'], ''], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': W(4.5, 8) } });
  map.addLayer({ id: 'vb-hit', type: 'line', source: 'vb', paint: { 'line-color': '#fff', 'line-opacity': 0, 'line-width': 16 } });
  map.addLayer({ id: 'vbe', type: 'circle', source: 'vbe', paint: { 'circle-radius': W(2.6, 5), 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 1.2 } });
  map.addLayer({ id: 'vbe-lb', type: 'symbol', source: 'vbe', minzoom: 4.6, layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [.6, 0], 'text-optional': true, 'text-padding': 4 },
    paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'vbs', type: 'circle', source: 'vbs', paint: { 'circle-radius': 4, 'circle-color': '#000', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'vbs-lb', type: 'symbol', source: 'vbs', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 12.5, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .8, 'text-optional': true },
    paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.8 } });

  // what is shown: the kinds switched on, routes launched by the chosen year, and the chosen route on top
  map.vbShow = (fit) => {
    const r = VBD.byId[VS.sel], kinds = ['any', ...Object.keys(VS.kind).filter(k => VS.kind[k]).map(k => ['==', ['get', 'k'], k])];
    const f = ['all', ['any', ...kinds.slice(1), ['==', ['get', 'id'], VS.sel || '-']], ...(VS.year ? [['<=', ['get', 'y'], VS.year]] : [])];
    for (const l of ['vb-case', 'vb-line', 'vb-hit']) map.setFilter(l, f);
    map.setFilter('vb-sel', ['==', ['get', 'id'], r ? r.id : '']);
    map.setPaintProperty('vb-line', 'line-opacity', r ? .22 : .8);
    map.getSource('vbs').setData(fc(r ? r.trains[0].stops.filter(s => ST[s[0]]).map(s => pt(ST[s[0]].lon, ST[s[0]].lat, { n: ST[s[0]].n, c: VBC[r.kind] })) : []));
    map.setLayoutProperty('vbe-lb', 'visibility', r ? 'none' : 'visible');
    if (r && fit) { const xs = r.path.map(c => ST[c].lon), ys = r.path.map(c => ST[c].lat);
      map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 50, bottom: 40, left: 50, right: 50 }, maxZoom: 8, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700 }); }
  };
  map.vbShow(true);
  if (VS.sel) map.once('idle', () => map.vbShow(true)); // again once the map has its final size
}

// choose a route (or none): redraw the side panel, the list and the map; keep the address shareable
function vbPick(id, fit = true) {
  const was = VS.sel;
  VS.sel = id && VBD.byId[id] ? id : '';
  if (was && !VS.sel && fit && LMAP) LMAP.fitBounds(IND, { padding: 18, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700 }); // back to all of India
  history.replaceState(null, '', VS.sel ? '#vb-' + VS.sel : '#vande-bharat');
  const s = $('vbside'); if (s) s.innerHTML = vbSide();
  vbList(); if (LMAP && LMAP.vbShow) LMAP.vbShow(fit);
}

let VRT = 0;
function vbYear(y) {
  const r = $('vrr'); if (!r) return;
  const now = y >= +r.max; VS.year = now ? 0 : y;
  r.value = y; r.style.setProperty('--v', (100 * (y - r.min) / (r.max - r.min)) + '%');
  $('vry').textContent = now ? 'Today' : y;
  const R = vbRunning(), on = R.filter(x => x.y <= y), add = R.filter(x => x.y === y);
  $('vrk').innerHTML = now ? `${R.length} routes running today. Drag back in time to see each year's new routes.`
    : `By the end of ${y}: ${on.length} routes. New that year: ${add.length ? add.slice(0, 6).map(x => `<a href="#vb-${x.id}">${esc(x.name)}</a>`).join(', ') + (add.length > 6 ? ` and ${add.length - 6} more` : '') : 'none'}.`;
  if (LMAP && LMAP.vbShow) LMAP.vbShow(false);
}
function vbStop() { if (VRT) { clearInterval(VRT); VRT = 0; const b = $('vplay'); if (b) b.textContent = 'Play'; } }

function renderVb(id) {
  vbStop();
  if (!VBD) { $('main').innerHTML = vbView(); vbData().then(() => renderVb(id)).catch(e => { console.error(e); $('main').innerHTML = '<div class="wrap band">The Vande Bharat data could not load. Reload the page to try again.</div>'; }); return; }
  VS.sel = id && VBD.byId[id] ? id : '';
  const r = VBD.byId[VS.sel];
  $('main').innerHTML = vbView(); vbList();
  document.title = (r ? r.name + ' Vande Bharat' : 'Vande Bharat routes') + ' · India Under Construction';
  renderNav('vande-bharat');
  mapInto($('map'), { cats: [], show: S.show, vb: true, onVb: id => vbPick(id) });
  if (VS.year) vbYear(VS.year);
}

document.addEventListener('click', e => {
  if (!$('vbside')) return;
  const k = e.target.closest('[data-vk]');
  if (k) { const v = k.dataset.vk; VS.kind[v] = VS.kind[v] ? 0 : 1; if (!VS.kind.chair && !VS.kind.sleeper) VS.kind[v] = 1; vbPick(VS.sel, false); return; }
  const s = e.target.closest('[data-vsel]');
  if (s) { e.preventDefault(); vbPick(s.dataset.vsel); if (s.closest('#vlist')) $('map').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const a = e.target.closest('#vbside a[href^="#vb-"], #vrk a[href^="#vb-"]');
  if (a) { e.preventDefault(); vbPick(a.getAttribute('href').slice(4)); return; }
  const f = e.target.closest('[data-vf]');
  if (f) { VS.f = f.dataset.vf; VS.all = false; vbList(); return; }
  const m = e.target.closest('[data-vmore]');
  if (m) { VS.all = m.dataset.vmore === '1'; vbList(); return; }
  if (e.target.closest('#vplay')) {
    if (VRT) return vbStop();
    const r = $('vrr'); let y = +r.value >= +r.max ? +r.min : +r.value;
    $('vplay').textContent = 'Pause'; vbYear(y);
    VRT = setInterval(() => { y++; if (!$('vrr')) return vbStop(); vbYear(y); if (y >= +r.max) vbStop(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1600 : 1000);
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'vq') { VS.q = e.target.value; vbList(); }
  if (e.target.id === 'vrr') { vbStop(); vbYear(+e.target.value); }
});
