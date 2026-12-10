
(() => {
    'use strict';

    const STORAGE_KEY = 'moboMiniGuideSeenV1';

    /* =========================
       안내 메시지 등록
    ========================= */

    const GUIDES = {

        'work-add': {
            basic: true,
            title: '좋아하는 작품을 등록해 보세요!',
            message:
                '작품 제목, 연재 일정, 회차당 필요 재화를 입력하면 나만의 작품 리스트가 만들어져요.'
        },

        'work-schedule': {
            title: '연재 일정 설정하기',
            message:
                '연재 요일은 여러 개 선택할 수 있어요. 격주 연재는 최근 연재한 날을 선택해 주세요.'
        },

        'work-batch': {
            anchor: '#btn-mode-batch',
            title: '여러 작품을 한 번에!',
            message:
                '요일별로 작품 제목을 입력한 뒤 엔터, 쉼표 또는 스페이스바를 두 번 누르면 여러 작품을 등록할 수 있어요.'
        },

        'work-ten': {
            anchor: '#mobo-schedule-types [data-schedule="ten"]',
            title: '연재일을 간편하게 입력하세요.',
            message:
                '3만 입력해도 3/13/23으로 자동완성돼요. 작품의 실제 연재일에 맞게 입력해 주세요.'
        },

        'work-return': {
            anchor: '#mobo-return-toggle',
            title: '복귀하는 날을 기억해 드려요.',
            message:
                '복귀 날짜를 설정하면 일정에 맞춰 연재 목록으로 돌아와요. 날짜를 모른다면 미정으로 설정해 주세요.'
        },

        'work-cycle': {
            anchor: '#mobo-cycle-menu:not([hidden])[data-kind="cycle"]',
            title: '정기 휴재란?',
            message:
                '일정 연재가 끝난 뒤, 한 주 쉬는 휴재설정이에요. 작품의 연재 패턴에 맞는 주기를 선택한 뒤 현재 주차를 설정해 주세요.'
        },

        'wallet-expire': {
            anchor: '#expire-modal-label',
            title: '소멸 예정 재화부터 사용해요!',
            message:
                '현재 잔액에는 일반 재화만 입력하고, 소멸 예정 재화는 따로 등록해 주세요. 정산할 때 소멸 예정 재화부터 우선 차감돼요.'
        },

        'tab-break': {
            title: '휴재 중인 작품 모아보기',
            message:
                '휴재 작품의 복귀 날짜를 설정하면 해당 일정에 맞춰 다시 연재 목록에서 확인할 수 있어요.'
        },

        'tab-complete': {
            title: '완결 작품 모아보기',
            message:
                '완결 처리한 작품을 한곳에서 확인할 수 있어요. 더 이상 연재 정산에 포함되지 않아요.'
        },

        'tab-biweekly': {
            title: '격주 연재 작품 모아보기',
            message:
                '2주 간격으로 연재되는 작품의 일정과 다음 연재일을 확인할 수 있어요.'
        },

        'tab-ten-day': {
            title: '10일 연재 작품 모아보기',
            message:
                '10일 주기로 연재되는 작품과 작품별 연재 일정을 확인할 수 있어요.'
        },

        'attendance': {
            title: '원클릭으로 출석하기!',
            message:
                '버튼을 누르면 해당 플랫폼의 출석 페이지로 이동하고, 모보의 출석 기록도 함께 반영돼요. 한 번 더 눌러 출석하러 가볼까요?'
        },

        'today-deduction': {
            anchor: '#side-nav [onclick="deductToday()"]',
            title: '오늘 볼 작품을 미리 정산해요!',
            message:
                '오늘 연재되는 작품 중 감상할 작품을 선택해 필요한 재화를 한 번에 차감할 수 있어요. 작품을 등록하고 확인해 보세요.'
        },

        'monthly-report': {
            anchor: '#side-nav [onclick="showMonthlyReport()"]',
            title: '이번 달 감상 기록을 한눈에!',
            message:
                '이번 달에 사용한 재화와 정산한 작품 기록을 플랫폼별 영수증으로 확인하고 이미지로 저장할 수 있어요.'
        },


        /* 추가 기능 안내 - 모든 이용자 */

        'work-card-preview': {
            allUsers: true,
            title: '작품을 조금 더 자세히 볼까요?',
            message: '작품 카드를 길게 누르면 큰 표지와 작품 제목을 확인할 수 있어요.',
            desktopMessage: '작품 제목이 잘려 보인다면 제목 위에 마우스를 올려 전체 제목을 확인해 보세요.'
        },

        'webtoon-day-clock': {
            allUsers: true,
            title: '밤 10시부터 내일의 연재 일정!',
            message: '모보의 연재 일정은 밤 10시에 다음 날로 바뀌어요. 출석 기록은 자정을 기준으로 확인해요.'
        },

        'notification-settings': {
            allUsers: true,
            title: '모보가 대신 기억해 드려요!',
            message: '전체 알림을 켜고 원하는 알림을 선택한 뒤 정보 전송에 동의해 저장해 주세요. 기기의 알림 권한도 허용해야 해요.'
        },

        'past-deduction': {
            allUsers: true,
            title: '밀린 감상 기록을 정리해요!',
            message: '같은 작품의 미정산 회차는 한 묶음으로 표시돼요. 실제 정산할 작품만 선택해 주세요. 선택하지 않은 내역은 다시 표시되지 않아요.'
        },

        'work-cleanup': {
            allUsers: true,
            title: '여러 작품을 한 번에 관리해요!',
            message: '삭제할 작품을 선택해 한꺼번에 정리할 수 있어요.'
        },

        'hiatus-cleanup': {
            allUsers: true,
            title: '휴재 작품도 한 번에 관리해요!',
            message: '장기휴재 작품만 선택해 한꺼번에 연재중으로 전환할 수 있어요. 더 이상 감상하지 않는 작품은 선택해서 삭제할 수도 있어요.'
        },

        'pending-schedule': {
            allUsers: true,
            title: '아직 연재일이 설정되지 않았어요!',
            message: '작품의 수정 버튼을 눌러 실제 격주·10일 연재일을 설정해 주세요. 설정이 끝난 작품은 이 목록에서 자동으로 제외돼요.'
        },



        'menu-help': {
            basic: true,
            anchor: '#side-nav .nav-header',
            title: '언제든 다시 확인할 수 있어요!',
            message:
                '기본 튜토리얼과 사용 가이드는 메뉴 → 기록 및 도움말 → 모보 사용 가이드에서 다시 확인할 수 있어요.'
        }

    };

    const TAB_GUIDES = {
        '휴재': 'tab-break',
        '완결': 'tab-complete',
        '격주 연재': 'tab-biweekly',
        '10일 연재': 'tab-ten-day'
    };

    let root = null;
    let currentGuide = null;
    let currentAnchor = null;
    let currentContext = null;
    let frame = 0;
    let fullHeight = 0;

    /* =========================
       확인한 안내 기록 관리
    ========================= */

    function readSeen() {
        try {
            return JSON.parse(
                localStorage.getItem(STORAGE_KEY) || '{}'
            ) || {};
        } catch {
            return {};
        }
    }

    function markSeen(key) {
        const seen = readSeen();

        seen[key] = true;

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(seen)
        );
    }

    /* =========================
       사용자별 표시 조건
    ========================= */

    function canShow(key) {

        const guide = GUIDES[key];

        if (!guide) return false;

        // 기본 튜토리얼 중에는 표시하지 않기
        if (
            typeof window.moboIsTourBlockingMiniGuide !== 'function' ||
            window.moboIsTourBlockingMiniGuide()
        ) {
            return false;
        }

        // 신규 세부 안내는 모든 이용자에게 표시
        if (guide.allUsers) return !readSeen()[key];
        const completed =
            localStorage.getItem('moboTourCompletedV1') === '1';

        const skipped =
            localStorage.getItem('moboTourSkippedV1') === '1';

        const paused =
            localStorage.getItem('moboTourLaterV1') === '1';

        let progress = null;

        try {
            progress = JSON.parse(
                localStorage.getItem('moboTourProgressV1') || 'null'
            );

            if (progress?.version !== 1) {
                progress = null;
            }
        } catch {
            progress = null;
        }

        const existing =
            window.moboReleaseAudience === 'existing' ||
            localStorage.getItem('moboReleaseAudienceV1') === 'existing';

        // 메뉴 사용 가이드 안내는 건너뛰기·중단 사용자 기준

        if (key === 'menu-help') {
            return (skipped || paused) &&
                !readSeen()[key];
        }
        // 기존 사용자는 익숙한 기본 기능 안내 생략
        if (existing && !skipped && !paused && !progress) {
            return false;
        }

        // 사용자 상태가 확인되지 않으면 표시하지 않기
        if (!completed && !skipped && !paused && !progress) {
            return false;
        }

        // 완료한 사용자는 기본 기능 설명 생략
        if (completed && guide.basic) {
            return false;
        }

        // 이미 작품 등록을 배운 중단 사용자
        if (
            key === 'work-add' &&
            progress?.phase &&
            ![
                'overview', 'day', 'add',
                'title', 'weekday', 'coin', 'save'
            ].includes(progress.phase)
        ) {
            return false;
        }

        // 기존 연재 일정 도움말 확인 기록 유지
        if (
            key === 'work-schedule' &&
            localStorage.getItem('moboWorkScheduleTipSeenV1')
        ) {
            return false;
        }

        return !readSeen()[key];
    }

    /* =========================
       위치 계산
    ========================= */


    function layout() {

        if (!root || !currentGuide) return;

        if (window.moboIsTourBlockingMiniGuide?.()) {
            hide();
            return;
        }

        if (currentContext && !contextStillOpen(currentContext)) {
            hide();
            return;
        }

        const viewport = window.visualViewport;

        const width = viewport?.width || window.innerWidth;
        const height = viewport?.height || window.innerHeight;

        const offsetLeft = viewport?.offsetLeft || 0;
        const offsetTop = viewport?.offsetTop || 0;

        const activeInput = document.activeElement?.matches(
            'input, textarea, [contenteditable="true"]'
        );

        const keyboardOpen =
            activeInput && fullHeight - height > 120;

        root.style.visibility = 'hidden';

        if (keyboardOpen || height < 240 || width < 100) {
            return;
        }

        /* 기능별 말풍선 기준 위치 */

        let targets = [];

        if (currentAnchor) {

            targets = [currentAnchor];

        } else if (currentGuide === 'work-add') {

            targets = [
                document.getElementById('add-mode-toggle-container')
            ];

        } else if (currentGuide === 'work-schedule') {

            targets = [
                document.getElementById('mobo-schedule-toggle')
            ];

        } else if (GUIDES[currentGuide]?.anchor) {

            targets = [
                document.querySelector(
                    GUIDES[currentGuide].anchor
                )
            ];

        } else if (currentGuide.startsWith('tab-')) {

            targets = [
                ...document.querySelectorAll(
                    '#main-content-area .platform-header'
                ),
                document.querySelector('.day-nav')
            ];

        }

        const margin = 16;
        const gap = 12;

        const visibleRight = offsetLeft + width;
        const visibleBottom = offsetTop + height;

        // 현재 화면에서 실제로 보이는 요소 찾기
        const target = targets.find(el => {

            if (!el || !el.getClientRects().length) return false;

            const rect = el.getBoundingClientRect();

            return (
                rect.width > 0 &&
                rect.height > 0 &&
                rect.bottom > offsetTop &&
                rect.top < visibleBottom &&
                rect.right > offsetLeft &&
                rect.left < visibleRight
            );

        });

        if (!target) return;

        const rect = target.getBoundingClientRect();

        const bubbleWidth = Math.min(300, width - margin * 2);

        root.style.width = bubbleWidth + 'px';

        const bubbleHeight = root.offsetHeight;

        const targetCenter =
            (Math.max(rect.left, offsetLeft) +
                Math.min(rect.right, visibleRight)) / 2;

        // 화면 좌우 밖으로 벗어나지 않도록 제한
        const left = Math.max(
            offsetLeft + margin,
            Math.min(
                targetCenter - bubbleWidth / 2,
                visibleRight - bubbleWidth - margin
            )
        );

        const below = rect.bottom + gap;
        const above = rect.top - bubbleHeight - gap;

        const fitsBelow =
            below >= offsetTop + margin &&
            below + bubbleHeight <= visibleBottom - margin;

        const fitsAbove =
            above >= offsetTop + margin &&
            above + bubbleHeight <= visibleBottom - margin;

        let top;

        // 아래쪽 우선, 공간이 부족하면 위쪽 표시
        if (fitsBelow) {

            top = below;
            root.dataset.position = 'below';

        } else if (fitsAbove) {

            top = above;
            root.dataset.position = 'above';

        } else {

            // 표시할 공간이 부족하면 잠시 숨기기
            return;

        }

        // 말풍선 꼬리가 안내 대상을 가리키도록 조정
        const arrowX = Math.max(
            20,
            Math.min(
                bubbleWidth - 20,
                targetCenter - left
            )
        );

        root.style.setProperty(
            '--mobo-guide-arrow-x',
            arrowX + 'px'
        );

        root.style.left = left + bubbleWidth / 2 + 'px';
        root.style.top = top + 'px';

        root.style.visibility = 'visible';
    }


    function scheduleLayout() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(layout);
    }

    /* =========================
       안내 닫기
    ========================= */

    function hide(acknowledge = false) {

        if (acknowledge === true && currentGuide) {
            markSeen(currentGuide);
        }

        cancelAnimationFrame(frame);

        root?.remove();

        root = null;
        currentGuide = null;
        currentAnchor = null;
        currentContext = null;
    }

    /* =========================
   정산 기능 미리보기
========================= */

    function showSettlementExample(key) {

        if (document.getElementById('mobo-settlement-guide')) {
            return false;
        }

        if (!window.HTMLDialogElement ||
            !HTMLDialogElement.prototype.showModal) {
            return false;
        }

        const isToday = key === 'today-deduction';

        const title = isToday
            ? '오늘 작품 정산'
            : '이번 달 월말정산';

        const description = isToday
            ? '오늘 감상할 작품을 선택하면 필요한 재화를<br>한 번에 차감할 수 있어요.'
            : '이번 달 감상한 작품에 사용한 재화를 플랫폼별로 확인하고 영수증 이미지로 저장할 수 있어요.';


        /* 오늘 작품 정산 예시 */

        const todayExample = `

        <div class="mobo-settlement-example-label">
            정산 화면 예시
        </div>

        <div class="mobo-settlement-example-title">
            오늘 볼 3개 작품을 미리 정산할까요?
        </div>

        <label class="mobo-settlement-example-row">
            <input type="checkbox" checked>

            <span class="mobo-settlement-example-name">
                [봄툰] 우리의 계절
            </span>

            <span class="mobo-settlement-example-price"
                style="color:#d36a9c;">3 C</span>
        </label>

        <label class="mobo-settlement-example-row">
            <input type="checkbox" checked>

            <span class="mobo-settlement-example-name">
                [봄툰] 새벽의 온도
            </span>

            <span class="mobo-settlement-example-price"
                style="color:#d36a9c;">4 C</span>
        </label>

        <label class="mobo-settlement-example-row">
            <input type="checkbox" checked>

            <span class="mobo-settlement-example-name">
                [레진] 다정한 순간
            </span>

            <span class="mobo-settlement-example-price"
                style="color:#dc6269;">3 C</span>
        </label>

        <div class="mobo-settlement-receipt-total">
            <span>선택한 작품</span>
            <span class="mobo-settlement-example-count">
                3개
            </span>
        </div>

        <div class="mobo-settlement-example-actions"
            aria-hidden="true">

            <span>모두 건너뛰기</span>
            <span>선택한 작품 정산</span>

        </div>
    `;


        /* 월말정산 예시 */

        const monthlyExample = `

        <div class="mobo-settlement-example-label">
            월말정산 예시
        </div>

        <div class="mobo-settlement-receipt-head">

            <span>봄툰 정산</span>

            <button type="button"
    class="mobo-settlement-example-save">

    <i data-lucide="eye"></i>
    미리보기

</button>

        </div>

        <div class="mobo-settlement-example-row">

            <span class="mobo-settlement-example-name">
                우리의 계절
            </span>

            <span>24 C</span>

        </div>

        <div class="mobo-settlement-example-row">

            <span class="mobo-settlement-example-name">
                새벽의 온도
            </span>

            <span>16 C</span>

        </div>

        <div class="mobo-settlement-example-row">

            <span class="mobo-settlement-example-name">
                봄이 오는 순간
            </span>

            <span>12 C</span>

        </div>

        <div class="mobo-settlement-receipt-total">

            <span>소계</span>
            <span>52 C</span>

        </div>

        <div class="mobo-sample-receipt" hidden>

    <img class="mobo-sample-receipt-image"
        alt="봄툰 예시 정산 영수증">

    <a class="mobo-sample-receipt-download"
        download="모보_봄툰_예시_정산서.png">

        <i data-lucide="download"></i>
        예시 영수증 이미지 저장

    </a>

</div>
    `;


        /* 예시 가이드 생성 */

        const dialog = document.createElement('dialog');

        dialog.id = 'mobo-settlement-guide';

        dialog.setAttribute(
            'aria-labelledby',
            'mobo-settlement-guide-title'
        );

        dialog.innerHTML = `

        <div class="mobo-settlement-guide-label">
            <i data-lucide="info"></i>
            처음 사용하는 기능이에요!
        </div>

        <button type="button"
            class="mobo-settlement-guide-close"
            aria-label="미리보기 닫기">

            <i data-lucide="x"></i>

        </button>

        <h3 id="mobo-settlement-guide-title">
            ${title}
        </h3>

        <p class="mobo-settlement-guide-desc">
            ${description}
        </p>

        <div class="mobo-settlement-example">

            ${isToday ? todayExample : monthlyExample}

        </div>

        <p class="mobo-settlement-guide-notice">

            ${isToday
                ? '예시 화면이므로 실제 재화는 차감되지 않아요.'
                : '예시 화면으로 실제 감상 기록과는 무관해요.'}

            확인 후 메뉴를 다시 누르면
            실제 기능을 이용할 수 있어요.

        </p>

        <button type="button"
            class="mobo-settlement-guide-confirm">

            확인했어요

        </button>
    `;


        /* 모보 공통 모달 레이아웃 연결 */

        dialog.classList.add('mobo-extra-modal');

        const header = document.createElement('div');
        header.className = 'mobo-extra-header';

        const scroll = document.createElement('div');
        scroll.className = 'mobo-modal-scroll';
        scroll.id = 'mobo-settlement-guide-scroll';

        const fields = document.createElement('div');
        fields.className = 'mobo-extra-fields';
        fields.id = 'mobo-settlement-guide-fields';

        const footer = document.createElement('div');
        footer.className = 'mobo-extra-footer';


        /* 상단 고정 영역 */

        header.append(
            dialog.querySelector('.mobo-settlement-guide-label'),
            dialog.querySelector('#mobo-settlement-guide-title'),
            dialog.querySelector('.mobo-settlement-guide-desc')
        );


        /* 본문 스크롤 영역 */

        fields.append(
            dialog.querySelector('.mobo-settlement-example')
        );

        scroll.appendChild(fields);


        /* 하단 고정 영역 */

        footer.append(
            dialog.querySelector('.mobo-settlement-guide-notice'),
            dialog.querySelector('.mobo-settlement-guide-confirm')
        );

        dialog.append(header, scroll, footer);

        let disposeModalScroll = null;

        /* 등장 후 닫기 처리 */

        function closeExample() {

            if (dialog.classList.contains('is-closing')) {
                return;
            }

            function finish() {

                disposeModalScroll?.();

                if (dialog.open) dialog.close();

                dialog.remove();
            }

            if (
                window.matchMedia(
                    '(prefers-reduced-motion: reduce)'
                ).matches
            ) {
                finish();
                return;
            }

            dialog.classList.add('is-closing');

            setTimeout(finish, 200);
        }

        dialog.querySelector('.mobo-settlement-guide-close')
            .addEventListener('click', closeExample);

        dialog.querySelector('.mobo-settlement-guide-confirm')
            .addEventListener('click', closeExample);

        dialog.addEventListener('cancel', event => {

            event.preventDefault();
            closeExample();
        });


        /* 배경 클릭 시 닫기 */

        dialog.addEventListener('click', event => {

            if (event.target !== dialog) return;

            const rect = dialog.getBoundingClientRect();

            if (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
            ) {
                closeExample();
            }
        });

        /* 월말정산 예시 영수증 체험 */

        if (!isToday) {

            const previewButton = dialog.querySelector(
                '.mobo-settlement-example-save'
            );

            const receipt = dialog.querySelector(
                '.mobo-sample-receipt'
            );

            const receiptImage = receipt.querySelector('img');

            const downloadLink = receipt.querySelector('a');

            let generatedImage = null;


            function updatePreviewButton(expanded) {

                previewButton.innerHTML = expanded
                    ? '<i data-lucide="eye-off"></i> 닫기'
                    : '<i data-lucide="eye"></i> 미리보기';

                previewButton.setAttribute(
                    'aria-expanded',
                    String(expanded)
                );

                window.lucide?.createIcons();
            }


            previewButton.setAttribute('aria-expanded', 'false');


            previewButton.addEventListener('click', () => {

                // 이미 생성한 영수증은 다시 생성하지 않음

                if (generatedImage) {

                    if (receipt.classList.contains('is-closing')) {
                        return;
                    }

                    if (receipt.hidden) {

                        receipt.hidden = false;

                        updatePreviewButton(true);

                    } else {

                        updatePreviewButton(false);

                        if (
                            window.matchMedia(
                                '(prefers-reduced-motion: reduce)'
                            ).matches
                        ) {
                            receipt.hidden = true;
                            return;
                        }

                        receipt.classList.add('is-closing');

                        setTimeout(() => {

                            receipt.hidden = true;

                            receipt.classList.remove('is-closing');

                        }, 180);
                    }

                    return;
                }


                previewButton.disabled = true;
                previewButton.textContent = '생성 중...';


                function handlePreview(imgData) {

                    if (
                        !dialog.isConnected ||
                        dialog.classList.contains('is-closing')
                    ) return;

                    previewButton.disabled = false;

                    if (!imgData) {

                        updatePreviewButton(false);

                        return;
                    }

                    generatedImage = imgData;

                    receiptImage.src = imgData;
                    downloadLink.href = imgData;

                    receipt.hidden = false;

                    updatePreviewButton(true);
                }


                try {

                    saveSingleReceipt(
                        'bomtoon',
                        '봄툰',
                        handlePreview
                    );

                } catch (error) {

                    handlePreview(null);

                    console.error(
                        '예시 영수증 생성 실패:',
                        error
                    );
                }

            });

        }

        /* 예시 체크박스 체험 */

        if (isToday) {

            dialog.addEventListener('change', () => {

                const count = dialog.querySelectorAll(
                    'input[type="checkbox"]:checked'
                ).length;

                dialog.querySelector(
                    '.mobo-settlement-example-count'
                ).textContent = count + '개';

            });
        }


        document.body.appendChild(dialog);

        try {

            window.lucide?.createIcons();

            dialog.showModal();

            if (typeof moboInitModalScroll === 'function') {

                disposeModalScroll = moboInitModalScroll(
                    dialog.id,
                    scroll.id,
                    fields.id
                );
            }

            return true;

        } catch {

            dialog.remove();

            return false;
        }
    }

    /* =========================
       안내 표시
    ========================= */


    function show(key, anchor = null, context = null) {

        hide();

        if (!canShow(key)) return;

        const guide = GUIDES[key];

        currentGuide = key;
        currentAnchor = anchor;
        currentContext = context;

        fullHeight = Math.max(
            window.innerHeight,
            window.visualViewport?.height || 0
        );

        root = document.createElement('div');
        root.id = 'mobo-mini-guide';
        root.dataset.guideKey = key;

        // 현재 모달보다 위에 미니가이드 표시
        if (context?.modal) {
            const z = Number(
                getComputedStyle(context.modal).zIndex
            );

            if (Number.isFinite(z)) {
                root.style.zIndex = String(
                    Math.max(8000, z + 1)
                );
            }
        }

        // PC와 모바일 안내 문구 구분
        const message = guide.desktopMessage && isMouseOnly()
            ? guide.desktopMessage
            : guide.message;

        root.innerHTML = `
        <button type="button"
            class="mobo-mini-guide-bubble">

            <span class="mobo-mini-guide-copy">
                <span class="mobo-mini-guide-title"></span>
                <span class="mobo-mini-guide-message"></span>
            </span>

            <span class="mobo-mini-guide-close"
                aria-hidden="true">×</span>

        </button>
    `;

        root.querySelector(
            '.mobo-mini-guide-title'
        ).textContent = guide.title;

        root.querySelector(
            '.mobo-mini-guide-message'
        ).textContent = message;

        const button = root.querySelector('button');

        button.setAttribute(
            'aria-label',
            guide.title + ' ' + message + ' 안내 닫기'
        );

        button.addEventListener('click', () => hide(true));

        root.style.visibility = 'hidden';

        document.body.appendChild(root);

        if (anchor) {

            layout();

            return !!root &&
                root.style.visibility === 'visible';

        }

        scheduleLayout();
    }


    /* =========================
       작품 추가 및 일정 설정
    ========================= */

    document.addEventListener('mobo:work-add-open', () => {
        show('work-add');
    });

    document.getElementById('mobo-schedule-toggle')
        ?.addEventListener('click', event => {

            if (
                event.currentTarget
                    .getAttribute('aria-expanded') === 'true'
            ) {
                show('work-schedule');
            }
        });

    /* =========================
       작품 모아보기 탭
    ========================= */

    /* 작품 등록 세부 기능 안내 */

    document.addEventListener('click', event => {

        const button = event.target.closest('button');

        if (!button || !button.closest('#custom-modal')) {
            return;
        }

        let guideKey = null;

        // 요일별 일괄 추가
        if (
            button.id === 'btn-mode-batch' &&
            button.getAttribute('aria-pressed') === 'true'
        ) {
            guideKey = 'work-batch';
        }

        // 10일 연재
        else if (
            button.matches(
                '#mobo-schedule-types [data-schedule="ten"]'
            )
        ) {
            guideKey = 'work-ten';
        }

        // 복귀 일정 펼치기
        else if (
            button.id === 'mobo-return-toggle' &&
            button.getAttribute('aria-expanded') === 'true'
        ) {
            guideKey = 'work-return';
        }

        // 정기 휴재 주기를 선택한 직후
        // 정기 휴재 선택 메뉴를 열었을 때
        else if (
            button.id === 'mobo-cycle-trigger' &&
            button.getAttribute('aria-expanded') === 'true'
        ) {
            guideKey = 'work-cycle';
        }

        if (!guideKey) return;

        show(guideKey);

        // 모달 애니메이션이 끝난 후 위치 갱신
        const guideRoot = root;

        setTimeout(() => {

            if (
                guideRoot &&
                root === guideRoot &&
                currentGuide === guideKey
            ) {
                scheduleLayout();
            }

        }, 320);

    });

    /* 지갑 및 소멸 예정 재화 안내 */

    document.addEventListener('click', event => {

        const target = event.target.closest(
            '.wallet-item .coin-amount, ' +
            '.wallet-item [id$="-expire-badge"]'
        );

        if (!target) return;

        const modal =
            document.getElementById('coin-update-modal');

        if (
            !modal ||
            getComputedStyle(modal).display === 'none'
        ) {
            return;
        }

        show('wallet-expire');

        const guideRoot = root;

        setTimeout(() => {

            if (
                guideRoot &&
                root === guideRoot &&
                currentGuide === 'wallet-expire'
            ) {
                scheduleLayout();
            }

        }, 320);

    });

    document.addEventListener('mobo:mini-day-change', event => {

        hide();

        const key = TAB_GUIDES[event.detail?.day];

        if (key) {
            show(key);
        }
    });

    document.addEventListener('mobo:mini-guide-hide', () => {
        hide();
    });

    // 다른 화면을 조작하면 현재 안내 숨기기
    document.addEventListener('pointerdown', event => {

        if (root && !root.contains(event.target)) {
            hide();
        }

    }, true);

    /* =========================
       화면 크기 변화 대응
    ========================= */

    window.addEventListener('resize', scheduleLayout);

    window.addEventListener('scroll', scheduleLayout, true);

    window.visualViewport?.addEventListener(
        'resize', scheduleLayout
    );

    window.visualViewport?.addEventListener(
        'scroll', scheduleLayout
    );

    document.addEventListener('focusin', scheduleLayout);
    document.addEventListener('focusout', scheduleLayout);

    window.addEventListener('pagehide', () => hide());

    /* =========================================
   MOBO - 최초 기능 실행 전 미니 가이드
========================================= */

    document.addEventListener('click', event => {

        const button = event.target.closest('button');

        if (!button) return;

        let key = null;

        const action =
            button.getAttribute('onclick') || '';

        // 원클릭 출석

        if (action.includes('goToAttendance(')) {
            key = 'attendance';
        }

        // 오늘 작품 정산

        else if (action.includes('deductToday(')) {
            key = 'today-deduction';
        }

        // 이번 달 월말정산

        else if (action.includes('showMonthlyReport(')) {
            key = 'monthly-report';
        }

        if (!key || !canShow(key)) return;

        // 정산 기능은 말풍선 대신 예시 화면 표시

        if (
            key === 'today-deduction' ||
            key === 'monthly-report'
        ) {

            hide();

            if (showSettlementExample(key)) {

                markSeen(key);

                event.preventDefault();
                event.stopImmediatePropagation();

                return;
            }
        }


        // 처음에는 실제 기능 대신 안내 표시

        const displayed = show(key, button);

        // 안내를 표시할 수 없으면 기존 기능 실행

        if (!displayed) {
            hide();
            return;
        }


        // 다음 클릭부터는 정상적으로 기능 실행

        markSeen(key);

        event.preventDefault();
        event.stopImmediatePropagation();

    }, true);


    /* =========================================
       MOBO - 추가 세부 기능 안내
    ========================================= */

    const CONTEXT_MODALS = [
        {
            id: 'mobo-noti-modal',
            key: 'notification-settings',
            anchor: '.mobo-noti-header'
        },
        {
            id: 'deduction-modal',
            key: 'past-deduction',
            anchor: '#deduction-msg',
            ready: modal => visibleElement(
                modal.querySelector('#deduction-skip-notice')
            )
        },

        {
            id: 'finished-cleanup-modal',
            key: 'work-cleanup',
            anchor: '.cleanup-modal-header',
            ready: modal => !modal.querySelector(
                '#finished-cleanup-title'
            )?.textContent.includes('휴재 작품 관리 및 정리')
        },
        {
            id: 'finished-cleanup-modal',
            key: 'hiatus-cleanup',
            anchor: '.cleanup-modal-header',
            ready: modal => !!modal.querySelector(
                '#finished-cleanup-title'
            )?.textContent.includes('휴재 작품 관리 및 정리')
        },

        {
            id: 'mobo-pending-schedule-modal',
            key: 'pending-schedule',
            anchor: '.mobo-pending-schedule-header',
            ready: modal => !!modal.querySelector(
                '.mobo-pending-schedule-item'
            )
        }
    ];

    const OVERLAY_SELECTOR =
        '.modal-overlay, #side-nav, #filter-modal, dialog[open], #mobo-tour-root';

    const shownInOpenModal = new Set();
    const shownOnHome = new Set();

    let contextTimer = 0;


    /* PC와 터치 기기 구분 */

    function isMouseOnly() {

        return window.matchMedia(
            '(hover: hover) and (pointer: fine)'
        ).matches && !window.matchMedia(
            '(any-pointer: coarse)'
        ).matches;

    }


    /* 실제 화면에 보이는 요소 확인 */

    function visibleElement(el) {

        if (!el?.isConnected || !el.getClientRects().length) {
            return false;
        }

        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();

        return style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            rect.width > 0 &&
            rect.height > 0;

    }


    function onScreen(el) {

        if (!visibleElement(el)) return false;

        const rect = el.getBoundingClientRect();
        const viewport = window.visualViewport;

        const x = viewport?.offsetLeft || 0;
        const y = viewport?.offsetTop || 0;

        const right = x + (
            viewport?.width || window.innerWidth
        );

        const bottom = y + (
            viewport?.height || window.innerHeight
        );

        if (
            rect.right <= x ||
            rect.left >= right ||
            rect.bottom <= y ||
            rect.top >= bottom
        ) {
            return false;
        }

        const list = el.closest('.webtoon-list');

        if (list) {

            const clip = list.getBoundingClientRect();

            if (
                rect.right <= clip.left ||
                rect.left >= clip.right ||
                rect.bottom <= clip.top ||
                rect.top >= clip.bottom
            ) {
                return false;
            }

        }

        return true;

    }


    /* 가장 위에 열린 모달 확인 */

    function topOverlay() {

        const native = [
            ...document.querySelectorAll('dialog[open]')
        ].filter(visibleElement);

        if (native.length) {
            return native[native.length - 1];
        }

        let top = null;
        let highest = -Infinity;

        for (const el of document.querySelectorAll(
            OVERLAY_SELECTOR
        )) {

            if (!visibleElement(el)) continue;

            const z = Number(
                getComputedStyle(el).zIndex
            ) || 0;

            if (z >= highest) {
                top = el;
                highest = z;
            }

        }

        return top;

    }


    function contextStillOpen(context) {

        const overlay = topOverlay();

        return context.modal
            ? overlay === context.modal &&
            (!context.ready || context.ready(context.modal))
            : !overlay;

    }


    /* 미니가이드 표시 예약 */

    function scheduleContextCheck(delay = 180) {

        clearTimeout(contextTimer);

        contextTimer = setTimeout(
            checkContext,
            delay
        );

    }


    /* 현재 화면에 맞는 미니가이드 확인 */

    function checkContext() {

        for (const cfg of CONTEXT_MODALS) {

            const modal = document.getElementById(cfg.id);

            if (
                !visibleElement(modal) ||
                (cfg.ready && !cfg.ready(modal))
            ) {
                shownInOpenModal.delete(cfg.key);
            }
        }

        if (
            currentContext &&
            !contextStillOpen(currentContext)
        ) {
            hide();
        }

        // 기본 튜토리얼 진행 중 표시 금지
        if (
            window.moboIsTourBlockingMiniGuide?.() !== false
        ) return;

        // 이미 다른 안내가 표시 중이면 유지
        if (currentGuide) return;

        // 입력 중에는 안내 표시 금지
        if (document.activeElement?.matches(
            'input, textarea, select, [contenteditable="true"]'
        )) return;


        /* 모달별 안내 */

        const overlay = topOverlay();

        if (overlay) {

            const cfg = CONTEXT_MODALS.find(
                item => item.id === overlay.id &&
                    (!item.ready || item.ready(overlay))
            );

            if (
                !cfg ||
                shownInOpenModal.has(cfg.key) ||
                !canShow(cfg.key) ||
                (cfg.ready && !cfg.ready(overlay))
            ) return;

            const anchor = overlay.querySelector(
                cfg.anchor
            );

            if (
                onScreen(anchor) &&
                show(cfg.key, anchor, {
                    modal: overlay,
                    ready: cfg.ready
                })
            ) {

                shownInOpenModal.add(cfg.key);

            } else if (currentGuide === cfg.key) {

                hide();

            }

            return;

        }


        /* 밤 10시 연재 일정 안내 */

        const timeKey = 'webtoon-day-clock';

        const dayNav =
            document.querySelector('.day-nav');

        if (
            !shownOnHome.has(timeKey) &&
            canShow(timeKey) &&
            onScreen(dayNav)
        ) {

            if (show(timeKey, dayNav, {})) {

                shownOnHome.add(timeKey);
                return;

            }

            if (currentGuide === timeKey) hide();

        }


        /* 작품 카드 미리보기 안내 */

        const cardKey = 'work-card-preview';

        if (
            shownOnHome.has(cardKey) ||
            !canShow(cardKey)
        ) return;

        const desktop = isMouseOnly();

        const selector = desktop
            ? '#main-content-area .webtoon-card-link .card-info .title'
            : '#main-content-area .webtoon-card-link';

        const candidates = [
            ...document.querySelectorAll(selector)
        ].filter(onScreen);

        const anchor = desktop
            ? candidates.find(
                el => el.scrollWidth > el.clientWidth + 1
            ) || candidates[0]
            : candidates[0];

        if (anchor && show(cardKey, anchor, {})) {

            shownOnHome.add(cardKey);

        } else if (currentGuide === cardKey) {

            hide();

        }

    }


    /* 모달 및 작품 목록 변화 감시 */

    const overlayObserver = new MutationObserver(
        () => scheduleContextCheck()
    );

    for (const el of document.querySelectorAll(
        '.modal-overlay, #side-nav, #filter-modal, dialog'
    )) {

        overlayObserver.observe(el, {
            attributes: true,
            attributeFilter: [
                'style', 'class', 'hidden', 'open'
            ]
        });

    }

    for (const el of document.querySelectorAll(
        '#main-content-area .webtoon-list'
    )) {

        overlayObserver.observe(el, {
            childList: true
        });

    }


    /* 동적으로 생성되는 모달 감시 */

    const bodyObserver = new MutationObserver(records => {

        for (const record of records) {

            for (const node of [
                ...record.addedNodes,
                ...record.removedNodes
            ]) {

                if (
                    !(node instanceof Element) ||
                    !node.matches('dialog, #mobo-tour-root')
                ) continue;

                if (
                    node.isConnected &&
                    node.matches('dialog')
                ) {

                    overlayObserver.observe(node, {
                        attributes: true,
                        attributeFilter: [
                            'open', 'class', 'style'
                        ]
                    });

                }

                scheduleContextCheck(320);

            }

        }

    });

    bodyObserver.observe(document.body, {
        childList: true
    });


    /* 화면 진입 및 변경 시 안내 확인 */

    window.addEventListener('load', () => {
        scheduleContextCheck(450);
    });

    window.addEventListener('resize', () => {
        scheduleContextCheck();
    }, { passive: true });

    window.addEventListener('scroll', () => {
        scheduleContextCheck();
    }, {
        capture: true,
        passive: true
    });

    document.addEventListener(
        'mobo:mini-day-change',
        () => scheduleContextCheck(300)
    );

    document.addEventListener('click', event => {

        if (!event.target.closest('#mobo-mini-guide')) {
            scheduleContextCheck(300);
        }

    }, true);

    scheduleContextCheck(650);



    // 이후 다른 기능에서도 재사용
    window.moboMiniGuide = {
        show,
        hide
    };

})();
