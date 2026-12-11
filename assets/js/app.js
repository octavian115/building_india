/* app.js: routing (#home, #expressways, #p-<id>, #following, #method, #terms, #privacy), navigation, ticker and event handling. */
'use strict';
let STORY_IO = null;
const $ = id => document.getElementById(id);

function renderNav(cur) {
  $('nav').innerHTML = [['home', 'Home'], ...Object.values(CAT).map(c => [c.slug, c.name]), ['following', 'Following' + (FOL.length ? ' (' + FOL.length + ')' : '')], ['method', 'Method']]
    .map(([h, t]) => `<a href="#${h}" ${h === cur ? 'aria-current="page"' : ''}>${t}</a>`).join('');
}
function renderTicker() {
  const items = D.news.items.slice(0, 10).map(n => `<a href="${BY[n.project] ? '#p-' + n.project : esc(n.url)}"><span>${dmy(n.date)}</span>${esc(n.title)}</a>`).join('');
  $('tk').innerHTML = `<div>${items}</div><div aria-hidden="true">${items}</div>`;
}
const toast = t => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('on'), 2600); };

function results() {
  const q = ($('q')?.value || '').trim().toLowerCase(), r = $('res'); if (!r) return;
  if (!q && !S.state) { r.innerHTML = ''; return; }
  const hits = ALL.filter(p => inState(p, S.state) && (!q || (p.n + ' ' + p.states.map(stName).join(' ') + ' ' + (p.segs ? p.segs.flatMap(g => g.k.map(NM)).join(' ') : NM(p.city || '')) + ' ' + CAT[p.c].name).toLowerCase().includes(q)));
  r.innerHTML = hits.length ? hits.slice(0, 30).map(p => `<a href="#p-${p.id}">${pill(p.st)}<span>${esc(p.n)}</span><small>${CAT[p.c].name}</small></a>`).join('') : '<p class="note" style="padding:8px 10px;margin:0">No projects match. Try a city such as Pune or Surat.</p>';
}

function wireStory() {
  const sc = $('sc'); if (!sc) return;
  let cur = -1;
  const show = i => { if (i === cur) return; cur = i; drawChart(sc, STEPS[i].chart); $('sth').textContent = STEP_META[i][0]; $('ssrc').textContent = STEP_META[i][1]; document.querySelectorAll('.step').forEach(s => s.classList.toggle('on', +s.dataset.step === i)); };
  show(0);
  // the step nearest the middle of the screen drives the chart
  const steps = [...document.querySelectorAll('.step')];
  let raf = 0;
  const pick = () => { raf = 0; const mid = innerHeight / 2; let best = 0, bd = Infinity;
    steps.forEach((s, i) => { const r = s.getBoundingClientRect(), d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = i; } });
    show(best); };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(pick); };
  addEventListener('scroll', onScroll, { passive: true });
  STORY_IO = { disconnect: () => removeEventListener('scroll', onScroll) };
  const ro = new ResizeObserver(() => { const i = cur; cur = -1; show(i); }); ro.observe(sc); OBS.push(ro);
}

function wireCalc() {
  const g = $('g'), t = $('t'); if (!g) return;
  const upd = () => {
    const gv = +g.value, tv = +t.value, P = project(gv, tv, 2025, 2075);
    $('gv').textContent = gv.toFixed(1) + '%'; $('tv').textContent = tv.toFixed(1) + '%';
    for (const el of [g, t]) el.style.setProperty('--v', (100 * (el.value - el.min) / (el.max - el.min)) + '%');
    $('cy').textContent = P.cross ? '~' + P.cross : 'Not by 2075';
    $('cx').textContent = P.cross ? `At ${gv.toFixed(1)}% a year, India's income per person would pass the upper-middle income line in about ${P.cross}, ${P.cross - 2025} years from the latest data. It would be reclassified the following July.` : 'At this pace India\'s income does not catch up with the rising line. Growth has to beat the rise in the line.';
    document.querySelectorAll('[data-pre]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pre === gv + ',' + tv));
    drawChart($('cc'), 'proj', { g: gv, t: tv });
  };
  g.oninput = t.oninput = upd; upd();
  const ro = new ResizeObserver(upd); ro.observe($('cc')); OBS.push(ro);
}

function render() {
  clearMaps(); if (STORY_IO) { STORY_IO.disconnect(); STORY_IO = null; }
  const h = location.hash.slice(1) || 'home', main = $('main'), R = SLUG();
  let map = null, cur = h;
  if (h.startsWith('p-') && BY[h.slice(2)]) {
    const p = BY[h.slice(2)]; main.innerHTML = projView(p); cur = CAT[p.c].slug; document.title = p.n + ' · Building India';
    map = { cats: [p.c], focus: p.id, box: p._box, show: { b: 1, u: 1, p: 1 } };
  } else if (R[h]) {
    main.innerHTML = catView(R[h]); document.title = CAT[R[h]].name + ' · Building India';
    map = { cats: [R[h]], state: S.state, show: S.show, onState: n => { S.state = S.state === n ? '' : n; render(); } };
  } else if (h === 'following') { main.innerHTML = folView(); document.title = 'Following · Building India'; }
  else if (h.startsWith('method')) { cur = 'method'; main.innerHTML = methodView(); document.title = 'Method and sources · Building India'; if (h === 'method-fix') setTimeout(() => $('fix')?.scrollIntoView(), 0); }
  else if (h === 'terms') { cur = ''; main.innerHTML = termsView(); document.title = 'Terms and disclaimer · Building India'; }
  else if (h === 'privacy') { cur = ''; main.innerHTML = privacyView(); document.title = 'Privacy · Building India'; }
  else if (h === 'atlas' || h === 'calc') { cur = 'home'; renderHome(); setTimeout(() => $(h)?.scrollIntoView(), 50); return; }
  else { cur = 'home'; renderHome(); return; }
  renderNav(cur); mountMap(map);
}
function renderHome() {
  $('main').innerHTML = home(); document.title = 'Building India · Track every expressway, metro and rail project';
  renderNav('home'); results(); wireStory(); wireCalc();
  mountMap({ cats: S.cats, state: S.state, show: S.show, onState: n => { S.state = S.state === n ? '' : n; refreshAtlas(); } });
  const mk = $('mk'); if (mk) requestAnimationFrame(() => requestAnimationFrame(() => { mk.style.left = mk.dataset.to; }));
}
// redraw only the atlas section, so the page does not jump back to the top
function refreshAtlas() {
  const a = $('atlas'); if (!a) return render();
  if (LMAP) { LMAP.remove(); LMAP = null; }
  a.outerHTML = homeAtlas(); results();
  mountMap({ cats: S.cats, state: S.state, show: S.show, onState: n => { S.state = S.state === n ? '' : n; refreshAtlas(); } });
}
function mountMap(o) {
  const fig = $('map'); if (!fig || !o) return;
  mapInto(fig, o);
  if (o.state) { const b = document.createElement('button'); b.className = 'zoomout'; b.textContent = '‹ All India'; b.onclick = () => { S.state = ''; onHome() ? refreshAtlas() : render(); }; fig.append(b); }
}
const onHome = () => !!$('atlas');

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tg]');
  if (t) { const k = t.dataset.tg; S.show[k] = S.show[k] ? 0 : 1; if (!S.show.b && !S.show.u && !S.show.p) S.show[k] = 1; onHome() ? refreshAtlas() : render(); return; }
  const c = e.target.closest('[data-cat]');
  if (c) { const k = c.dataset.cat, i = S.cats.indexOf(k); if (i >= 0 && S.cats.length > 1) S.cats.splice(i, 1); else if (i < 0) S.cats.push(k); refreshAtlas(); return; }
  const pre = e.target.closest('[data-pre]');
  if (pre) { const [g, t] = pre.dataset.pre.split(','); $('g').value = g; $('t').value = t; $('g').oninput(); return; }
  const r = e.target.closest('[data-row]');
  if (r) { S.state = S.state === r.dataset.row ? '' : r.dataset.row; render(); scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const f = e.target.closest('#fol');
  if (f) { const id = location.hash.slice(3), i = FOL.indexOf(id); if (i >= 0) { FOL.splice(i, 1); toast('Unfollowed'); } else { FOL.push(id); toast('Following. Find it under Following.'); } saveF();
    const on = FOL.includes(id); f.classList.toggle('on', on); f.textContent = on ? 'Following ✓' : '+ Follow'; f.setAttribute('aria-pressed', on); renderNav(CAT[BY[id].c].slug); return; }
  const sc = e.target.closest('[data-sc]');
  if (sc) { const box = $('soon'); box.scrollBy({ left: +sc.dataset.sc * box.clientWidth * .8, behavior: 'smooth' }); }
});
document.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('[data-row]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); } });
document.addEventListener('change', e => { if (e.target.id === 'cs') { S.state = e.target.value; render(); } if (e.target.id === 'hs') { S.state = e.target.value; refreshAtlas(); } });
document.addEventListener('input', e => { if (e.target.id === 'q') results(); });
document.addEventListener('submit', e => { e.preventDefault(); const a = document.querySelector('#res a'); if (a) location.hash = a.getAttribute('href'); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if ((h === 'atlas' || h === 'calc') && onHome()) { $(h).scrollIntoView({ behavior: 'smooth' }); return; } render(); scrollTo(0, 0); });

loadAll().then(() => { renderTicker(); render(); }).catch(e => {
  console.error('init', e && e.stack || e);
  $('main').innerHTML = '<div class="wrap band">The data could not load. Reload the page to try again.</div>';
});
