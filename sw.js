/* Service worker: fa aprire l'app subito (anche con poca rete) e tiene in memoria
   i pezzi di mappa già visti. I dati dei luoghi hanno una cache propria in app. */
const VERSION = 'urbex-v4';
const SHELL = `${VERSION}-shell`;
const TILES = `${VERSION}-tiles`;
const MAX_TILES = 1500;

const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest', 'data/osm-sicilia.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isTile = url => url.hostname.endsWith('arcgisonline.com');
const isShell = url => url.origin === location.origin ||
  ['unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isTile(url)) {
    // Pezzi di mappa: prima la memoria, poi la rete.
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); trim(c); }
      return res;
    }));
    return;
  }

  if (isShell(url)) {
    // File dell'app: risposta immediata dalla memoria, aggiornata in background.
    e.respondWith(caches.open(SHELL).then(async c => {
      const hit = await c.match(req, { ignoreSearch: url.origin === location.origin && url.pathname.endsWith('/') });
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; })
        .catch(() => hit);
      return hit || net;
    }));
  }
  // Wikidata, Wikipedia, Overpass: sempre dalla rete (l'app ha già la sua cache).
});

let trimming = false;
async function trim(c) {
  if (trimming) return;
  trimming = true;
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
  trimming = false;
}
