/* config.js: the few settings you fill in once. Everything else reads from here.
   Leave a value as '' until you have it; the site hides or falls back for anything empty. */
'use strict';
const SITE = {
  name: 'India Under Construction',
  // Your address once the domain is live, with https:// and no slash at the end.
  // When the domain is live, also swap the github.io address in robots.txt, sitemap.xml and index.html (og:url, og:image, canonical).
  url: 'https://octavian115.github.io/building_india',
  // The inbox that receives corrections and questions, shown publicly on the Method, Terms and Privacy pages.
  email: 'indiaunderconstruction2047@gmail.com',
  // The Google Form for corrections: in the form, press Send → link icon → copy the forms.gle link.
  form: '',
  // The GitHub repository, e.g. 'https://github.com/your-name/building-india' (optional).
  repo: 'https://github.com/octavian115/building_india',
  // The base map: address of india.pmtiles on Cloudflare R2, e.g. 'https://tiles.yourdomain.in/india.pmtiles'.
  // Made by .github/workflows/basemap.yml. Leave '' to show the plain map without streets.
  tiles: '',
  // Cloudflare Web Analytics token: dash.cloudflare.com → Analytics & Logs → Web Analytics →
  // Add a site → copy the token from the snippet. Not needed if you host on Cloudflare Pages
  // and switch Web Analytics on there (it is added automatically).
  cfToken: 'cc216dd19dbf4ad58fc38af69927f97f',
  // Shown in the footer and on the Terms page.
  since: 2026,
  updated: '26 December 2026', // date of the last change to the Privacy and Terms pages
};

// Privacy-friendly visit counts: no cookies, no personal data, nothing loads until a token is set.
if (SITE.cfToken) {
  const s = document.createElement('script');
  s.type = 'module'; // as in Cloudflare's own snippet
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  // spa: true also counts moves inside the site (#metro, #p-dme ...), but Cloudflare drops the # part,
  // so they add to the views of the page the visitor started on
  s.setAttribute('data-cf-beacon', JSON.stringify({ token: SITE.cfToken, spa: true }));
  document.head.append(s);
}

// Where "Report a correction" goes, best option first. `what` is the project or page name.
function fixLinks(what) {
  const out = [];
  if (SITE.form) out.push({ href: SITE.form, label: 'Use the correction form', pri: true });
  if (SITE.email) {
    const sub = encodeURIComponent('Correction: ' + (what || ''));
    const body = encodeURIComponent(`Page: ${location.href}\n\nWhat is wrong or out of date?\n\n\nOfficial source link (PIB, ministry, NHAI, metro corporation):\n`);
    out.push({ href: `mailto:${SITE.email}?subject=${sub}&body=${body}`, label: 'Email ' + SITE.email, pri: !SITE.form });
  }
  if (SITE.repo) out.push({ href: SITE.repo + '/issues/new?template=correction.yml', label: 'Open a GitHub issue' });
  return out;
}
