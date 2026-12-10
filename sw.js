// ==========================================
// MoBo - Firebase Cloud Messaging
// 기존 PWA 서비스 워커와 함께 사용
// ==========================================


// QA-045G-5 | FCM PUSH 수신 진단
// 테스트 완료 후 제거할 임시 코드

function moboRecordPushArrival(details = {}) {
    return new Promise(resolve => {
        const request = indexedDB.open(
            'mobo-push-receive-qa', 1
        );

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('arrivals')) {
                db.createObjectStore('arrivals', {
                    autoIncrement: true
                });
            }
        };

        request.onerror = () => resolve();

        request.onsuccess = () => {
            const db = request.result;

            try {
                const tx = db.transaction(
                    'arrivals', 'readwrite'
                );

                tx.objectStore('arrivals').add({
                    at: new Date().toISOString(),
                    ...details
                });

                tx.oncomplete = () => {
                    db.close();
                    resolve();
                };

                tx.onerror = tx.onabort = () => {
                    db.close();
                    resolve();
                };
            } catch {
                db.close();
                resolve();
            }
        };
    });
}


self.addEventListener('push', event => {
    event.waitUntil((async () => {
        let payload = null;

        try {
            payload = event.data?.json() || null;
        } catch {
            // 메시지 내용을 읽지 못해도 도착 기록은 남김
        }

        const clients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true
        });

        await moboRecordPushArrival({
            stage: 'push',
            clientCount: clients.length,
            visibleClients: clients.filter(
                client => client.visibilityState === 'visible'
            ).length,
            hasNotification: Boolean(payload?.notification),
            hasData: Boolean(payload?.data)
        });
    })());
});



// QA-045H | 화면 활성 상태에서 생성한 알림 클릭 처리
// Firebase 자동 생성 알림은 기존 Firebase SDK가 처리


// QA-045H-2 | QA 알림 클릭 시 모보 실행
// Firebase SDK import 전에 등록해야 함
self.addEventListener('notificationclick', (event) => {
    event.stopImmediatePropagation();
    event.notification.close();

    event.waitUntil((async () => {
        const targetUrl =
            'https://staging--mobo-demo.netlify.app/';

        const windows = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true
        });

        const existingWindow = windows.find(client => {
            try {
                return new URL(client.url).origin ===
                    new URL(targetUrl).origin;
            } catch {
                return false;
            }
        });

        if (existingWindow) {
            try {
                await existingWindow.focus();
                console.log('✅ [MoBo QA] 기존 앱 활성화');
                return;
            } catch (error) {
                console.warn(
                    '기존 앱 활성화 실패, 새 창 시도',
                    error
                );
            }
        }

        const opened = await self.clients.openWindow(
            targetUrl
        );

        if (!opened) {
            console.warn(
                '⚠️ [MoBo QA] 앱 창을 열지 못했어요.'
            );
        }
    })());
});


// Firebase SDK (compat 방식)
importScripts(
    'https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js'
);

// Firebase 프로젝트 연결
firebase.initializeApp({
    apiKey: "AIzaSyCi-EyujgiOKyj_m4pN2OdXoMJ-UoW5JCY",
    authDomain: "mobo-qa-2026.firebaseapp.com",
    projectId: "mobo-qa-2026",
    storageBucket: "mobo-qa-2026.firebasestorage.app",
    messagingSenderId: "694099450490",
    appId: "1:694099450490:web:7e9bc16ff3f2c7a622b9c3"
});

// 백그라운드 푸시 수신 활성화
const moboFirebaseMessaging = firebase.messaging();



moboFirebaseMessaging.onBackgroundMessage(async payload => {

    const data = payload.data;

    if (!payload.notification && data) {

        if (data.moboQaProbe === 'DATA_TEST') {

            await self.registration.showNotification(
                'MoBo QA 데이터 방식 테스트',
                {
                    body: '잠금화면 알림 수신 확인용입니다.',
                    icon: './icon.png',
                    badge: './notification-badge.png',
                    tag: 'mobo-qa-data-test',
                    renotify: true
                }
            );

        } else if (
            data.moboQaProbe === 'DAILY_TEST' &&
            ['serial', 'expire', 'attendance'].includes(data.kind)
        ) {

            await self.registration.showNotification(
                data.title || 'MoBo QA 자동 알림',
                {
                    body: data.body || '모보에서 확인해 주세요.',
                    icon: './icon.png',
                    badge: './notification-badge.png',
                    tag: 'mobo-qa-daily-' + data.kind,
                    renotify: true
                }
            );
        }
    }

    await moboRecordPushArrival({
        stage: 'fcm-background',
        hasNotification: Boolean(payload.notification),
        hasData: Boolean(payload.data)
    });
});



// 🌟 버전 숫자를 하나 올렸습니다! (적용을 위해)
const CACHE_NAME = 'mobo-qa-cache-v103';
const DYNAMIC_CACHE = 'mobo-dynamic-v19'; // 🌟 외부 이미지/아이콘을 훔쳐(?) 담을 새로운 보조 창고!
const COVER_CACHE = 'mobo-cover-server-v1';

const urlsToCache = [
    './',
    './index.html',
    './guide.html',
    './privacy.html',

    './css/reset.css',
    './css/style.css',
    './css/mobo-onboarding.css',
    './css/guide.css',
    './css/mobo-mini-guide.css',
    './css/mobo-intro.css',

    './js/custom.js',
    './js/mobo-onboarding.js',
    './js/mobo-mini-guide.js',
    './js/mobo-intro.js',

    './manifest.json',

    './images/bomtoon_bg.png',
    './images/lezhin_bg.png',
    './images/mrblue_bg.png',
    './images/ridi_bg.png',

    './images/intro/reader.png',
    './images/intro/works-list.webp',
    './images/intro/works-home.webp',
    './images/intro/schedule.webp',
    './images/intro/settlement-phone.webp',
    './images/intro/settlement-card.webp',
    './images/install/android-step1.webp',
    './images/install/android-step2.webp',
    './images/install/android-step3.webp',
    './images/intro/mobo-intro-logo.webp',

    './images/install/ios-step1.webp',
    './images/install/ios-step2.webp',
    './images/install/ios-step3.webp',
    './images/install/ios-step4.webp',

    './icon.png',
    './notification-badge.png',

    'https://unpkg.com/lucide@latest'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache =>
            cache.addAll(
                urlsToCache.map(url =>
                    new Request(url, { cache: 'reload' })
                )
            )
        )
    );
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    // 옛날 캐시 다 태워버리기 (보조 창고 빼고!)
                    if (
                        cacheName !== CACHE_NAME &&
                        cacheName !== DYNAMIC_CACHE &&
                        cacheName !== COVER_CACHE
                    ) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) return;

    // 업데이트 공지는 이전 캐시 대신 서버에서 직접 확인
    const requestUrl = new URL(event.request.url);

    // 비상용 표지 다운로드는 일반 동적 캐시에 중복 저장하지 않음
    if (
        requestUrl.hostname === 'i.ibb.co' &&
        event.request.mode === 'cors' &&
        event.request.cache === 'no-store'
    ) {
        return;
    }


    // 사용 가이드는 최신 버전 우선 불러오기
    if (
        requestUrl.origin === self.location.origin &&
        requestUrl.pathname.endsWith('/guide.html')
    ) {

        event.respondWith((async () => {

            const cache = await caches.open(CACHE_NAME);

            try {

                const response = await fetch(event.request, {
                    cache: 'no-store'
                });

                if (response.ok) {
                    await cache.put(
                        event.request,
                        response.clone()
                    ).catch(() => { });
                }

                return response;

            } catch (error) {

                return (
                    await cache.match(event.request) ||
                    await cache.match('./guide.html') ||
                    Response.error()
                );

            }

        })());

        return;
    }


    // Live Server에서는 HTML, JS, CSS의 최신 수정본을 바로 읽기
    const localPreview = ['127.0.0.1', 'localhost', '[::1]']
        .includes(self.location.hostname);

    if (
        localPreview &&
        requestUrl.origin === self.location.origin &&
        ['document', 'script', 'style'].includes(event.request.destination)
    ) {
        event.respondWith(
            fetch(event.request, { cache: 'no-store' }).catch(async () =>
                (await caches.match(event.request)) ?? Response.error()
            )
        );
        return;
    }

    // 캐시에 저장된 표지를 실제 이미지로 검증
    if (
        requestUrl.origin === self.location.origin &&
        requestUrl.pathname.endsWith('/__mobo-cover-verify__')
    ) {
        event.respondWith((async () => {
            try {
                const url = requestUrl.searchParams.get('url');
                const parsed = new URL(url);

                if (
                    parsed.protocol !== 'https:' ||
                    parsed.hostname !== 'i.ibb.co' ||
                    event.request.mode !== 'no-cors' ||
                    event.request.destination !== 'image'
                ) {
                    return Response.error();
                }

                return (
                    await caches.match(url, {
                        cacheName: COVER_CACHE
                    })
                ) || Response.error();

            } catch {
                return Response.error();
            }
        })());

        return;
    }

    if (
        requestUrl.origin === self.location.origin &&
        requestUrl.pathname.endsWith('/update.json')
    ) {
        return;
    }

    event.respondWith(
        (async () => {

            // ImgBB 표지 전용 캐시 우선 확인
            if (
                requestUrl.hostname === 'i.ibb.co' &&
                event.request.mode === 'no-cors'
            ) {
                const cover = await caches.match(
                    event.request,
                    { cacheName: COVER_CACHE }
                );

                if (cover) return cover;
            }

            return caches.match(event.request);

        })().then(cachedResponse => {

            if (
                cachedResponse &&
                (
                    cachedResponse.type !== 'opaque' ||
                    event.request.mode === 'no-cors'
                )
            ) {
                return cachedResponse;
            }

            // 2. 창고에 없으면 인터넷에서 가져오기 (ImgBB 사진, 외부 폰트 등)
            return fetch(event.request).then(networkResponse => {
                // 성공적으로 가져왔다면, 다음 오프라인을 위해 보조 창고(DYNAMIC)에 몰래 복사해둡니다!
                if (networkResponse && networkResponse.status === 200) {
                    const responseToCache = networkResponse.clone();
                    caches.open(DYNAMIC_CACHE).then(cache => {
                        cache.put(event.request, responseToCache);
                    });
                }
                return networkResponse;
            }).catch(() => {
                // 3. 오프라인인데 창고에도 없을 때 에러 뿜고 앱 멈추지 않게 조용히 무시하기
                console.log('오프라인: 외부 리소스를 가져올 수 없습니다.', event.request.url);
            });
        })
    );
});