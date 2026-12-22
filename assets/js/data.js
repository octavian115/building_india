/* data.js: load the JSON files in /data and turn them into one list of projects (ALL)
   with kilometres split by state and status. Shared helpers live here too. */
'use strict';
const DATA_BASE = 'data/';
const NC = { cache: 'no-cache' }; // check data files with the server on every visit (cheap 304 when unchanged) so updates show at once
const D = {}; // raw files: meta, places, projects, metro, airports, news, macro, states (geo)
let ALL = [], BY = {}, RT = {}, STATES = [], SN = {}, CAT = {}, PL = {}, PH = {}; // PH: project id -> its photo
const LBL = { b: 'Built', u: 'Under construction', p: 'Proposed' };
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const TODAY = new Date();

const fmt = n => Math.round(n).toLocaleString('en-IN');
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('en-IN');
const md = s => { if (!s) return '—'; const [y, m] = String(s).split('-'); return m ? MON[m - 1] + ' ' + y : y; };
const dmy = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return (d ? +d + ' ' : '') + MON[m - 1] + ' ' + y; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const stName = c => SN[c] || c;
const NM = k => PL[k] ? PL[k].name : k;
const D2R = Math.PI / 180;
const hav = (a, b) => { const dl = (b.lat - a.lat) * D2R, dn = (b.lon - a.lon) * D2R, x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
// Every project has its own page at <category>/<slug>/ (made by scripts/build_pages.py with the same rule).
const slugify = n => String(n).replace(/\(.*?\)/g, ' ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const purl = p => CAT[p.c].slug + '/' + p.slug + '/';
const monthsFromNow = ym => { if (!ym) return Infinity; const [y, m] = ym.split('-').map(Number); return (y - TODAY.getFullYear()) * 12 + (m - 1 - TODAY.getMonth()); };

async function loadAll() {
  const files = ['meta', 'places', 'projects', 'metro', 'airports', 'news', 'macro', 'geo/states'];
  const got = await Promise.all(files.map(f => fetch(DATA_BASE + f + '.json', NC).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); })));
  files.forEach((f, i) => D[f.replace('geo/', '')] = got[i]);
  // real road shapes from OpenStreetMap (scripts/build_routes.py); optional, maps fall back to straight lines
  D.routes = await fetch(DATA_BASE + 'geo/routes.json', NC).then(r => r.ok ? r.json() : null).catch(() => null);
  // creator videos shown on project pages; optional
  D.videos = await fetch(DATA_BASE + 'videos.json', NC).then(r => r.ok ? r.json() : null).catch(() => null);
  // one photo per project (data/photos.json, pictures in assets/photos); optional, cards fall back to the map drawing
  D.photos = await fetch(DATA_BASE + 'photos.json', NC).then(r => r.ok ? r.json() : null).catch(() => null);
  PH = Object.fromEntries((D.photos?.items || []).map(x => [x.project, x]));
  D.cities = await fetch(DATA_BASE + 'cities.json', NC).then(r => r.ok ? r.json() : null).catch(() => null);
  derive();
}

function derive() {
  SN = D.meta.states; PL = D.places.places;
  CAT = {}; for (const [k, v] of Object.entries(D.meta.categories)) CAT[k] = v;
  STATES = D.states.features.map(f => f.properties.st_nm).sort();
  ALL = [];
  // linear projects: expressways and freight corridors
  for (const r of D.projects.projects) {
    const p = { id: r.id, c: r.category, n: r.name, km: r.length_km, cost: r.cost, ag: r.agency, y: [r.approved, r.started], due: r.due, open: r.opening, pr: r.progress ?? 0, f: r.featured, tl: r.timeline, note: r.note, src: r.sources || [], ver: r.verified, ch: r.cost_history || null };
    let raw = 0;
    p.segs = r.segments.map(s => { const pts = s.via.map(k => PL[k]); let d = 0; for (let i = 1; i < pts.length; i++) d += hav(pts[i - 1], pts[i]); raw += d; return { s: s.status, k: s.via, pts, d }; });
    const f = (p.km || raw) / (raw || 1); if (!p.km) p.km = raw;
    p.bs = {}; const add = (st, s, v) => { const o = p.bs[st] || (p.bs[st] = { b: 0, u: 0, p: 0 }); o[s] += v; };
    for (const g of p.segs) { g.km = g.d * f; for (let i = 1; i < g.pts.length; i++) { const a = g.pts[i - 1], b = g.pts[i], v = hav(a, b) * f; if (a.state === b.state) add(a.state, g.s, v); else { add(a.state, g.s, v / 2); add(b.state, g.s, v / 2); } } }
    const ss = new Set(p.segs.map(g => g.s)); p.st = ss.size === 1 ? [...ss][0] : 'u'; if (p.st === 'b') p.pr = 100;
    p.kb = r.open_km ?? p.segs.filter(g => g.s === 'b').reduce((t, g) => t + g.km, 0); // sourced open km when known
    p.states = Object.keys(p.bs); ALL.push(p);
  }
  // metro systems
  for (const m of D.metro.systems) {
    const pl = PL[m.city]; if (!pl) { console.warn('metro city missing', m.city); continue; }
    let b = m.built_km, u = m.uc_km, pp = m.proposed_km, s = m.stations;
    if (m.lines) { b = u = pp = s = 0; for (const l of m.lines) { b += l.built_km; u += l.uc_km; pp += l.proposed_km; s += l.stations; } }
    const p = { id: m.id, c: 'me', n: m.name, city: m.city, cn: m.city_name || pl.name, area: m.area || '', at: pl, b, u, p: pp, s, lines: m.lines, f: m.featured, src: m.sources || [], ver: m.verified, ag: m.agency || 'Metro rail corporation', note: m.note };
    p.st = b > 0 ? 'b' : u > 0 ? 'u' : 'p'; p.pr = Math.round(100 * b / ((b + u + pp) || 1));
    p.states = [pl.state]; p.bs = { [pl.state]: { b, u, p: pp } }; ALL.push(p);
  }
  // airports: new (greenfield) airports and big new terminals; opened = when it took passengers, due = target
  for (const a of D.airports.airports) {
    const p = { id: a.id, c: 'ai', n: a.name, short: a.short || a.name, kind: a.kind || 'new', at: { lon: a.lon, lat: a.lat, state: a.state }, st: a.status, cap: a.capacity_mppa, cost: a.cost,
      opened: a.opened, due: a.status === 'b' ? a.opened : a.due, hl: a.headline, what: a.what, pr: a.progress ?? null, f: a.featured, note: a.note, src: a.sources || [], ver: a.verified, ag: a.kind === 'terminal' ? 'New terminal' : 'New airport' };
    p.states = [a.state]; ALL.push(p);
  }
  BY = {}; const seen = {};
  for (const p of ALL) { BY[p.id] = p; let sl = slugify(p.n) || p.id; if (seen[CAT[p.c].slug + sl]) sl += '-' + p.id; seen[CAT[p.c].slug + sl] = 1; p.slug = sl; }
  RT = {}; for (const f of D.routes?.features || []) (RT[f.properties.id] ||= []).push(f);
}

// City metro lines (scripts/build_metro.py), loaded only when a page draws them. null if missing.
let MGEO = null;
const metroGeo = () => MGEO || (MGEO = fetch(DATA_BASE + 'geo/metro.json', NC).then(r => r.ok ? r.json() : null).catch(() => null));

// Years for the replay map: approval, start of works, and first opening (from the timeline).
const YR = s => { const m = String(s ?? '').match(/(19|20)\d\d/); return m ? +m[0] : null; };
function years(p) {
  const opens = (p.tl || []).filter(t => t.state === 'done' && /open|inaugurat|operational|commission/i.test(t.text)).map(t => YR(t.date)).filter(Boolean);
  const open = opens.length ? Math.min(...opens) : YR(p.open) || (p.st === 'b' ? YR(p.due) : null);
  const start = p.y?.[1] || p.y?.[0] || (open ? open - 3 : null), appr = p.y?.[0] || start;
  return { appr, start, open };
}

// An airport's one-line status, e.g. "New terminal opened Mar 2025" (same rule as air_line() in scripts/build_pages.py)
const airLine = p => p.hl || (p.st === 'b' ? (p.kind === 'terminal' ? 'New terminal opened ' : 'Opened ') + md(p.opened)
  : (p.st === 'u' ? 'Under construction' : 'Approved') + (p.due ? ', opening ' + md(p.due) : ''));

// Share of a project that is open, being built and still planned (km), for its bar. Sourced open km wins over the segment estimate.
function split(p) {
  if (p.c === 'me') return { b: p.b, u: p.u, p: p.p };
  if (p.st === 'b') return { b: p.km || 1, u: 0, p: 0 };
  const planned = p.segs ? p.segs.filter(g => g.s === 'p').reduce((t, g) => t + g.km, 0) : 0;
  return { b: p.kb || 0, u: Math.max(0, p.km - (p.kb || 0) - planned), p: planned };
}

const inState = (p, st) => !st || p.states.some(c => stName(c) === st);

function stats(cat, st) {
  const o = { b: 0, u: 0, p: 0, n: { b: 0, u: 0, p: 0 }, s: 0, cap: { b: 0, u: 0, p: 0 }, cities: 0, cu: 0, cp: 0 };
  for (const p of ALL) {
    if (p.c !== cat || !inState(p, st)) continue;
    if (cat === 'ai') { o.n[p.st]++; o.cap[p.st] += p.cap || 0; continue; }
    for (const c in p.bs) { if (st && stName(c) !== st) continue; const v = p.bs[c]; o.b += v.b; o.u += v.u; o.p += v.p; }
    o.n[p.st]++;
    if (cat === 'me') { o.s += p.s; if (p.b > 0) o.cities++; if (p.u > 0) o.cu++; if (p.p > 0) o.cp++; }
  }
  return o;
}

// Opening soon: an announced opening month, or under construction and due within 15 months.
function openingSoon(st) {
  return ALL.filter(p => inState(p, st) && p.st !== 'b' && p.st !== 'p' && (p.open || monthsFromNow(p.due) <= 15) && monthsFromNow(p.open || p.due) >= -2)
    .map(p => ({ p, when: p.open || p.due })).sort((a, b) => a.when < b.when ? -1 : 1);
}

let FOL = []; try { FOL = JSON.parse(localStorage.getItem('bi-follow') || '[]'); } catch (e) {}
const saveF = () => { try { localStorage.setItem('bi-follow', JSON.stringify(FOL)); } catch (e) {} };
