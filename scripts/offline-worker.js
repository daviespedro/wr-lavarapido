self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('wr-static-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && ['', '/caixa', '/clientes', '/patio', '/marketing', '/catalogo', '/orcamentos', '/fornecedores', '/fidelidade', '/notificacoes'].includes(url.pathname.replace(/\/$/, ''))) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok || response.status < 500) return response;
      } catch {
        // The app shell was saved during installation.
      }
      const cache = await caches.open(CACHE);
      return (await cache.match('/index.html')) ?? Response.error();
    })());
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname, { ignoreVary: true })).then(response => response ?? fetch(request)));
  }
});
