/* 롤토체스 올인원 — 서비스 워커
   정책
   - HTML(문서)은 network-first: 새 버전이 올라오면 다음 실행에서 바로 반영된다.
   - assets/* 같은 정적 파일은 stale-while-revalidate: 캐시를 먼저 주고 뒤에서 갱신한다.
   - 그 밖의 요청(외부 도메인 등)은 브라우저에 그대로 맡긴다. */

var VERSION = 'tft-guide-v1';
var CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png'
];
var MEDIA = ['./assets/champ.webp', './assets/item.webp'];
var NETWORK_TIMEOUT = 4000;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return cache.addAll(CORE).then(function () {
        // 초상화·아이템 스프라이트는 커도 앱 화면에 필수라 미리 받아 둔다.
        // 하나가 실패해도 설치는 계속 진행한다.
        return Promise.all(MEDIA.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
        }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== VERSION) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function fromCache(request, fallbackUrl) {
  return caches.match(request).then(function (hit) {
    if (hit) return hit;
    if (fallbackUrl) return caches.match(fallbackUrl);
    return undefined;
  });
}

function timeout(ms) {
  return new Promise(function (resolve, reject) {
    setTimeout(function () { reject(new Error('timeout')); }, ms);
  });
}

// 문서: 네트워크 우선, 실패하면 캐시에 있는 index.html
function networkFirst(request) {
  return caches.open(VERSION).then(function (cache) {
    return Promise.race([
      fetch(request).then(function (response) {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      }),
      timeout(NETWORK_TIMEOUT).then(function () {
        return fromCache(request, './index.html').then(function (hit) {
          return hit || fetch(request);
        });
      })
    ]).catch(function () {
      return fromCache(request, './index.html').then(function (hit) {
        return hit || Response.error();
      });
    });
  });
}

// 정적 파일: 캐시 우선 + 뒤에서 갱신
function staleWhileRevalidate(request) {
  return caches.open(VERSION).then(function (cache) {
    return cache.match(request).then(function (hit) {
      var network = fetch(request).then(function (response) {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      }).catch(function () { return hit; });
      return hit || network;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (/\/assets\//.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (/manifest\.webmanifest$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
