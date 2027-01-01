// O app abre sem internet; só transcrever e interpretar precisam dela.
const CACHE = 'voz-clara-__VERSAO__', ARQUIVOS = __ARQUIVOS__;
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS))); });
addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('voz-clara-') && n !== CACHE) await caches.delete(n);
  await clients.claim();
})()));
addEventListener('fetch', e => {
  if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin)
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
