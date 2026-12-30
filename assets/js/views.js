/* views.js: each page is a function that returns HTML. app.js puts it in <main> and wires the map and charts. */
'use strict';
const S = { state: '', show: { b: 1, u: 1, p: 1 }, cats: ['ex', 'me', 'fr', 'ai'], kind: '', q: '', f: '', all: false }; // kind: airports page filter, '' | 'new' | 'terminal'; q, f, all: project list search, status and Show all
const SLUG = () => Object.fromEntries(Object.entries(CAT).map(([k, v]) => [v.slug, k]));

// category marks: shape, not colour, because colour on this site always means status
const ICON = {
  ex: '<path d="M8 3L4 21M16 3l4 18M12 4v3M12 10.5v3M12 17v3"/>', me: '<path d="M7 4h10a2 2 0 012 2v9a3 3 0 01-3 3H8a3 3 0 01-3-3V6a2 2 0 012-2zM5 11h14M8 18l-2 3M16 18l2 3M9 14.5h.01M15 14.5h.01"/>',
  fr: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7zM3 16h18M7 19h.01M17 19h.01"/>', ai: '' };
const icon = c => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${c === 'ai' ? `<path d="${PLANE}" fill="currentColor" stroke="none"/>` : ICON[c]}</svg>`;
const partText = p => `Partly open: ${p.segs.find(g => g.pt).pt}`; // a stretch still being built that already takes some traffic, e.g. "small vehicles only"
const pill = st => `<span class="pill ${st}">${LBL[st]}</span>`;
const pillOf = p => p.c === 'me' && p.b > 0 ? '<span class="pill b">Running</span>' : p.lb ? `<span class="pill b">${esc(p.lb)}</span>` : pill(p.st); // a metro system is never finished, so not "Built"
const chk = p => p.ver ? `<span class="chk ok" title="This entry was checked against its sources">Checked ${dmy(p.ver)}</span>` : `<span class="chk no" title="Not yet checked against official sources">Not yet verified</span>`;
const len = p => p.c === 'ai' ? `${p.cap} million passengers a year` : p.c === 'me' ? `${fmt(p.b + p.u + p.p)} km network` : `${fmt(p.km)} km`;
const stack = o => { const t = o.b + o.u + o.p || 1; return `<div class="stack3">${['b', 'u', 'p'].map(s => `<i class="${s}" style="width:${100 * o[s] / t}%"></i>`).join('')}</div>`; };
const stateSel = id => `<select class="sel" id="${id}" aria-label="Choose a state"><option value="">All India</option>${STATES.map(n => `<option ${n === S.state ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;

// A project's photo. Airports open with it, because a terminal is a building worth seeing; on every other page
// it sits low down, beside the creator videos. Lists and cards always use the map drawing.
const photoCredit = x => `Photo: ${esc(x.by)}${x.released ? `, released ${md(x.released)}` : x.date ? `, ${md(x.date)}` : ''}`;
function photoFig(p, low) {
  const x = PH[p.id];
  if (!x) return '';
  return `<figure class="${low ? 'shot' : 'lead'}"><img src="assets/photos/${p.id}.webp" srcset="assets/photos/${p.id}-s.webp 640w, assets/photos/${p.id}.webp 1280w" sizes="${low ? '(max-width:600px) 84vw, 480px' : '(max-width:900px) 94vw, 600px'}"${low ? ' loading="lazy"' : ''} alt="${esc(p.n)}: ${esc(x.caption)}" width="1280" height="800">
   <figcaption>${esc(x.caption)}. <span>${photoCredit(x)}. <a href="${esc(x.license_url)}" target="_blank" rel="noopener">${esc(x.license)}</a>. <a href="${esc(x.source)}" target="_blank" rel="noopener">Source</a></span></figcaption></figure>`;
}

function card(p) {
  const when = p.c === 'me' ? `<b>${p.s}</b> stations open` : p.c === 'ai' ? (p.st === 'b' ? `Opened <b>${md(p.opened)}</b>` : p.due ? `Due <b>${md(p.due)}</b>` : '') : p.st === 'b' ? `Opened <b>${md(p.due)}</b>` : p.st === 'p' || !(p.open || p.due) ? '' : `Due <b>${md(p.open || p.due)}</b>`;
  const done = p.c === 'ai' ? `${p.cap} million passengers a year` : p.c === 'me' ? `${fmt(p.b)} of ${fmt(p.b + p.u + p.p)} km open` : p.st === 'u' && p.kb ? `${fmt(p.kb)} of ${fmt(p.km)} km open` : `${fmt(p.km)} km`;
  return `<a class="card" href="${purl(p)}">${CH.map(p)}<div class="in"><div class="meta">${pillOf(p)}<span>${when}</span></div><h3>${esc(p.n)}</h3>
  ${p.c === 'ai' ? '' : stack(split(p))}
  <div class="meta"><span>${icon(p.c)}${done}</span></div></div></a>`;
}

function toggles(cat, o) {
  const u = cat === 'ai' ? '' : ' km', v = st => cat === 'ai' ? o.n[st] : fmt(o[st]);
  const sub = {
    b: cat === 'me' ? `${o.s} stations open` : cat === 'ai' ? `${fmt1(o.cap.b)} million passengers a year` : `${o.n.b} projects fully open`,
    u: cat === 'ai' ? `${fmt1(o.cap.u)} million passengers a year` : cat === 'me' ? `in ${o.cu} ${o.cu === 1 ? 'city' : 'cities'}` : `${o.n.u} projects`,
    p: cat === 'ai' ? `${fmt1(o.cap.p)} million passengers a year` : cat === 'me' ? `in ${o.cp} ${o.cp === 1 ? 'city' : 'cities'}` : `${o.n.p} projects`
  };
  return `<div class="lg">${['b', 'u', 'p'].map(st => `<button class="tg" data-tg="${st}" aria-pressed="${!!S.show[st]}">${cat === 'me' || cat === 'ai' ? `<span class="dot ${st}"></span>` : `<span class="sw ${st}"></span>`}<span>${LBL[st]}<small>${sub[st]}</small></span><span class="v">${v(st)}${u}</span></button>`).join('')}</div>`;
}

/* ---------- home ---------- */
function ladder() {
  const I = D.macro.income, g = I.india_gni_pc.value, T = I.thresholds_fy27, MAX = 6000, X = v => (100 * v / MAX).toFixed(2) + '%';
  const pct = Math.round(100 * (g - T.lmic_min) / (T.umic_min - T.lmic_min));
  return `<div class="ladder" aria-label="India's income per person compared with the World Bank income groups">
   <div class="row"><div class="big">$${fmt(g)}<small>income per person, ${I.india_gni_pc.year}</small></div>
   <p class="mut" style="max-width:40ch">Upper-middle income starts at <b style="color:var(--b)">$${fmt(T.umic_min)}</b>. India has been lower-middle income since ${I.india_lmic_since} and is <b style="color:#fff">${pct}%</b> of the way across that band, <b style="color:#fff">$${fmt(T.umic_min - g)}</b> to go.</p></div>
   <div class="scale"><div class="track"><i class="seg-l" style="width:${X(T.lmic_min)}"></i><i class="seg-m" style="width:${X(T.umic_min - T.lmic_min)}"></i><i class="seg-u" style="flex:1"></i></div>
    <div class="th" style="left:${X(T.umic_min)}"><span>Upper-middle $${fmt(T.umic_min)}</span></div>
    <div class="mk" id="mk" data-to="${X(g)}" style="left:${X(1100)}"><span>India $${fmt(g)}</span></div>
    <span class="ax" style="left:${X(T.lmic_min / 2)}">Low</span><span class="ax" style="left:${X((T.lmic_min + T.umic_min) / 2)}">Lower-middle</span><span class="ax axu">Upper-middle</span></div>
   <p class="src">GNI per person, World Bank Atlas method; income groups for FY2027. <a href="${I.sources[0].url}">World Bank</a></p></div>`;
}

// Headline numbers: now, and how much of it is new since the first year (white = then, mint = added since).
function kpis() {
  return `<div class="kpis">${D.macro.indicators.filter(i => i.id !== 'pace').map(i => {
    const pc = i.unit === '%', a = i.from.value, b = i.to.value, x = a ? b / a : 0, u = pc ? '%' : '';
    const grew = pc ? `up from ${fmt1(a)}%` : !a ? 'from zero' : `${fmt1(x)} times the ${i.from.year} figure`;
    return `<div class="kpi"><span>${esc(i.label)}</span><b>${fmt1(b)}${u}${pc || i.unit === 'airports' ? '' : `<small>${esc(i.unit)}</small>`}</b>
     <div class="grow" role="img" aria-label="${fmt1(a)}${u} in ${i.from.year}, ${fmt1(b)}${u} now"><i style="width:${100 * a / b * (pc ? b / 100 : 1)}%"></i><i class="new" style="width:${100 * (b - a) / b * (pc ? b / 100 : 1)}%"></i></div>
     <p><em>${grew}</em><br>${fmt1(a)}${u} in ${i.from.year}, now as of ${i.to.as_of}${i.to.note ? ', ' + esc(i.to.note) : ''}. <a href="${esc(i.source.url)}">${esc(i.source.label)}</a></p></div>`; }).join('')}</div>`;
}

function project(g, t, from = 2025, to = 2050) {
  const I = D.macro.income; let v = I.india_gni_pc.value, th = I.thresholds_fy27.umic_min; const a = [[from, v]], b = [[from, th]]; let cross = null;
  for (let y = from + 1; y <= to; y++) { v *= 1 + g / 100; th *= 1 + t / 100; a.push([y, v]); b.push([y, th]); if (!cross && v >= th) cross = y; }
  return { a, b, cross };
}

function drawChart(el, kind, opt = {}) {
  const w = el.clientWidth || 600, h = el.clientHeight || 360, I = D.macro.income;
  const money = v => '$' + fmt(v);
  if (kind === 'capex') {
    const s = D.macro.capex.series; el.innerHTML = CH.bars({ w, h, data: s, yfmt: v => '₹' + fmt1(v), hi: new Set(s.slice(w < 520 ? -1 : -3).map(x => x[0])), color: '#ffd27a', dim: '#555', top: fmt1 });
  } else if (kind === 'proj') {
    const g = opt.g ?? 5.7, t = opt.t ?? 1.8, P = project(g, t, 2025, 2045), top = Math.max(...P.a.map(x => x[1]), ...P.b.map(x => x[1]));
    el.innerHTML = CH.line({ w, h, x0: 2010, x1: 2045, y0: 0, y1: Math.ceil(top / 2000) * 2000, yfmt: money, xticks: [2010, 2020, 2030, 2040],
      lines: [{ pts: I.umic_line.filter(p => p[0] >= 2010).concat(P.b.slice(1)), color: '#7fe3a5', dash: '6 5', width: 2 }, { pts: I.series.filter(p => p[0] >= 2010), color: '#fff', width: 3 }, { pts: P.a, color: '#ffd27a', width: 3, dash: '2 6' }],
      marks: P.cross ? [{ x: P.cross, y: P.a.find(x => x[0] === P.cross)[1], label: 'Crosses ~' + P.cross, color: '#ffd27a', left: P.cross > 2038, dy: -12 }] : [] });
  }
}

function calc() {
  return `<div class="calc">
   <div><span class="note">The road ahead</span><div class="out" id="cy">~2039</div><p class="mut" id="cx" style="margin-top:12px;max-width:44ch"></p>
    <label>India's income growth in US dollars, per year <b id="gv">5.7%</b><input type="range" id="g" min="2" max="12" step=".1" value="5.7"></label>
    <label>Rise in the upper-middle income line, per year <b id="tv">1.8%</b><input type="range" id="t" min="0" max="4" step=".1" value="1.8"></label>
    <div class="presets" role="group" aria-label="Scenarios"><button class="chip" data-pre="4,1.8">Slower, 4%</button><button class="chip" data-pre="5.7,1.8" aria-pressed="true">Recent trend, 5.7%</button><button class="chip" data-pre="8,1.8">Faster, 8%</button><button class="chip" data-pre="10,1.8">Very fast, 10%</button></div>
    <p class="note" style="margin-top:14px">Dollar growth mixes real growth, inflation and the rupee's exchange rate. The World Bank reclassifies each July using the previous year's income. This is arithmetic for exploring, not a forecast.</p></div>
   <div class="stick" style="position:relative;top:0;height:420px"><h3>Projected income per person and the line to cross, US$</h3><div class="chart" id="cc"></div></div></div>`;
}

// The top of the home page is the map itself: headline and controls beside it, the year replay under it.
// On a first visit it plays the build-out once (autoReplay in app.js). Redrawn whole when a filter changes.
// The headline is written in index.html, so it shows before any script or data arrives.
const HCOPY = document.querySelector('.hcopy')?.outerHTML || '';
function homeAtlas() {
  const st = S.state;
  return `<section class="hero" id="atlas"><div class="wrap hgrid">
   ${HCOPY}
   <div class="hmap"><div class="mapbox" id="map"></div>
    <div class="yrbox${st ? ' st' : ''}" aria-live="off"><b id="ry">${st ? esc(st) : 'Today'}</b><span id="rk">${nowLine()}</span></div>
    ${replay()}</div>
   <div class="hctl"><form class="find" id="find" role="search"><input id="q" type="search" placeholder="Search a project, city or state" aria-label="Search projects" autocomplete="off">${stateSel('hs')}<div class="res" id="res"></div></form>
    <div class="cats" role="group" aria-label="Show or hide by status">${['b', 'u', 'p'].map(k => `<button class="chip" data-tg="${k}" aria-pressed="${!!S.show[k]}"><span class="sw ${k}"></span>${k === 'b' ? 'Open' : LBL[k]}</button>`).join('')}</div>
    <div class="cats" role="group" aria-label="Show or hide by kind">${Object.keys(CAT).map(c => `<button class="chip" data-cat="${c}" aria-pressed="${S.cats.includes(c)}">${icon(c)}${CAT[c].name}</button>`).join('')}</div>
    <p class="note">Tap a state to focus it. Faint lines are rough sketches, where the road isn't on OpenStreetMap yet.</p></div>
  </div><div class="wrap">${tracked(st)}</div></section>`;
}
// the four things we track, with totals for the chosen state or all of India; each opens its page
const tracked = st => `<div class="mix4">${Object.keys(CAT).map(c => { const o = stats(c, st), ai = c === 'ai', v = ai ? o.n : o;
  return `<a href="#${CAT[c].slug}">${icon(c)}<b>${CAT[c].name}</b><span class="n">${ai ? o.n.b : fmt(o.b)}<small>${ai ? 'opened' : 'km open'}</small></span>${stack(v)}
   <small>${ai ? `${o.n.u} being built, ${o.n.p} approved` : `${fmt(o.u)} km being built, ${fmt(o.p)} km proposed`}</small></a>`; }).join('')}</div>`;
// today's line under the year: the same roads and freight lines the replay counts
const COUNTS = '<br><small>Expressways and freight lines</small>'; // what the km under the year add up
function nowLine() {
  const o = ['ex', 'fr'].filter(c => S.cats.includes(c)).map(c => stats(c, S.state));
  return o.length ? `${fmt(o.reduce((t, x) => t + x.b, 0))} km open<br>${fmt(o.reduce((t, x) => t + x.u, 0))} km being built${COUNTS}` : '';
}
const RY0 = 2012, RY1 = TODAY.getFullYear();
const replay = () => `<div class="replay"><button class="btn rp" id="rplay" aria-label="Play the years from ${RY0} to today">Play</button><span>${RY0}</span><input type="range" id="rr" min="${RY0}" max="${RY1}" value="${RY1}" style="--v:100%" aria-label="Year"><span>Today</span></div>`;

// Home: the map first, then headline numbers, what opened this year and what opens next,
// where the money goes, big projects, a short "why it matters" on income, and the latest news.
function home() {
  const st = S.state;
  const feat = ALL.filter(p => p.f && inState(p, st));
  return `${homeAtlas()}
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>What changed since 2014</h2><p>White is what India had then. Green is what has been added.</p></div></div>${kpis()}</div></section>
  ${yearBand(st)}${moneyBand()}
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>Big projects to watch</h2><p>The marquee builds, with progress, deadlines and sources.</p></div></div><div class="cards">${feat.map(card).join('') || '<div class="empty">No featured projects in this state yet. Try the category pages.</div>'}</div></div></section>
  ${whyBand()}
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>Latest updates</h2><p>From official releases and news reports. Each links to its source.</p></div></div>${posts(D.news.items.slice(0, 6))}</div></section>`;
}

// Projects that opened end to end this year: expressways and freight corridors that are fully built
// with an opening month this year, and new airports and terminals that took passengers this year.
const openedWhen = p => p.c === 'ai' ? p.opened : p.due;
function openedIn(y, st) {
  return ALL.filter(p => p.st === 'b' && p.c !== 'me' && inState(p, st) && String(openedWhen(p) || '').startsWith(String(y)))
    .sort((a, b) => openedWhen(a) < openedWhen(b) ? 1 : -1);
}
function yearBand(st) {
  const y = TODAY.getFullYear(), L = openedIn(y, st), soon = openingSoon(st);
  const ex = L.filter(p => p.c === 'ex'), fr = L.filter(p => p.c === 'fr'), air = L.filter(p => p.c === 'ai');
  const km = Math.round(ex.reduce((s, p) => s + (p.km || 0), 0)), nNew = air.filter(p => p.kind === 'new').length, nTer = air.length - nNew;
  const sum = [[ex.length, ex.length === 1 ? 'expressway fully open' : 'expressways fully open'], [fmt(km) + ' km', 'of new expressway'],
    [fr.length, fr.length === 1 ? 'freight corridor completed' : 'freight corridors completed'], [nNew, nNew === 1 ? 'new airport' : 'new airports'], [nTer, nTer === 1 ? 'new terminal' : 'new terminals']]
    .filter((r, i) => i < 2 ? ex.length : r[0]);
  const what = p => p.c === 'ai' ? (p.kind === 'terminal' ? 'New terminal' : 'New airport') + (p.cap ? `, ${fmt1(p.cap)} million passengers a year` : '') : `${fmt(p.km)} km ${p.c === 'fr' ? 'freight corridor' : 'expressway'}`;
  return `<section class="band" id="year"><div class="wrap"><div class="hd2"><div><h2>What India opened in ${y}${st ? ' in ' + esc(st) : ''}</h2><p>Projects that opened end to end this year. Each links to its page and sources.</p></div></div>
   ${L.length ? `<div class="yrsum">${sum.map(r => `<div><b>${r[0]}</b><span>${r[1]}</span></div>`).join('')}</div>
   <div class="yr">${L.map(p => `<a href="${purl(p)}">${CH.map(p, { w: 108, h: 84, thumb: true })}<span><span class="mo">${md(openedWhen(p))}</span><b>${esc(p.n)}</b><small>${what(p)}</small></span></a>`).join('')}</div>` : '<div class="empty">Nothing we track opened here this year yet.</div>'}
   <div class="hd2" style="margin-top:clamp(32px,4vw,48px)"><div><h3 class="h3b">Opening next</h3><p>Announced openings, and projects under construction that are due within about 15 months.</p></div><div class="gbtn"><button data-sc="-1" aria-label="Previous">‹</button><button data-sc="1" aria-label="Next">›</button></div></div>
   <div class="soon" id="soon">${soon.map(({ p, when }) => `<a href="${purl(p)}"><span class="mo">${md(when)}</span><b>${esc(p.n)}</b>${p.c === 'ai' ? '' : stack(split(p))}<small class="mut">${p.kb && p.km ? `${fmt(p.kb)} of ${fmt(p.km)} km open` : p.km ? `${fmt(p.km)} km` : 'Airport'}${p.pr && !p.kb ? `, ${p.pr}% complete` : ''}. ${p.open ? 'Opening announced' : 'Target date'}</small></a>`).join('') || '<div class="empty">Nothing due to open here soon.</div>'}</div></div></section>`;
}

// Where the money goes: Union capital spending over time, what this year's budget buys, and what the projects we track cost.
const crore = s => { const m = /([\d,.]+)\s*(lakh crore|cr)/.exec(s || ''); return m ? parseFloat(m[1].replace(/,/g, '')) * (m[2].startsWith('lakh') ? 1e5 : 1) : 0; };
const SPLIT_C = ['#ffd27a', '#c08f3a', '#7a5d2b', '#3d3d3d']; // shades of the gold used for money
function moneyBand() {
  const C = D.macro.capex, s = C.series, last = s[s.length - 1], first = s[0], x = Math.round(last[1] / first[1]);
  const perDay = Math.round(last[1] * 1e5 / 365), sp = C.split;
  const rows = sp.rows.concat([['Everything else, incl. loans to states', Math.max(0, +(last[1] - sp.rows.reduce((a, r) => a + r[1], 0)).toFixed(2))]]);
  const t = { b: 0, u: 0, p: 0 }, n = { b: 0, u: 0, p: 0 };
  for (const p of ALL) { if (p.c !== 'ex' && p.c !== 'fr') continue; const v = crore(p.cost); if (v) { t[p.st] += v; n[p.st]++; } }
  const lk = v => `₹${fmt1(v / 1e5)}<small> lakh cr</small>`;
  return `<section class="band" id="money"><div class="wrap"><div class="hd2"><div><h2>The biggest building budget India has ever had</h2><p>The Union government's capital spending, the money that pays for new roads, rail lines and other lasting assets, is about ${x} times what it was in ${first[0]}.</p></div></div>
   <div class="money"><div><div class="mbig">₹${fmt1(last[1])} lakh crore</div><p class="note" style="margin-top:6px">Union capital spending, ${last[0]} budget</p>
     <p class="mut" style="margin-top:8px">About <b style="color:#fff">₹${fmt(perDay)} crore every day</b>, up from ₹${fmt1(first[1])} lakh crore in ${first[0]}.</p>
     <div class="chart mchart" id="mc" role="img" aria-label="Union capital spending by year, ${first[0]} to ${last[0]}"></div><p class="src">Union Budget documents. ${last[0]} and the year before are budget estimates; earlier years approximate actuals. <a href="${esc(C.sources[0].url)}">indiabudget.gov.in</a></p></div>
    <div><div class="mcard"><h3>What the ${sp.year} money buys</h3><p class="note">Capital spending by ministry, ₹ lakh crore</p>
      <div class="split">${rows.map((r, i) => `<i style="width:${100 * r[1] / last[1]}%;background:${SPLIT_C[i]}" title="${esc(r[0])}"></i>`).join('')}</div>
      <div class="skey">${rows.map((r, i) => `<div><i style="background:${SPLIT_C[i]}"></i><span>${esc(r[0])}</span><b>${fmt1(r[1])}</b></div>`).join('')}</div>
      <p class="src">Budget 2026-27 estimates as reported: ${sp.sources.map(q => `<a href="${esc(q.url)}">${esc(q.label)}</a>`).join(', ')}. Railways is budget support only.</p></div>
     <div class="mcard"><h3>The projects on this map</h3><p class="note">Published cost of the ${n.b + n.u + n.p} expressways and freight corridors we track that list one</p>
      <div class="tr3"><div><b>${lk(t.b)}</b><span>already open (${n.b})</span></div><div><b>${lk(t.u)}</b><span>being built (${n.u})</span></div><div><b>${lk(t.p)}</b><span>still planned (${n.p})</span></div></div></div>
     <div class="mcard"><h3>Why spend on concrete</h3><p class="mut">${esc(D.macro.multiplier.text)} <a href="${esc(D.macro.multiplier.source.url)}">NIPFP</a></p></div></div></div></div></section>`;
}

// Why it matters: the income ladder, kept short, with the calculator folded away.
function whyBand() {
  const W = D.macro.workforce; // when the 20-59 share of the population is projected to peak
  return `<section class="band" id="why"><div class="wrap"><div class="why"><div><h2>Building the road to upper-middle income</h2>
    <p class="mut" style="margin-top:10px">Roads, metros, freight lines and airports cut the cost of moving people and goods, and widen the jobs each worker can reach. That is one way this building turns into higher incomes.</p>
    <p class="clock">The share of Indians of working age is expected to peak around ${W.peak_year}, about ${W.peak_year - TODAY.getFullYear()} years from now. What gets built before then shapes how much those workers can do. <a href="${esc(W.source.url)}">${esc(W.source.label)}</a></p></div>${ladder()}</div>
   <details class="calcx" id="calc"><summary class="btn">When could India cross the line? Try the calculator</summary>${calc()}</details></div></section>`;
}

function posts(items) {
  if (!items.length) return '<p class="note">No updates yet. Follow to hear about the next one.</p>';
  return `<ul class="posts">${items.map(n => `<li><time datetime="${n.date}">${dmy(n.date)}</time><div><a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a></div><p>${esc(n.source)}${BY[n.project] ? ` · <a href="${purl(BY[n.project])}" style="font:inherit;color:inherit">${esc(BY[n.project].n)}</a>` : ''}</p></li>`).join('')}</ul>`;
}

/* ---------- category ---------- */
// Map and totals, then the state table (most built km first), then a searchable compact list of projects.
// The list (S.q search, S.f status, S.all) redraws on its own in listBody(), so typing does not reload the map.
function catView(c) {
  if (c === 'me') return metroView();
  const C = CAT[c], st = S.state, o = stats(c, st);
  const extra = `<div class="kv"><div><b>${fmt(o.b + o.u + o.p)} km</b><span>total tracked</span></div><div><b>${Math.round(100 * o.b / (o.b + o.u + o.p || 1))}%</b><span>already built</span></div></div>`;
  const srow = STATES.map(n => ({ n, o: stats(c, n) })).filter(r => r.o.b + r.o.u + r.o.p > 0)
    .sort((a, b) => b.o.b - a.o.b || b.o.u - a.o.u || b.o.p - a.o.p);
  const th = `<th class="n">Built km</th><th class="n">Building</th><th class="n">Proposed</th><th>Split</th>`;
  const td = r => `<td class="n">${fmt(r.o.b)}</td><td class="n">${fmt(r.o.u)}</td><td class="n">${fmt(r.o.p)}</td><td style="min-width:90px">${stack(r.o)}</td>`;
  return `<section class="band"><div class="wrap"><div class="hd2"><div><h1>${C.name}${st ? ' in ' + esc(st) : ''}</h1><p>Kilometres built, under construction and proposed. Tap a state in the table below, or on the map.</p></div>${stateSel('cs')}</div>
   <div class="atlas"><div class="mapbox" id="map"></div><aside class="legend"><div><span class="note">${st ? 'State total' : 'All-India total'}</span><h3>${esc(st || 'All India')}</h3></div>${toggles(c, o)}${extra}<p class="note">Tap a status to show or hide it on the map.</p></aside></div></div></section>
  <section class="band sbar"><div class="wrap"><div class="hd2"><div><h2>State by state</h2><p>Kilometres by status, most built first. Tap a row to filter the map and the list${st ? ', or tap it again for All India' : ''}.</p></div></div>
   <div class="scroll"><table><thead><tr><th>State</th>${th}</tr></thead><tbody>${srow.map(r => `<tr data-row="${esc(r.n)}" class="${r.n === st ? 'cur' : ''}" tabindex="0"><td>${esc(r.n)}</td>${td(r)}</tr>`).join('')}</tbody></table></div></div></section>
  <section class="band"><div class="wrap"><div class="hd2"><div><h2 id="plh"></h2><p>Each one has its own page with the timeline and sources.</p></div></div>
   <div class="ptools"><label class="srch"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2"/></svg>
    <input id="pq" type="search" placeholder="Search by name or city on the route" value="${esc(S.q)}" aria-label="Search ${esc(C.name.toLowerCase())}" autocomplete="off"></label><div class="fl" id="fl" role="group" aria-label="Filter by status"></div></div>
   <div class="plist" id="plist" data-c="${c}"></div><div id="pmore"></div></div></section>`;
}

// One slim row per project: status dot, name, length and states, then progress and date.
function prow(p) {
  const sts = p.states.slice(0, 3).join(' · ') + (p.states.length > 3 ? ' +' + (p.states.length - 3) : '');
  const when = p.lb ? p.lb : p.st === 'b' ? `Opened ${md(p.due)}` : p.st === 'p' ? 'Proposed' : (p.open || p.due ? `Due ${md(p.open || p.due)}` : 'Building, no date');
  return `<a class="prow" href="${purl(p)}"><span class="dot ${p.st}" title="${LBL[p.st]}"></span>
    <span class="pn"><b>${esc(p.n)}</b><small>${fmt(p.km)} km · ${esc(sts)}</small></span>
    <span class="pw">${p.st === 'u' && p.pr ? `<b>${p.pr}%</b>` : ''}<small>${when}</small></span></a>`;
}

/* ---------- metro: city by city ---------- */
// Metro is a city service, so this page never adds cities up by state: the map shows every city's
// lines, and one table row per city, with search and status chips, replaces the state table and the list.
function metroView() {
  const o = stats('me', '');
  return `<section class="band"><div class="wrap"><div class="hd2"><div><h1>Metro</h1><p>Kilometres in service, under construction and proposed, city by city. Tap a city on the map to zoom in on its lines, or a row below to open its page.</p></div></div>
   <div class="atlas"><div class="mapbox" id="map"></div><aside class="legend"><div><span class="note">All-India total</span><h3>All India</h3></div>${toggles('me', o)}
    <div class="kv"><div><b>${fmt(o.b)} km</b><span>in service</span></div><div><b>${o.s}</b><span>stations open</span></div><div><b>${o.cities}</b><span>cities with metro</span></div><div><b>${fmt(o.b + o.u + o.p)} km</b><span>planned network</span></div></div>
    <p class="note">National network: ${fmt(D.metro.national.network_km)} km in ${D.metro.national.cities} cities (<a href="${esc(D.metro.national.source.url)}">${esc(D.metro.national.source.label)}</a>). The map shows the systems we track in detail.</p><p class="note">Tap a status to show or hide it on the map.</p></aside></div></div></section>
  <section class="band sbar"><div class="wrap"><div class="hd2"><div><h2 id="plh"></h2><p>Kilometres built, under construction and proposed, and stations open. Most built first. Tap a city to open its page with every line.</p></div></div>
   <div class="ptools"><label class="srch"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2"/></svg>
    <input id="pq" type="search" placeholder="Search by city or state" value="${esc(S.q)}" aria-label="Search metro cities" autocomplete="off"></label><div class="fl" id="fl" role="group" aria-label="Filter by status"></div></div>
   <div class="scroll"><table class="ctbl"><thead><tr><th>City</th><th class="n">Built</th><th class="n">Building</th><th class="n">Proposed</th><th class="n">Stations</th><th>Split</th></tr></thead><tbody id="plist" data-c="me"></tbody></table></div><div id="pmore"></div></div></section>`;
}
const crow = p => `<tr data-go="${purl(p)}" tabindex="0"><td><a href="${purl(p)}">${esc(p.cn)}</a><small>${esc(p.area || stName(p.states[0]))}</small></td><td class="n">${fmt(p.b)}</td><td class="n">${fmt(p.u)}</td><td class="n">${fmt(p.p)}</td><td class="n">${p.s}</td><td style="min-width:90px">${stack(p)}</td></tr>`;

const LIST_N = 10;
function listBody() {
  const box = $('plist'); if (!box) return;
  const c = box.dataset.c, q = S.q.trim().toLowerCase();
  const base = ALL.filter(p => p.c === c && (c === 'me' || inState(p, S.state)));
  const hay = p => [p.n, ...p.states.map(stName), ...(p.segs ? p.segs.flatMap(g => g.k.map(NM)) : [p.cn, p.area])].join(' ').toLowerCase();
  const L = base.filter(p => (!S.f || p.st === S.f) && (!q || hay(p).includes(q)))
    .sort(c === 'me' ? (a, b) => b.b - a.b || b.u - a.u || b.p - a.p : (a, b) => 'ubp'.indexOf(a.st) - 'ubp'.indexOf(b.st) || b.km - a.km);
  const n = S.all || q ? L.length : Math.min(LIST_N, L.length), cnt = k => base.filter(p => !k || p.st === k).length;
  if (c === 'me') { // city table: every city, no Show all
    $('fl').innerHTML = [['', 'All'], ['b', 'Running'], ['u', LBL.u], ['p', LBL.p]].filter(([k]) => !k || cnt(k)).map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${S.f === k}">${k ? `<span class="dot ${k}"></span>` : ''}${l} <small>${cnt(k)}</small></button>`).join('');
    $('plh').textContent = L.length === base.length ? `${L.length} cities` : `${L.length} of ${base.length} cities`;
    box.innerHTML = L.map(crow).join('') || `<tr><td colspan="6" class="mut">${q ? `No city matches “${esc(S.q)}”.` : 'No cities match these filters.'}</td></tr>`;
    $('pmore').innerHTML = ''; return;
  }
  const one = c === 'fr' ? 'freight corridor' : 'expressway', many = c === 'fr' ? 'freight corridors' : 'expressways';
  $('fl').innerHTML = [['', 'All'], ['b', 'Open'], ['u', LBL.u], ['p', LBL.p]].filter(([k]) => !k || cnt(k))
    .map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${S.f === k}">${k ? `<span class="dot ${k}"></span>` : ''}${l} <small>${cnt(k)}</small></button>`).join('');
  $('plh').textContent = `${L.length} ${L.length === 1 ? one : many}${S.state ? ' in ' + S.state : ''}`;
  box.innerHTML = L.slice(0, n).map(prow).join('') || `<div class="empty">${q ? `Nothing matches “${esc(S.q)}”. Try a city such as Pune or Surat.` : 'No projects match these filters.'}</div>`;
  $('pmore').innerHTML = L.length > n ? `<button class="more" data-more="1">Show all ${L.length}</button>` : S.all && L.length > LIST_N && !q ? '<button class="more" data-more="0">Show fewer</button>' : '';
}

/* ---------- airports: what's new ---------- */
// Only new airports and big new terminals are tracked, so the page leads with a list of what changed and when.
const airShown = () => ALL.filter(p => p.c === 'ai' && inState(p, S.state) && S.show[p.st] && (!S.kind || p.kind === S.kind));
const AIR_GROUPS = [['b', 'Opened recently', (a, b) => (b.opened || '') < (a.opened || '') ? -1 : 1],
  ['u', 'Being built', (a, b) => String(a.due || '9999') < String(b.due || '9999') ? -1 : 1],
  ['p', 'Approved, not started', (a, b) => String(a.due || '9999') < String(b.due || '9999') ? -1 : 1]];
function airCard(p) {
  return `<a class="acard" href="${purl(p)}" data-id="${p.id}"><span class="ak ${p.kind}">${p.kind === 'terminal' ? 'New terminal' : 'New airport'} · ${esc(stName(p.at.state))}</span>
   <h3>${esc(p.short)}</h3><p class="aline"><i class="dot ${p.st}"></i>${esc(airLine(p))}</p>
   <small>${esc(p.what || '')}${p.what && p.cap ? ' · ' : ''}${p.cap ? `${fmt1(p.cap)} million passengers a year` : ''}</small></a>`;
}
function airView() {
  const st = S.state, all = ALL.filter(p => p.c === 'ai' && inState(p, st)), list = airShown();
  const n = k => all.filter(p => p.kind === k).length, nb = all.filter(p => p.st === 'b').length, nu = all.filter(p => p.st === 'u').length;
  const kinds = [['', 'All'], ['new', 'New airports'], ['terminal', 'New terminals']];
  const sts = ['b', 'u', 'p'].map(s => `<button class="chip" data-tg="${s}" aria-pressed="${!!S.show[s]}"><span class="dot ${s}"></span>${s === 'b' ? 'Opened' : s === 'u' ? 'Being built' : 'Approved'}</button>`).join('');
  const groups = AIR_GROUPS.map(([s, h, sort]) => { const g = list.filter(p => p.st === s).sort(sort);
    return g.length ? `<h3 class="agh">${h} <span>${g.length}</span></h3>${g.map(airCard).join('')}` : ''; }).join('');
  return `<section class="band"><div class="wrap"><div class="hd2"><div><h1>Airports: what's new${st ? ' in ' + esc(st) : ''}</h1>
   <p>New airports and big new terminals that opened since 2022 or are being built now. Airports that aren't changing are left off, so every pin is news.</p></div>${stateSel('cs')}</div>
   <div class="kv air-kv"><div><b>${n('new')}</b><span>new airports</span></div><div><b>${n('terminal')}</b><span>new or rebuilt terminals</span></div><div><b>${nb}</b><span>opened since 2022</span></div><div><b>${nu}</b><span>being built now</span></div></div>
   <div class="airgrid"><div class="mapbox" id="map"></div>
    <aside class="alist" id="alist-on" aria-label="What's new at each airport"><div class="afil"><div class="cats" role="group" aria-label="Show">${kinds.map(([k, t]) => `<button class="chip" data-kind="${k}" aria-pressed="${S.kind === k}">${t}</button>`).join('')}</div>
     <div class="cats" role="group" aria-label="Status">${sts}</div></div>
     <div class="acards">${groups || '<div class="empty">Nothing matches these filters.</div>'}</div></aside></div>
   <p class="note" style="margin-top:12px">Round pins are new airports, square pins are new terminals at existing airports. Dates are when passengers first used them; each entry links to its sources. Spot something missing? <a href="#method-fix">Tell us</a>.</p></div></section>`;
}

/* ---------- project ---------- */
// "How we know this": who checked the entry, where the figures and the line on the map come from.
const OFFICIAL = /(\.gov\.in|\.nic\.in|pib\.gov|sansad\.in|nhai|railnet|indianrailways)/i;
const geoLen = g => { let d = 0; const w = l => { for (let i = 1; i < l.length; i++) d += hav({ lon: l[i - 1][0], lat: l[i - 1][1] }, { lon: l[i][0], lat: l[i][1] }); };
  (g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]).forEach(w); return d; };
function lineNote(p) {
  if (p.c === 'me') return 'Lines drawn from OpenStreetMap in each line\'s own colour, where they are mapped there; stretches under construction or proposed appear once mappers add them. Kilometre and station totals come from the sources below.';
  if (p.c === 'ai') return 'The airport site, placed from its published location.';
  const fs = RT[p.id] || []; if (!fs.length) return 'Rough straight lines between the towns it passes. Not a surveyed alignment.';
  let real = 0, all = 0; for (const f of fs) { const d = geoLen(f.geometry); all += d; if (!f.properties.a) real += d; }
  const pc = Math.round(100 * real / (all || 1));
  return pc >= 98 ? 'Road shape from OpenStreetMap, coloured by our own section status. Not a surveyed alignment.'
    : `Road shape from OpenStreetMap for about ${pc}% of the route; the rest is a rough line between towns until it is mapped there.`;
}
function trustBox(p) {
  const upd = (p.c === 'me' ? D.metro : p.c === 'ai' ? D.airports : D.projects).updated;
  const off = p.src.filter(s => OFFICIAL.test(s.url)).length;
  const fix = fixLinks(p.n)[0];
  const rows = [
    ['Checked', p.ver ? `This entry was checked against its sources on ${dmy(p.ver)}.` : 'Not yet checked against official sources. Treat the figures as provisional.'],
    ['Sources', p.src.length ? `${p.src.length} listed above${off ? `, ${off} of them official (PIB, ministries, Parliament, project agencies)` : ''}.` : 'None linked yet.'],
    ['Line on the map', `<span id="lnote">${lineNote(p)}</span>`],
    ['Data updated', dmy(upd)],
    ['Spot an error?', fix ? `<a href="${esc(fix.href)}" target="_blank" rel="noopener">Report a correction</a> with a link to your source.` : '<a href="#method-fix">Report a correction</a> with a link to your source.'],
  ];
  return `<div class="trust"><h2>How we know this</h2><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
}
// cost revisions, when the data has them: [{date, amount, note, source}]
function costHistory(p) {
  if (!p.ch || !p.ch.length) return '';
  const val = a => +String(a).replace(/[^\d.]/g, '') || 0, max = Math.max(...p.ch.map(c => val(c.amount)));
  return `<h3 style="margin:26px 0 10px">How the cost has changed</h3><div class="costs">${p.ch.map((c, i) => `<div class="crow"><span class="cy">${esc(md(c.date))}</span><div class="cb${i === p.ch.length - 1 ? ' now' : ''}"><i style="width:${Math.max(18, 100 * val(c.amount) / (max || 1))}%"></i><span><b>${esc(c.amount)}</b> ${esc(c.note || '')}${c.source ? ` · <a href="${esc(c.source.url)}" target="_blank" rel="noopener">${esc(c.source.label)}</a>` : ''}</span></div></div>`).join('')}</div>`;
}
function autoTimeline(p) {
  const tl = [];
  if (p.c === 'me') return p.st === 'p' ? [['Now', 'Detailed project report under review', 'next']] : [['Open', `${fmt(p.b)} km and ${p.s} stations in service`, 'done'], ...(p.u ? [['Next', `${fmt(p.u)} km under construction`, 'next']] : []), ...(p.p ? [['Later', `${fmt(p.p)} km approved or proposed`, 'future']] : [])];
  if (p.c === 'ai') {
    const what = p.kind === 'terminal' ? 'New terminal' : 'Airport';
    if (p.opened) tl.push([md(p.opened), what + ' opened to passengers', 'done']);
    if (p.st === 'u') tl.push(['Now', p.hl && !p.opened ? p.hl : 'Under construction' + (p.pr != null ? `, ${p.pr}% complete` : ''), 'done'], ...(p.due ? [[md(p.due), 'Opening target', 'next']] : []));
    if (p.st === 'p') tl.push(['Now', 'Approved; land and contracts in progress', 'next'], ...(p.due ? [[md(p.due), 'Opening target', 'future']] : []));
    return tl;
  }
  if (p.y && p.y[0]) tl.push([String(p.y[0]), p.st === 'p' ? 'Announced' : 'Approved', 'done']);
  if (p.y && p.y[1] && p.st !== 'p') tl.push([String(p.y[1]), 'Construction began', 'done']);
  if (p.st === 'p') tl.push(['Now', 'Project report and land acquisition', 'next']);
  else if (p.st === 'u') { tl.push(['Now', p.pr + '% of work complete', 'done']); tl.push([md(p.open || p.due), 'Opening target', 'next']); }
  else tl.push([md(p.due), 'Open', 'done']);
  return tl;
}

// videos by YouTube creators who visit the site (data/videos.json). Only a thumbnail loads at first;
// the player loads when the reader taps it, from YouTube's privacy-enhanced domain.
function vidBand(p) {
  const vs = (D.videos?.items || []).filter(v => v.project === p.id);
  const shot = p.c === 'ai' ? '' : photoFig(p, true);
  if (!vs.length && !shot) return '';
  return `<section class="band"><div class="wrap"><h2 style="margin-bottom:${vs.length ? 6 : 18}px">On the ground</h2>
   ${vs.length ? '<p class="note" style="margin-bottom:18px">Site visits by YouTube creators who follow this project, newest first. Views go to the creators.</p>' : ''}
   <div class="vids${vs.length ? '' : ' solo'}">${vs.map(v => `<figure class="vid"><button class="vplay" data-yt="${esc(v.youtube)}" aria-label="Play: ${esc(v.title)}"><img src="https://i.ytimg.com/vi/${esc(v.youtube)}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer" width="480" height="360"><span class="vbtn" aria-hidden="true"></span></button>
    <figcaption><time datetime="${esc(v.date)}">${dmy(v.date)}</time><b>${esc(v.title)}</b>${v.about ? `<span>${esc(v.about)}</span>` : ''}<a href="${esc(v.channel_url)}" target="_blank" rel="noopener">${esc(v.channel)} on YouTube ›</a></figcaption></figure>`).join('')}${shot}</div></div></section>`;
}

function projView(p) {
  const C = CAT[p.c], on = FOL.includes(p.id);
  const facts = p.c === 'me' ? [[fmt(p.b) + ' km', 'in service'], [p.s, 'stations open'], [fmt(p.u) + ' km', 'under construction'], [fmt(p.p) + ' km', 'approved or proposed']]
    : p.c === 'ai' ? [[md(p.st === 'b' ? p.opened : p.due), p.st === 'b' ? (p.kind === 'terminal' ? 'new terminal opened' : 'opened to passengers') : p.st === 'u' ? 'opening target' : 'target'], [p.cap ? p.cap + 'm' : '—', 'passengers a year'], ...(p.pr != null && p.st === 'u' ? [[p.pr + '%', 'complete']] : []), ...(p.cost ? [[p.cost, 'project cost']] : [])]
    : [[fmt(p.km) + ' km', 'length'], [p.st === 'u' && p.kb ? fmt(p.kb) + ' km' : p.pr + '%', p.st === 'u' && p.kb ? 'open so far' : 'complete'], [md(p.open || p.due), p.st === 'b' ? 'fully opened' : p.open ? 'next opening' : 'target'], [p.cost || '—', 'project cost']];
  const tl = p.tl ? p.tl.map(t => [t.date, t.text, t.state]) : autoTimeline(p);
  const rows = p.lines ? p.lines.map(l => `<tr><td>${esc(l.name)}</td><td class="n">${l.built_km || '–'}</td><td class="n">${l.uc_km || '–'}</td><td class="n">${l.proposed_km || '–'}</td><td class="n">${l.stations || '–'}</td></tr>`).join('')
    : p.segs ? p.segs.map(g => `<tr><td>${g.k.map(NM).join(' → ')}</td><td class="n">${fmt(g.km)} km</td><td>${g.pt ? `<span class="pill pt">Partly open: ${esc(g.pt)}</span>` : pill(g.s)}</td></tr>`).join('') : '';
  const box = p.segs ? (() => { const ll = p.segs.flatMap(segLL), la = ll.map(a => a[0]), lo = ll.map(a => a[1]); const y0 = Math.min(...la), y1 = Math.max(...la), x0 = Math.min(...lo), x1 = Math.max(...lo);
    const pad = Math.min(.7, Math.max(.15, y1 - y0, x1 - x0)); // short projects open closer in, so a bridge isn't a speck
    return [[y0 - pad, x0 - pad], [y1 + pad, x1 + pad]]; })() : [[p.at.lat - 1.2, p.at.lon - 1.2], [p.at.lat + 1.2, p.at.lon + 1.2]];
  p._box = box;
  const news = D.news.items.filter(n => n.project === p.id);
  const more = ALL.filter(q => q.c === p.c && q.id !== p.id && q.states.some(s => p.states.includes(s))).concat(ALL.filter(q => q.c === p.c && q.id !== p.id)).filter((v, i, a) => a.indexOf(v) === i).slice(0, 6);
  return `<section class="band"><div class="wrap"><div class="crumb"><a href="#${C.slug}">${C.name}</a> › ${esc(p.states.map(stName).join(', '))}</div>
   <div class="${p.c !== 'ai' ? 'ptop mtop' : PH[p.id] ? 'ptop' : ''}"><div class="phd"><div><h1>${esc(p.n)}</h1><div style="display:flex;gap:12px;align-items:center;margin-top:12px;flex-wrap:wrap">${pillOf(p)}<span class="note">${esc(p.ag || '')}</span>${chk(p)}</div></div><button class="fol ${on ? 'on' : ''}" id="fol" aria-pressed="${on}">${on ? 'Following ✓' : '+ Follow'}</button></div>
   ${p.c === 'ai' ? photoFig(p) : '<div class="lead"><div class="mapbox" id="map"></div></div>'}
   <div class="pfacts"><div class="facts">${facts.map(([b, s]) => `<div><b>${esc(b)}</b><span>${s}</span></div>`).join('')}</div>
   ${p.st !== 'p' && p.c !== 'ai' ? `<div class="pbar">${stack(split(p))}</div>` : ''}
   ${p.c !== 'ai' && p.note ? `<p class="pshort">${esc(p.note)}</p>` : ''}${p.c === 'me' ? '<p class="pshort note">Solid lines are open, dashed lines are being built, dotted lines are proposed. Zoom in to see stations. Hover or tap a line for its name.</p>' : ''}</div></div>
   ${p.more ? `<details class="pmore"><summary>Read more, stretch by stretch</summary><div class="pparts">${p.more.map(d => `<div><h3>${esc(d.title)}</h3><p>${esc(d.text)}</p></div>`).join('')}</div></details>` : ''}
   ${p.c === 'me' ? metroKey() : p.c === 'ai' ? `<div class="two pmap apmap"><div><div class="mapbox" id="map"></div></div>
    <div>${p.note ? `<h2>Where it stands</h2><p class="pnote">${esc(p.note)}</p>` : ''}<p class="note" style="margin-top:8px">The pin marks the airport. Blue lines are the expressways nearby that are open or being built.</p></div></div>` : ''}</div></section>
  <section class="band"><div class="wrap${rows ? ' two even' : ''}"><div><h2 style="margin-bottom:14px">Timeline</h2><ol class="tl">${tl.map(([d, t, s]) => `<li class="${s}"><time>${esc(d)}</time><i></i><span>${esc(t)}</span></li>`).join('')}</ol>${costHistory(p)}</div>
   ${rows ? `<div><h2 style="margin-bottom:14px">${p.lines ? 'Lines' : 'Sections'}</h2><div class="scroll"><table><thead><tr>${p.lines ? '<th>Line</th><th class="n">Open km</th><th class="n">Building</th><th class="n">Proposed</th><th class="n">Stations</th>' : '<th>Section</th><th class="n">Length</th><th>Status</th>'}</tr></thead><tbody>${rows}</tbody></table></div>${p.segs ? '<p class="note" style="margin-top:10px">Lengths by section are scaled to the official total.</p>' : ''}</div>` : ''}</div></section>
  ${vidBand(p)}
  <section class="band"><div class="wrap two"><div><h2 style="margin-bottom:6px">Updates</h2>${posts(news)}</div>
   <div><h2 style="margin-bottom:10px">Sources</h2>${p.src.length ? `<ul class="srcs">${p.src.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('')}</ul>` : '<p class="note">No source linked yet. This entry is waiting for a check against official documents.</p>'}
    ${trustBox(p)}
    <h2 style="margin:28px 0 10px">More ${C.name.toLowerCase()}</h2><div class="mix">${more.map(q => `<a href="${purl(q)}"><b>${esc(q.n)}</b>${pillOf(q)}</a>`).join('')}</div></div></div></section>`;
}

/* ---------- metro lines (on a metro system's page) ---------- */
// The key under the map at the top of the page: every line in its colour, filled in by metroLegend once data/geo/metro.json loads.
const metroKey = () => `<div class="mkey"><h2>Lines on the map</h2><div id="mlg" class="mlg"><p class="note">Loading the lines…</p></div>
   <p class="note">Line shapes and colours: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (ODbL), refreshed monthly. A line shows only as far as mappers have drawn it, so new and planned stretches can be missing or rough. A line marked “rough sketch” is not on OpenStreetMap yet: we drew it through its planned stations.</p></div>`;
function metroLegend(p, geo) {
  const by = new Map();
  for (const f of geo?.features || []) {
    const q = f.properties; if (q.sys !== p.id || !q.line) continue;
    const l = by.get(q.line) || { c: q.colour, s: new Set() }; l.s.add(q.s); if (q.a) l.a = 1; by.set(q.line, l);
  }
  if (!by.size) return '<p class="note nomap">This city\'s lines are not mapped in OpenStreetMap yet, so the map shows the size of the network as circles.</p>';
  const say = s => s.has('b') ? (s.has('u') && s.has('p') ? 'Open · more being built and proposed' : s.has('u') ? 'Open · extension being built' : s.has('p') ? 'Open · extension proposed' : 'Open')
    : s.has('u') ? (s.has('p') ? 'Under construction · more proposed' : 'Under construction') : 'Proposed';
  const rank = s => s.has('b') ? 0 : s.has('u') ? 1 : 2;
  return `<ul>${[...by].sort((a, b) => rank(a[1].s) - rank(b[1].s)).map(([n, l]) => `<li><i class="${l.s.has('b') ? '' : l.s.has('u') ? 'u' : 'p'}" style="--lc:${esc(l.c)}"></i><span><b>${esc(n)}</b><small>${say(l.s)}${l.a ? ' · rough sketch' : ''}</small></span></li>`).join('')}</ul>`;
}

/* ---------- following / method ---------- */
function folView() {
  const ps = FOL.map(id => BY[id]).filter(Boolean);
  const upd = D.news.items.filter(n => FOL.includes(n.project));
  return `<section class="band"><div class="wrap"><h1>Following</h1><p class="mut" style="margin-top:10px;max-width:60ch">Projects you follow are saved in this browser. Email and app alerts, when a section opens or a deadline moves, are on the roadmap.</p></div></section>
  <section class="band"><div class="wrap"><div class="cards">${ps.map(card).join('') || '<div class="empty">You are not following anything yet. Open any project and tap Follow.</div>'}</div>${upd.length ? `<h2 style="margin:36px 0 6px">Updates on your projects</h2>${posts(upd)}` : ''}</div></section>`;
}

function methodView() {
  const n = ALL.length, v = ALL.filter(p => p.ver).length;
  return `<section class="band"><div class="wrap prose"><h1>Method and sources</h1>
  <p>India Under Construction is an independent tracker. It is not a government site. We track ${n} projects and systems; a person has checked ${v} of them against official sources, and each project page says when.</p>
  <h2>Where the numbers come from</h2><ul>
   <li><b>Project status and dates:</b> Press Information Bureau releases, ministry answers in Parliament, NHAI, MoRTH, Railways, DFCCIL, NHSRCL and state metro corporations. News reports are used only when they cite an official.</li>
   <li><b>Income and income groups:</b> World Bank GNI per capita, Atlas method, and its yearly country classification.</li>
   <li><b>Capital spending:</b> Union Budget documents. The output multiplier comes from NIPFP Working Paper 125 (Bose and Bhanumurthy).</li>
   <li><b>Photos:</b> airport pages open with one, other pages carry it lower down. Each one shows the project itself, comes from Wikimedia Commons or a Press Information Bureau release, and carries its photographer, terms and source on the project page. We have cropped or resized some. Where we have not found a good photo we may reuse, the page has none. Got one you took? Send it with a <a href="#method-fix">correction</a>.</li>
   <li><b>Maps:</b> India's official boundary and state boundaries from DataMeet, based on Survey of India maps; streets and place names from OpenStreetMap (see <a href="#terms">credits</a>). Expressway shapes come from OpenStreetMap and are refreshed monthly; where a road isn't mapped there yet, it is drawn as a faint straight line through named towns. Section lengths are scaled to the official length. Metro lines on each city's page are drawn from OpenStreetMap in each line's own colour, also refreshed monthly; a line under construction or proposed appears once mappers have drawn it.</li></ul>
  <h2>How it stays up to date</h2><ul>
   <li>Every day a script collects new PIB and News On AIR releases that mention a tracked project and proposes them as updates.</li>
   <li>Every month a script refreshes World Bank income data.</li>
   <li>A person reviews each proposed change before it goes live, and the project's "Checked" date is updated.</li></ul>
  <h2>Status definitions</h2><ul><li><b style="color:var(--b)">Built</b>: open to traffic or passengers.</li><li><b style="color:var(--u)">Under construction</b>: contracts awarded and work started.</li><li><b style="color:var(--p)">Proposed</b>: announced, surveyed or approved, but not yet being built.</li></ul>
  <h2>The income story</h2><p>The "Why it matters" section and the calculator are explanation, not forecasts. Dollar income per person depends on real growth, inflation and the exchange rate, and the World Bank adjusts its income lines every year. Infrastructure helps growth, but it is one factor among many.</p>
  <h2 id="fix">Report a correction</h2><p>Found a wrong date, a section that has opened, or a better source? Tell us which project, what is wrong, and if you can, a link to an official source (PIB, a ministry, NHAI, a metro corporation). Corrections are usually live within a few days, and the project's "Checked" date is updated.</p>${fixBox('')}
  <h2>Open data</h2><p>All data is in plain JSON files: <a href="data/projects.json">projects</a>, <a href="data/metro.json">metro</a>, <a href="data/airports.json">airports</a>, <a href="data/news.json">updates</a>, <a href="data/macro.json">economy</a>. Reuse it freely under <a href="https://creativecommons.org/licenses/by/4.0/" rel="license">CC BY 4.0</a>: credit "India Under Construction" with a link.</p>
  <p class="note">See also the <a href="#terms">terms and disclaimer</a> and the <a href="#privacy">privacy note</a>.</p></div></section>`;
}

function fixBox(what) {
  const ls = fixLinks(what);
  return ls.length ? `<div class="fixbox">${ls.map(l => `<a class="${l.pri ? 'pri' : ''}" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('')}</div>`
    : '<p class="todo">Correction form and email address coming soon.</p>';
}

/* ---------- terms + disclaimer, privacy ---------- */
function contactLine() {
  return SITE.email ? `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>` : 'the correction form on the <a href="#method-fix">Method page</a>';
}
function termsView() {
  return `<section class="band"><div class="wrap prose"><h1>Terms of use and disclaimer</h1>
  <p class="note">Last updated ${esc(SITE.updated)}</p>
  <h2>Not a government website</h2><p>India Under Construction is an independent, non-commercial project. It is not run by, affiliated with or endorsed by the Government of India, any state government, NHAI, Indian Railways, DFCCIL, NHSRCL, any metro rail corporation, the Airports Authority of India or the World Bank. Names of projects and agencies are used only to identify them.</p>
  <h2>Accuracy</h2><p>We aim to link every project to its sources and to show when it was last checked, but some entries, including many metro systems, do not list their sources yet, and infrastructure plans change often. Statuses, lengths, deadlines and progress figures may be incomplete, approximate or out of date, and entries marked "Not yet verified" have not been checked against official sources. Route lines on the maps come from OpenStreetMap or are sketched between towns; they are not survey alignments. The income story and calculator are illustrations, not forecasts or financial advice.</p>
  <p>The site is provided "as is", without any warranty. Do not rely on it for decisions about property, investment, travel, legal or official matters: check the official source, which is linked on each project page. To the extent the law allows, we are not liable for any loss arising from use of this site.</p>
  <h2>Maps</h2><p>India's boundary and state outlines are drawn from DataMeet's boundary data, based on Survey of India maps, and are meant to show India's external boundaries as officially recognised. They are simplified for display and are not authoritative. If you notice an error in a boundary, please tell us and we will fix it promptly.</p>
  <h2>Reusing our content</h2><ul>
   <li><b>Data</b> (the files in <a href="data/projects.json">data/</a>) and the text written for this site: <a href="https://creativecommons.org/licenses/by/4.0/" rel="license">Creative Commons Attribution 4.0</a> (CC BY 4.0). You may copy and adapt it, including commercially, if you credit "India Under Construction" with a link.</li>
   <li><b>Code:</b> MIT License${SITE.repo ? `, see <a href="${esc(SITE.repo)}">the repository</a>` : ''}.</li>
   <li><b>The India Under Construction name and logo</b> are not covered by these licences. Please don't use them in a way that suggests we endorse you.</li></ul>
  <h2>Credits</h2><ul>
   <li>Boundaries: <a href="https://github.com/datameet/maps">DataMeet India community</a>, state boundaries (Admin2), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; based on Survey of India maps. Harbours, creeks and lagoons are cut out with water from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL).</li>
   <li>Expressway shapes: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, <a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>, from the <a href="https://download.geofabrik.de/asia/india.html">Geofabrik</a> India extract. The file data/geo/routes.json is available under the ODbL.</li>
   <li>Metro lines and stations: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, <a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>, from the same extract. The file data/geo/metro.json is available under the ODbL.</li>
   <li>Base map: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL), via <a href="https://protomaps.com">Protomaps</a>. Borders and country names from OpenStreetMap are not shown; India's boundary comes from DataMeet.</li>
   <li>Updates: headlines and links from the <a href="https://pib.gov.in/">Press Information Bureau</a> and <a href="https://newsonair.gov.in/">News On AIR</a>; each links to the original release.</li>
   <li>Income data: <a href="https://data.worldbank.org/">World Bank</a> (CC BY 4.0).</li>
   <li>Map software: <a href="https://maplibre.org/">MapLibre GL JS</a> (BSD 3-Clause), <a href="https://github.com/protomaps">Protomaps</a> PMTiles and basemap styles (BSD 3-Clause), map icons derived from <a href="https://github.com/tangrams/icons">Tangram icons</a> (MIT). Typefaces: <a href="https://github.com/IBM/plex">IBM Plex</a> and Noto Sans (SIL Open Font License).</li></ul>
  <h2>Links to other sites</h2><p>We link to official and news sources so you can check our figures. We are not responsible for their content.</p>
  <h2>Contact</h2><p>Questions, corrections or takedown requests: ${contactLine()}.</p>
  <p class="note">© ${SITE.since}${new Date().getFullYear() > SITE.since ? '–' + new Date().getFullYear() : ''} India Under Construction. Content licensed as above.</p></div></section>`;
}
function privacyView() {
  return `<section class="band"><div class="wrap prose"><h1>Privacy</h1>
  <p class="note">Last updated ${esc(SITE.updated)}</p>
  <p><b>In short: we do not ask for, collect or sell personal data. There are no accounts, no ads, no cookies and no tracking across sites.</b></p>
  <h2>Visit counts</h2><p>${SITE.cfToken ? 'We use' : 'We may use'} <a href="https://www.cloudflare.com/web-analytics/">Cloudflare Web Analytics</a> to count visits: which pages are read, roughly from which country, and from what kind of device and browser. It sets no cookies, does not use your IP address to identify you, and does not follow you to other sites. We only see totals. <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare's privacy policy</a>.</p>
  <h2>Projects you follow</h2><p>When you tap Follow, the list is saved in your own browser (local storage). It never leaves your device, and you can clear it by unfollowing or clearing your browser data.</p>
  <h2>Hosting</h2><p>Like every website, our host (GitHub Pages) receives technical information such as your IP address when it serves a page, and may keep it briefly in security logs. Fonts, the map software and the 3D city maps are served from this site${SITE.tiles ? ', and the street map comes from our own storage on Cloudflare' : ''}. No other company is contacted when you load a page, apart from ${SITE.cfToken ? 'the visit counter above and ' : ''}the video preview pictures below.</p>
  <h2>Videos</h2><p>Some project pages show videos by YouTube creators. The preview pictures load from YouTube's image servers (run by Google). The video player itself only loads when you tap a video, and it uses YouTube's privacy-enhanced mode (youtube-nocookie.com). Once you play a video, <a href="https://policies.google.com/privacy">Google's privacy policy</a> applies to it.</p>
  <h2>When you contact us</h2><p>If you send a correction by email${SITE.form ? ' or through the form' : ''}, we receive your email address (and anything else you include). We use it only to reply and to fix the data, keep it no longer than needed, and never share it.${SITE.form ? ' The correction form is run by Google Forms; <a href="https://policies.google.com/privacy">Google\'s privacy policy</a> applies to it.' : ''} You can ask us to delete your message at any time.${SITE.repo ? ' If you open a GitHub issue instead, it is public: anyone can see it and your GitHub username.' : ''}</p>
  <h2>Changes and contact</h2><p>If this changes, for example if we add email alerts or advertising, we will update this page first and change the date above. Questions: ${contactLine()}.</p></div></section>`;
}
