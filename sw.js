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
const CACHE_NAME = 'mobo-qa-cache-v112';
const DYNAMIC_CACHE = 'mobo-dynamic-v20'; // 🌟 외부 이미지/아이콘을 훔쳐(?) 담을 새로운 보조 창고!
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

// ==========================================
// QA-048A | 서비스 워커 안전한 업데이트
// ==========================================

const MOBO_SW_LOCAL_PREVIEW = [
    '127.0.0.1',
    'localhost',
    '[::1]'
].includes(self.location.hostname);


// 새 버전 설치

self.addEventListener('install', event => {

    event.waitUntil((async () => {

        const cache = await caches.open(CACHE_NAME);

        // 모보 내부 필수 파일
        const required = urlsToCache.filter(
            url => url.startsWith('./')
        );

        // 외부 라이브러리
        const optional = urlsToCache.filter(
            url => !url.startsWith('./')
        );


        // 필수 파일은 모두 확보해야 설치 성공

        await cache.addAll(
            required.map(url =>
                new Request(url, {
                    cache: 'reload'
                })
            )
        );


        // 외부 CDN 장애로 전체 설치가
        // 실패하지 않도록 별도로 처리

        for (const url of optional) {

            try {

                await cache.add(
                    new Request(url, {
                        cache: 'reload'
                    })
                );

            } catch (error) {

                console.warn(
                    '[MoBo SW] 외부 리소스 갱신 실패:',
                    url
                );

                try {

                    const previous =
                        await caches.match(url);

                    if (previous) {

                        await cache.put(
                            url,
                            previous
                        );

                    }

                } catch (fallbackError) {

                    console.warn(
                        '[MoBo SW] 이전 리소스 복원 실패:',
                        fallbackError
                    );

                }

            }

        }


        console.log(
            '[MoBo SW] 필수 파일 설치 완료:',
            CACHE_NAME
        );


        // Live Server에서는 즉시 활성화
        // 배포 환경에서는 기존 앱 사용 종료까지 대기

        if (MOBO_SW_LOCAL_PREVIEW) {

            await self.skipWaiting();

        }

    })());

});


// 새 버전 활성화

self.addEventListener('activate', event => {

    event.waitUntil((async () => {

        const cacheNames = await caches.keys();

        const currentVersion = Number(
            CACHE_NAME.match(/v(\d+)$/)?.[1]
        );

        for (const name of cacheNames) {

            // 현재 버전과 표지 관련 캐시는 보호

            if (
                name === CACHE_NAME ||
                name === DYNAMIC_CACHE ||
                name === COVER_CACHE
            ) continue;


            // 모보의 이전 앱 캐시만 삭제

            const match =
                name.match(/^mobo-qa-cache-v(\d+)$/);

            if (
                !match ||
                !Number.isFinite(currentVersion) ||
                Number(match[1]) >= currentVersion
            ) continue;

            try {

                await caches.delete(name);

                console.log(
                    '[MoBo SW] 이전 앱 캐시 정리:',
                    name
                );

            } catch (error) {

                console.warn(
                    '[MoBo SW] 이전 캐시 정리 실패:',
                    error
                );

            }

        }


        // 로컬 개발 환경에서만 즉시 제어권 확보

        if (MOBO_SW_LOCAL_PREVIEW) {

            await self.clients.claim();

        }

        console.log(
            '[MoBo SW] 활성화 완료:',
            CACHE_NAME
        );

    })());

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


    // ==========================================
    // Live Server 최신 개발 파일 및 오프라인 캐시 갱신
    // ==========================================

    const localPreview = [
        '127.0.0.1',
        'localhost',
        '[::1]'
    ].includes(self.location.hostname);

    if (
        localPreview &&
        requestUrl.origin === self.location.origin &&
        ['document', 'script', 'style'].includes(
            event.request.destination
        )
    ) {

        event.respondWith((async () => {

            const cache = await caches.open(CACHE_NAME);

            try {

                // 온라인에서는 최신 개발 파일 우선

                const response = await fetch(
                    event.request,
                    { cache: 'no-store' }
                );

                // 정상 응답만 오프라인 캐시에 갱신

                if (response.ok) {

                    try {

                        await cache.put(
                            event.request,
                            response.clone()
                        );

                    } catch (error) {

                        console.warn(
                            '[MoBo] 개발 캐시 갱신 실패:',
                            error
                        );

                    }

                }

                return response;

            } catch (error) {

                // 오프라인에서는 마지막으로 저장한 파일 사용

                return (
                    await cache.match(event.request) ||
                    Response.error()
                );

            }

        })());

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

    // ==========================================
    // QA-048C | 리소스별 캐시 안전 관리
    // ==========================================

    const request = event.request;

    const sameOrigin =
        requestUrl.origin === self.location.origin;

    const isCoverRequest =
        requestUrl.hostname === 'i.ibb.co' &&
        (
            request.destination === 'image' ||
            request.mode === 'no-cors'
        );

    const staticHosts = [
        'cdn.jsdelivr.net',
        'unpkg.com',
        'cdnjs.cloudflare.com',
        'fonts.googleapis.com',
        'fonts.gstatic.com',
        'www.gstatic.com'
    ];

    const staticTypes = [
        'script',
        'style',
        'font',
        'image'
    ];

    const isExternalStatic =
        !sameOrigin &&
        staticHosts.includes(requestUrl.hostname) &&
        staticTypes.includes(request.destination);

    const isLocalAsset =
        sameOrigin &&
        [
            'document',
            'script',
            'style',
            'font',
            'image',
            'manifest'
        ].includes(request.destination);


    // API 및 기타 요청은 브라우저에서 직접 처리

    if (
        !isLocalAsset &&
        !isExternalStatic &&
        !isCoverRequest
    ) return;


    // 앱 파일과 작품 표지를 동적 캐시에
    // 무분별하게 중복 저장하지 않음

    const useDynamicCache =
        isExternalStatic ||
        (
            sameOrigin &&
            ['image', 'font'].includes(
                request.destination
            )
        );


    event.respondWith((async () => {

        // 캐시 오류가 발생해도 네트워크 요청 가능

        async function readCache(name) {

            try {

                const cached = await caches.match(
                    request,
                    { cacheName: name }
                );

                if (
                    cached &&
                    (
                        cached.type !== 'opaque' ||
                        request.mode === 'no-cors'
                    )
                ) {

                    return cached;

                }

            } catch (error) {

                console.warn(
                    '[MoBo SW] 캐시 조회 실패:',
                    name,
                    error
                );

            }

            return null;

        }


        // 1. 작품 표지 전용 캐시

        if (
            isCoverRequest &&
            request.mode === 'no-cors'
        ) {

            const cover =
                await readCache(COVER_CACHE);

            if (cover) return cover;

        }


        // 2. 현재 앱 버전 캐시

        const appResource =
            await readCache(CACHE_NAME);

        if (appResource) return appResource;


        // 3. 외부 리소스 및 기존 표지 보조 캐시

        if (useDynamicCache || isCoverRequest) {

            const dynamicResource =
                await readCache(DYNAMIC_CACHE);

            if (dynamicResource) {
                return dynamicResource;
            }

            // 구버전 모보의 작품 표지 캐시 호환
            if (isCoverRequest) {
                const legacyCover =
                    await readCache('mobo-dynamic-v4');

                if (legacyCover) {
                    return legacyCover;
                }
            }

        }


        // 4. 캐시에 없으면 네트워크 요청

        try {

            const response = await fetch(request);

            const cacheControl =
                response.headers.get(
                    'Cache-Control'
                ) || '';

            if (
                useDynamicCache &&
                !isCoverRequest &&
                response.ok &&
                response.status === 200 &&
                request.cache !== 'no-store' &&
                !request.headers.has('Authorization') &&
                !/\b(no-store|private)\b/i.test(
                    cacheControl
                )
            ) {

                try {

                    const cache = await caches.open(
                        DYNAMIC_CACHE
                    );

                    // 저장 완료 후 응답 반환

                    await cache.put(
                        request,
                        response.clone()
                    );

                } catch (error) {

                    // 용량 부족 등 캐시 저장에 실패해도
                    // 앱 화면은 정상적으로 표시

                    console.warn(
                        '[MoBo SW] 동적 캐시 저장 실패:',
                        error
                    );

                }

            }

            return response;

        } catch (error) {

            // 오프라인에서 리소스를 구할 수 없는 경우

            console.log(
                '[MoBo SW] 리소스 사용 불가:',
                request.url
            );

            return Response.error();

        }

    })());

});