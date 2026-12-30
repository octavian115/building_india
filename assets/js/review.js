/* review.js: the 2026 in review page (2026/) and the helpers the home page's short version shares with it.
   Everything it says comes from data/review-2026.json (RV); totals are added up here, never typed in. */
'use strict';
const rvBig = () => RV.openings.filter(e => e.rank).sort((a, b) => a.rank - b.rank);
const rvSum = f => Math.round(RV.openings.filter(f).reduce((t, e) => t + (e.km || 0), 0));
function rvStats() {
  const O = RV.openings, whole = O.filter(e => e.cat === 'ex' && e.full), me = O.filter(e => e.cat === 'me');
  const air = O.filter(e => e.cat === 'ai'), nNew = air.filter(e => BY[e.project].kind === 'new').length, fr = O.find(e => e.cat === 'fr' && e.full);
  const rows = [[fmt(rvSum(e => whole.includes(e))) + ' km', `of expressway: ${whole.length} roads, each opened end to end`],
    [fmt(rvSum(e => me.includes(e))) + ' km', `of new metro line in ${new Set(me.map(e => e.project)).size} cities`],
    ...(fr ? [[fr.big, 'of freight corridors, now complete']] : []),
    [nNew, `new airports, plus ${air.length - nNew} new terminals`]];
  return `<div class="yrsum">${rows.map(r => `<div><b>${r[0]}</b><span>${r[1]}</span></div>`).join('')}</div>`;
}
const rvHref = e => e.project ? purl(BY[e.project]) : e.href;
const rvSrc = e => `<span class="rsrc">${e.sources.length > 1 ? 'Sources' : 'Source'}: ${e.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(', ')}</span>`;
const rvDay = d => +d.slice(8) + ' ' + MON[d.slice(5, 7) - 1];

function reviewView() {
  const months = MON.map((m, i) => [m, RV.openings.filter(e => +e.date.slice(5, 7) === i + 1)]).filter(r => r[1].length);
  const post = `https://x.com/intent/post?text=${encodeURIComponent(`What India opened in ${RV.year}, on one map:`)}&url=${encodeURIComponent(SITE.url.replace(/\/$/, '') + '/2026/')}`;
  return `<section class="rhero"><div class="wrap rgrid">
    <div class="rcopy"><h1>${RV.year} in review</h1><p class="lede">${esc(RV.lede)}</p>${rvStats()}
     <a class="btn" href="${esc(post)}" target="_blank" rel="noopener">Share on X</a></div>
    <figure class="rmap"><div id="rmap"></div><figcaption class="note"><span class="sw b"></span>Opened in ${RV.year} <span class="sw old"></span>Expressways open before <span class="dot b"></span>New metro line <i>Numbers match the list below. Dashes are a rough route.</i></figcaption></figure>
   </div></section>
  <section class="band"><div class="wrap"><div class="hd2"><h2>The biggest openings</h2></div>
   <ol class="rbig">${rvBig().map(e => `<li id="open-${e.rank}"><span class="rn">${e.rank}</span><div><p class="rk"><b>${esc(e.big)}</b><span>${rvDay(e.date)}</span></p><h3><a href="${esc(rvHref(e))}">${esc(e.title)}</a></h3><p>${esc(e.text)}</p>${rvSrc(e)}</div></li>`).join('')}</ol></div></section>
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>Month by month</h2><p>Every opening we recorded, including roads and lines that opened only in part.</p></div></div>
   <div class="rmon">${months.map(([m, L]) => `<section><h3>${m}</h3><ul>${L.map(e => `<li><time datetime="${e.date}">${rvDay(e.date)}</time><div><h4>${icon(e.cat === 'vb' ? 'me' : e.cat)}<a href="${esc(rvHref(e))}">${esc(e.title)}</a>${e.km ? `<span>${fmt1(e.km)} km</span>` : ''}</h4>${e.rank ? '' : `<p>${esc(e.text)}</p>`}${rvSrc(e)}</div></li>`).join('')}</ul></section>`).join('')}</div></div></section>
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>What didn't open on time</h2><p>Projects that were promised for ${RV.year} and aren't open yet.</p></div></div>
   <div class="rlate">${RV.late.map(e => `<div><h3><a href="${esc(rvHref(e))}">${esc(e.title)}</a></h3><p class="rwas"><span>Promised <s>${esc(e.was)}</s></span><b>${esc(e.now)}</b></p><p>${esc(e.text)}</p>${rvSrc(e)}</div>`).join('')}</div></div></section>
  <section class="band"><div class="wrap"><div class="hd2"><div><h2>What to watch in ${RV.year + 1}</h2><p>Target dates, and targets slip.</p></div></div>
   <ul class="rnext">${RV.next.map(e => `<li><b>${esc(e.when)}</b><div><h3><a href="${esc(rvHref(e))}">${esc(e.title)}</a></h3><p>${esc(e.text)}</p>${rvSrc(e)}</div></li>`).join('')}</ul>
   <p class="note rhow">How we counted: the expressway total covers only roads that opened from end to end this year, so part-openings such as the Delhi–Amritsar–Katra are listed but not added in. The metro total is every new stretch in the list. Last checked ${dmy(RV.checked)}. Something missing or wrong? <a href="#method-fix">Tell us</a>.</p></div></section>`;
}

// The map: this year's openings lit green and numbered, over the expressways that were already open. Redrawn when its box changes size.
function wireReview() {
  const box = $('rmap'); if (!box) return;
  geo().then(() => { if (!box.isConnected) return; const ro = new ResizeObserver(() => { box.innerHTML = reviewMap(box.clientWidth); }); ro.observe(box); OBS.push(ro); })
    .catch(() => { box.innerHTML = '<p class="note">The map could not load. Reload the page to try again.</p>'; });
}
function reviewMap(w) {
  const [[lo0, la0], [lo1, la1]] = IND, my = la => Math.log(Math.tan(Math.PI / 4 + la * D2R / 2)) / D2R, pad = 6;
  const k = (w - 2 * pad) / (lo1 - lo0), h = Math.round((my(la1) - my(la0)) * k + 2 * pad);
  const X = lo => pad + (lo - lo0) * k, Y = la => pad + (my(la1) - my(la)) * k;
  const path = pts => { let d = '', lx = 1e9, ly = 1e9; pts.forEach(([a, b], i) => { const x = X(a), y = Y(b); if (i && i < pts.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 1.2) return; d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); lx = x; ly = y; }); return d; };
  const lines = g => g.type === 'LineString' ? [g.coordinates] : g.coordinates;
  const open = p => (RT[p.id] || []).filter(f => f.properties.s === 'b').flatMap(f => lines(f.geometry)).map(path).join('');
  // green only where everything drawn as open on that project opened this year; other part-openings stay grey and are in the list
  const fresh = new Set(RV.openings.filter(e => e.cat === 'ex' && (e.full || ['dak', 'haridwarspur'].includes(e.project))).map(e => e.project));
  const land = D.states.features.map(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat().map(r => path(r) + 'Z').join('')).join('');
  let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Map of India with the expressways, freight corridors, metro lines and airports that opened in ${RV.year}"><path class="land" d="${land}"/>`;
  s += `<path class="old" d="${ALL.filter(p => p.c === 'ex' && !fresh.has(p.id)).map(open).join('')}"/>`;
  s += `<path class="new" d="${[...fresh].map(id => open(BY[id])).join('')}"/>`;
  s += `<path class="new rough" d="${RV.openings.flatMap(e => e.line || []).map(path).join('')}"/>`;
  for (const id of new Set(RV.openings.filter(e => e.cat === 'me').map(e => e.project))) s += `<circle class="met" cx="${X(BY[id].at.lon).toFixed(1)}" cy="${Y(BY[id].at.lat).toFixed(1)}" r="4.5"><title>${esc(BY[id].n)}</title></circle>`;
  const r = w < 460 ? 20 : 26;
  for (const e of RV.openings.filter(e => e.cat === 'ai')) { const a = BY[e.project].at; s += `<g transform="translate(${(X(a.lon) - r / 2).toFixed(1)} ${(Y(a.lat) - r / 2).toFixed(1)}) scale(${r / 24})"><path class="fly" d="${PLANE}"/><title>${esc(e.title)}</title></g>`; }
  for (const e of rvBig()) {
    const a = e.at || [BY[e.project].at.lon, BY[e.project].at.lat], [x, y] = [X(a[0]), Y(a[1])], [u, v] = [X(e.label[0]), Y(e.label[1])];
    s += `<a href="${location.pathname}#open-${e.rank}" data-open="${e.rank}" aria-label="${e.rank}: ${esc(e.title)}"><path class="lead" d="M${x.toFixed(1)} ${y.toFixed(1)}L${u.toFixed(1)} ${v.toFixed(1)}"/><circle class="num" cx="${u.toFixed(1)}" cy="${v.toFixed(1)}" r="12"/><text x="${u.toFixed(1)}" y="${(v + 5).toFixed(1)}">${e.rank}</text></a>`;
  }
  return s + '</svg>';
}
// a number on the map scrolls to its entry (no hash change, which would redraw the page)
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-open]'); if (a) { e.preventDefault(); $('open-' + a.dataset.open)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); } });
