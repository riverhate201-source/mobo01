/* MoBo onboarding QA preview.
 * Activated only by ?moboTour=1. No automatic first-visit trigger.
 * No changes to saved work, wallet, attendance or notification preferences.
 */
(() => {
    'use strict';

    /* 개발용 가이드 초기화 */

    const moboGuideTest =
        new URLSearchParams(location.search)
            .get('moboGuideTest') === '1';

    if (moboGuideTest) {

        const guideKeys = [
            'moboIntroSeenV1',
            'moboWebWelcomeSeenV1',
            'moboAppWelcomeSeenV1',
            'moboTourCompletedV1',
            'moboTourSkippedV1',
            'moboTourProgressV1',
            'moboTourLaterV1',
            'moboMiniGuideSeenV1',
            'moboWorkScheduleTipSeenV1',
            'moboBackupGuideSeenV1'
        ];

        guideKeys.forEach(key => {
            localStorage.removeItem(key);
        });

        // 새로고침할 때마다 초기화되는 현상 방지
        const url = new URL(location.href);

        url.searchParams.delete('moboGuideTest');
        url.searchParams.delete('moboTour');
        url.searchParams.delete('from');

        history.replaceState(history.state, '', url);

    }

    const MOBO_TOUR_LATER_KEY = 'moboTourLaterV1';
    const MOBO_TOUR_SKIPPED_KEY = 'moboTourSkippedV1';


    /* 마지막으로 진행한 튜토리얼 STEP */
    const MOBO_TOUR_PROGRESS_KEY = 'moboTourProgressV1';

    let moboTourFinished = false;

    /* 튜토리얼 전체 완료 처리 */
    function moboFinishTour() {
        moboTourFinished = true;

        localStorage.removeItem(MOBO_TOUR_PROGRESS_KEY);
        localStorage.removeItem(MOBO_TOUR_LATER_KEY);
    }

    function moboReadTourProgress() {
        try {
            const raw = localStorage.getItem(
                MOBO_TOUR_PROGRESS_KEY
            );

            if (!raw) return null;

            const saved = JSON.parse(raw);

            return saved?.version === 1 &&
                typeof saved.phase === 'string'
                ? saved
                : null;

        } catch (error) {
            console.warn('튜토리얼 기록 읽기 실패:', error);
            return null;
        }
    }


    /* 튜토리얼 시작 버튼 표시 상태 */

    /* 튜토리얼 진행 여부에 따라 하단 버튼 변경 */
    function updateTourStartButton() {
        const button =
            document.getElementById('mobo-tour-start-floating');

        if (!button) return;

        const tourRequested = new URLSearchParams(
            window.location.search
        ).get('moboTour') === '1';

        const savedProgress = moboReadTourProgress();

        const paused =
            localStorage.getItem(MOBO_TOUR_LATER_KEY) === '1' ||
            !!savedProgress;

        const buttonLabel = savedProgress
            ? '튜토리얼 이어하기'
            : '튜토리얼 시작하기';

        const label =
            button.querySelector('.mobo-tour-start-label');

        if (label) {
            label.textContent = buttonLabel;
        }

        button.setAttribute('aria-label', buttonLabel);

        button.style.display =
            paused && !tourRequested ? 'inline-flex' : 'none';
    }


    /* 기존 새로고침 버튼과 같은 영역에 생성 */
    function setupTourStartButton() {
        const wrapper =
            document.querySelector('.sync-btn-wrapper');

        if (!wrapper) return;

        let button =
            document.getElementById('mobo-tour-start-floating');

        if (!button) {
            button = document.createElement('button');
            button.id = 'mobo-tour-start-floating';
            button.className = 'mobo-tour-start-floating';
            button.type = 'button';

            button.innerHTML = `
    <i data-lucide="book-open" aria-hidden="true"></i>
    <span class="mobo-tour-start-label">
        튜토리얼 시작하기
    </span>
`;


            button.addEventListener('click', () => {
                if (active) return;

                const hasSavedProgress = !!moboReadTourProgress();

                localStorage.removeItem(MOBO_TOUR_LATER_KEY);

                // 주소만 변경하고 페이지는 새로고침하지 않음
                const url = new URL(window.location.href);
                url.searchParams.set('moboTour', '1');

                window.history.pushState(
                    { moboTour: true },
                    '',
                    url.pathname + url.search + url.hash
                );

                updateTourStartButton();

                // 저장된 기록이 있으면 바로 해당 STEP으로
                // 없다면 시작 화면을 즉시 표시
                waitForApp(hasSavedProgress);
            });


            wrapper.appendChild(button);
        }

        updateTourStartButton();

        // Lucide 책 아이콘 생성
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            setupTourStartButton,
            { once: true }
        );
    } else {
        setupTourStartButton();
    }


    const TOTAL = 7;
    const PHASES = [
        'overview',
        'day',
        'add',
        'title',
        'weekday',
        'coin',
        'save'
    ];

    const WEEKDAYS = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
    const COPY = {

        overview: {
            title: '요일별 작품 모아보기',
            body: '요일별로 연재되는 작품을 모아볼 수 있습니다. ‘전체’ 탭에서는 모든 요일에 등록된 작품을 한눈에 확인할 수 있습니다.',
            hint: ''
        },
        day: {
            title: '해당 요일탭 선택하기',
            body: '이제 월요일 탭을 눌러보세요. 월요일에 연재되는 작품을 확인할 수 있습니다.',
            hint: '강조된 월요일 버튼을 눌러주세요.'
        },

        add: {
            title: '첫 작품 등록하기',
            body: '원하는 플랫폼에서 작품을 등록할 수 있습니다. 강조된 ‘+ 추가’ 버튼을 눌러주세요.',
            hint: '실제 작품 추가 화면이 열립니다.'
        },
        title: {
            title: '작품 제목 입력하기',
            body: '이제 작품을 등록해 보겠습니다. "테스트" 라는 제목을 입력해 보세요. 입력을 마치면 ‘다음’을 눌러주세요.',
            hint: '링크와 업로드 시간은 나중에 추가하셔도 됩니다.'
        },
        weekday: {
            title: '연재 요일 선택하기',
            body: '작품이 연재되는 요일을 이곳에서 선택할 수 있습니다. 현재는 월요일이 기본으로 선택되어 있습니다.',
            hint: '여러 요일에 연재되는 작품이라면 해당 요일을 추가로 선택할 수 있습니다.'
        },

        coin: {
            title: '1화당 필요 재화 입력하기',
            body: '작품 한 회차를 감상하는 데 필요한 재화를 입력해 주세요. 무료 작품은 0으로 입력하시면 됩니다.',
            hint: '플랫폼에 따라 코인, 캐시 또는 머니 단위로 관리됩니다.'
        },

        save: {
            title: '작품 저장하기',
            body: '입력한 제목과 요일을 확인한 후 ‘저장하기’를 눌러주세요. 작품이 실제 목록에 등록됩니다.',
            hint: '내용을 다시 확인하려면 ‘이전 스텝’을 눌러주세요.'
        }
    };

    let root = null, card = null, current = null, active = false, timer = 0;
    let startCount = 0, tourOpenedModal = false, frame = 0;

    const launchedAsApp =
        window.matchMedia('(display-mode: standalone)').matches ||
        navigator.standalone === true;


    // 기존 사용자와 신규 사용자 구분
    const audienceKey = 'moboReleaseAudienceV1';

    let releaseAudience = localStorage.getItem(audienceKey);

    if (!['existing', 'new'].includes(releaseAudience)) {

        const hasTourHistory = [
            'moboWebWelcomeSeenV1',
            'moboAppWelcomeSeenV1',
            'moboTourCompletedV1',
            'moboTourProgressV1',
            'moboTourLaterV1'
        ].some(key => localStorage.getItem(key) !== null);

        const hasOldRecords = [
            'WEBTOON_APP_STABLE_V1',
            'lastCheckDate',
            'lastBackupDate',
            'lastSeenUpdateId'
        ].some(key => localStorage.getItem(key) !== null);

        releaseAudience =
            !hasTourHistory && hasOldRecords
                ? 'existing'
                : 'new';

        localStorage.setItem(
            audienceKey,
            releaseAudience
        );
    }

    window.moboReleaseAudience = releaseAudience;

    const isExistingUser =
        releaseAudience === 'existing';

    const firstWebVisit =
        (moboGuideTest && !launchedAsApp) ||
        !launchedAsApp &&
        !localStorage.getItem('moboWebWelcomeSeenV1') &&
        !localStorage.getItem('moboReturnLastOpenedAt') &&
        !localStorage.getItem(MOBO_TOUR_LATER_KEY) &&
        !moboReadTourProgress();

    const firstAppVisit =
        (moboGuideTest && launchedAsApp) ||
        launchedAsApp && !localStorage.getItem('moboAppWelcomeSeenV1');

    const tourRequested =
        new URL(location.href).searchParams.get('moboTour') === '1';

    let entryPending = tourRequested || (
        moboGuideTest || !isExistingUser &&
        !localStorage.getItem('moboTourCompletedV1') &&
        !localStorage.getItem(MOBO_TOUR_SKIPPED_KEY) &&
        (firstWebVisit || firstAppVisit)
    );

    // 기본 튜토리얼과 미니 가이드 중복 방지
    window.moboIsTourBlockingMiniGuide = function () {
        return active || entryPending;
    };

    const deferredPopups = new Set();

    window.moboDeferTourPopup = function (callback) {
        if (!entryPending && !active) return false;
        deferredPopups.add(callback);
        return true;
    };

    let tourFullViewportHeight = 0;
    let tourLayoutSettleTimer = 0;
    let miniGuide = null;

    let focus = null, masks = [];

    let tutorialPlatform = null;

    let tutorialSavedIndex = -1;
    let tutorialSavedTitle = '';
    let tourOpenedActionModal = false;
    let tutorialTitleDraft = null;
    let chapter2ProgressExperienced = false;
    let chapter2StepAbort = null;

    let tourOpenedCoinModal = false;

    const MOBO_CHAPTER3_STEPS = [
        'chapter3-wallet',
        'chapter3-open-wallet',
        'chapter3-balance',
        'chapter3-expire'
    ];


    /* =========================================
       CHAPTER 4 · 계산기와 빠른 차감
    ========================================= */

    let tourOpenedCalcModal = false;
    let tourOpenedNav = false;

    const MOBO_CHAPTER4_STEPS = [
        'chapter4-menu',
        'chapter4-open-calc',
        'chapter4-quick-tab',
        'chapter4-quick-platform',
        'chapter4-quick-amount',
        'chapter4-quick-actions',
        'chapter4-calc-tab',
        'chapter4-calc-example',
        'chapter4-calc-current',
        'chapter4-calc-price',
        'chapter4-coinback-toggle',
        'chapter4-coinback-percent',
        'chapter4-calc-run',
        'chapter4-calc-result',
        'chapter4-result-wallet',
        'chapter4-result-deduct',
        'chapter4-cum-entry',
        'chapter4-cum-list',
        'chapter4-cum-actions',
        'chapter4-cum-demo',
        'chapter4-cum-demo-toggle',
        'chapter4-cum-demo-result',
        'chapter4-cum-demo-include',
        'chapter4-cum-demo-restored'
    ];

    const MOBO_CALC_INPUT_STEPS = {
        'chapter4-calc-example': 'calc-total',
        'chapter4-calc-current': 'calc-current',
        'chapter4-calc-price': 'calc-price',
        'chapter4-coinback-percent': 'calc-coinback-percent'
    };

    // 계산 결과를 유지해야 하는 단계
    const MOBO_CALC_RESULT_STEPS = [
        'chapter4-calc-result',
        'chapter4-result-wallet',
        'chapter4-result-deduct',
        'chapter4-cum-entry'
    ];

    // 누적 계산 연습용 화면 단계
    const MOBO_CUM_DEMO_STEPS = [
        'chapter4-cum-demo',
        'chapter4-cum-demo-toggle',
        'chapter4-cum-demo-result',
        'chapter4-cum-demo-include',
        'chapter4-cum-demo-restored'
    ];

    // 누적 계산 화면 단계
    const MOBO_CUM_LIST_STEPS = [
        'chapter4-cum-list',
        'chapter4-cum-actions',
        ...MOBO_CUM_DEMO_STEPS
    ];

    const MOBO_CALC_READONLY_STEPS = [
        'chapter4-quick-platform',
        'chapter4-quick-actions',
        'chapter4-calc-result',
        'chapter4-result-wallet',
        'chapter4-result-deduct',

        ...MOBO_CUM_LIST_STEPS.filter(
            step => ![
                'chapter4-cum-demo-toggle',
                'chapter4-cum-demo-include'
            ].includes(step)
        )
    ];

    const MOBO_CALC_PRACTICE_STEPS = [
        ...Object.keys(MOBO_CALC_INPUT_STEPS),
        'chapter4-coinback-toggle',
        'chapter4-calc-run',
        ...MOBO_CALC_RESULT_STEPS,
        ...MOBO_CUM_LIST_STEPS
    ];



    /* 챕터 2 단계 목록 */
    const MOBO_CHAPTER2_STEPS = [
        'chapter2-cards',
        'chapter2-summary',
        'chapter2-filter',
        'chapter2-detail',
        'chapter2-info',
        'chapter2-image',
        'chapter2-progress',
        'chapter2-menu',
        'chapter2-actions'
    ];

    /* 작품 추가 중 입력한 내용 보관 */
    function moboGetTourDraft() {
        const modal = document.getElementById('custom-modal');

        if (modal?.style.display !== 'flex') return null;

        const fieldIds = [
            'input-title',
            'input-url',
            'input-time',
            'input-coin',
            'input-progress'
        ];

        const values = {};

        fieldIds.forEach(id => {
            values[id] =
                document.getElementById(id)?.value || '';
        });

        return {
            values,
            days: [
                ...document.querySelectorAll(
                    'input[name="day-chk"]:checked'
                )
            ].map(el => el.value)
        };
    }

    /* 현재 진행 단계 저장 */
    function moboSaveTourProgress() {
        if (moboTourFinished || !active || !current) return;

        const validPhase =
            Object.hasOwn(RECORD_STEPS, current) ||
            PHASES.includes(current) ||
            MOBO_CHAPTER2_STEPS.includes(current) ||
            MOBO_CHAPTER3_STEPS.includes(current) ||
            MOBO_CHAPTER4_STEPS.includes(current) ||
            [
                'done',
                'chapter2-intro',
                'chapter3-intro',
                'chapter3-complete',
                'chapter4-intro',
                'chapter4-complete'
            ].includes(current);

        if (!validPhase) return;

        const old = moboReadTourProgress();

        const saved = {
            version: 1,
            phase: current,
            platform: tutorialPlatform,
            index: tutorialSavedIndex,
            title: tutorialSavedTitle,
            progressExperienced: chapter2ProgressExperienced,
            draft: moboGetTourDraft() || old?.draft || null,

            quickDraft: (
                current.startsWith('chapter4-') &&
                document.getElementById('calc-modal')
                    ?.style.display === 'flex'
            )
                ? {
                    platform:
                        document.getElementById(
                            'quick-deduct-platform'
                        )?.value || 'lezhin',

                    amount:
                        document.getElementById(
                            'quick-deduct-amount'
                        )?.value || ''
                }
                : old?.quickDraft || null,

            calcDraft: (
                current.startsWith('chapter4-') &&
                document.getElementById('calc-modal')
                    ?.style.display === 'flex'
            )
                ? {
                    'calc-total':
                        document.getElementById(
                            'calc-total'
                        )?.value || '',

                    'calc-current':
                        document.getElementById(
                            'calc-current'
                        )?.value || '',

                    'calc-price':
                        document.getElementById(
                            'calc-price'
                        )?.value || '',

                    'calc-coinback-percent':
                        document.getElementById(
                            'calc-coinback-percent'
                        )?.value || ''
                }
                : old?.calcDraft || null
        };

        try {
            localStorage.setItem(
                MOBO_TOUR_PROGRESS_KEY,
                JSON.stringify(saved)
            );

            // 진행 기록 저장 후 버튼 상태도 동기화
            updateTourStartButton();
        } catch (error) {
            console.warn('튜토리얼 기록 저장 실패:', error);
        }
    }


    /* 온보딩에서 등록한 연습 작품 찾기 */
    function moboFindTutorialWorkIndex() {
        const works =
            state[tutorialPlatform]?.['월요일'];

        if (!Array.isArray(works) || !tutorialSavedTitle) {
            return -1;
        }

        // 기존에 기억한 위치부터 확인
        if (
            tutorialSavedIndex >= 0 &&
            works[tutorialSavedIndex]?.title === tutorialSavedTitle
        ) {
            return tutorialSavedIndex;
        }

        // 작품 순서가 바뀌었다면 제목으로 재검색
        return works.findIndex(
            work => work?.title === tutorialSavedTitle
        );
    }

    /* 연습 작품이 삭제되었을 때 안전하게 복구 */
    function moboRecoverMissingTutorialWork() {
        chapter2StepAbort?.abort();

        if (tourOpenedActionModal) {
            if (typeof closeActionModal === 'function') {
                closeActionModal();
            }

            tourOpenedActionModal = false;
        }

        unlockTutorialDays();

        // 없어진 작품에 대한 참조만 초기화
        tutorialSavedIndex = -1;
        tutorialSavedTitle = '';
        tutorialTitleDraft = null;
        chapter2ProgressExperienced = false;

        // 기존에 저장된 잘못된 진행 위치 초기화
        localStorage.removeItem(MOBO_TOUR_PROGRESS_KEY);

        // 작품 등록이 가능한 월요일 화면으로 이동
        changeDay('월요일');

        current = 'add';
        moboSaveTourProgress();

        // 기존 환영 화면 레이아웃 사용
        cover(
            '연습 작품을 찾을 수 없어요',
            '이전에 등록했던 연습 작품이 삭제되거나 이동된 것 같아요. 작품 등록 단계로 돌아가 새 작품을 등록하면 튜토리얼을 계속할 수 있어요.',
            '다시 등록하기',
            'missing-work'
        );
    }


    /* 저장된 단계로 복귀 */
    function moboRestoreTourProgress(saved) {
        if (!saved) {
            showPhase('overview');
            return;
        }

        const phase = saved.phase;

        tutorialPlatform = saved.platform || null;
        tutorialSavedIndex =
            Number.isInteger(saved.index) ? saved.index : -1;

        tutorialSavedTitle = saved.title || '';

        chapter2ProgressExperienced =
            saved.progressExperienced === true;

        if (Object.hasOwn(RECORD_STEPS, phase)) {
            showRecordsStep(phase);
            return;
        }
        // 챕터 1 복원
        if (PHASES.includes(phase)) {

            if (!['overview', 'day'].includes(phase)) {
                changeDay('월요일');
            }

            const requiresModal = [
                'title', 'weekday', 'coin', 'save'
            ].includes(phase);

            if (requiresModal) {
                if (!tutorialPlatform) {
                    showPhase('add');
                    return;
                }

                openAddModal(tutorialPlatform);
                tourOpenedModal = true;

                const draft = saved.draft;

                if (draft?.values) {
                    Object.entries(draft.values).forEach(
                        ([id, value]) => {
                            const input =
                                document.getElementById(id);

                            if (input) input.value = value;
                        }
                    );
                }

                if (Array.isArray(draft?.days)) {
                    document.querySelectorAll(
                        'input[name="day-chk"]'
                    ).forEach(input => {
                        input.checked =
                            draft.days.includes(input.value);
                    });
                }

                // 제목 입력 이외의 단계에서 키보드 자동 열림 방지
                if (phase !== 'title') {
                    window.setTimeout(() => {
                        document.getElementById(
                            'input-title'
                        )?.blur();
                    }, 150);
                }
            }

            showPhase(phase);
            return;
        }

        // 등록했던 연습 작품이 필요한 단계인지 확인
        const requiresTutorialWork =
            phase === 'done' ||
            phase === 'chapter2-intro' ||
            MOBO_CHAPTER2_STEPS.includes(phase);

        if (requiresTutorialWork) {
            const foundIndex =
                moboFindTutorialWorkIndex();

            if (foundIndex < 0) {
                moboRecoverMissingTutorialWork();
                return;
            }

            tutorialSavedIndex = foundIndex;
        }

        // 챕터 1 완료 화면 복원
        if (phase === 'done') {
            current = 'done';

            cover(
                '첫 작품 등록을 완료했습니다!',
                '다음 챕터에서는 등록한 작품을 확인하고 관리하는 방법을 알아보겠습니다.',
                '다음 챕터로 넘어가기',
                true
            );
            return;
        }

        // 챕터 2 시작 화면 복원
        if (phase === 'chapter2-intro') {
            showChapterTwoIntro();
            return;
        }

        // 챕터 2의 개별 STEP 복원
        if (MOBO_CHAPTER2_STEPS.includes(phase)) {
            changeDay('월요일');

            // 작품은 위에서 이미 확인했음
            if (phase === 'chapter2-actions') {
                openActionModal(
                    tutorialPlatform,
                    '월요일',
                    tutorialSavedIndex
                );

                tourOpenedActionModal = true;
            }

            showChapterTwoStep(phase);
            return;
        }

        // 챕터 3 완료 화면 복원
        if (phase === 'chapter3-complete') {
            showChapterThreeDone();
            return;
        }

        // 챕터 4 시작 화면 복원
        if (phase === 'chapter4-intro') {
            showChapterFourIntro();
            return;
        }

        if (phase === 'chapter4-complete') {
            showChapterFourDone();
            return;
        }

        if (MOBO_CHAPTER4_STEPS.includes(phase)) {
            showChapterFourStep(phase);
            return;
        }

        // 챕터 3 이어하기
        if (phase === 'chapter3-intro') {
            showChapterThreeIntro();
            return;
        }

        if (MOBO_CHAPTER3_STEPS.includes(phase)) {
            showChapterThreeStep(phase);
            return;
        }

        showPhase('overview');
    }




    function visible(node) {
        return !!node && node.getClientRects().length > 0 &&
            getComputedStyle(node).visibility !== 'hidden';
    }

    const RECORD_STEPS = {
        'chapter5-backup': {
            action: 'exportDataToFile()',
            label: '챕터 5 · STEP 1',
            title: '내 기록 백업하기',
            body: '메뉴 아래 ‘기록 및 도움말’에서 백업을 누르면 작품과 지갑 기록을 파일로 저장할 수 있어요. 파일 이름에는 백업한 날짜가 들어가요.'
        },
        'chapter5-restore': {
            action: 'triggerImport()',
            label: '챕터 5 · STEP 2',
            title: '백업 파일로 복구하기',
            body: '복구를 누른 뒤 저장해 둔 모보 백업 파일을 선택해요. 현재 기록이 백업 시점의 내용으로 바뀌니 파일의 날짜를 먼저 확인해 주세요.'
        }
    };

    function showRecordsStep(phase) {
        if (!active) return;

        chapter2StepAbort?.abort();
        chapter2StepAbort = new AbortController();
        const signal = chapter2StepAbort.signal;

        const nav = document.getElementById('side-nav');
        if (nav.style.display !== 'flex') openNav();
        tourOpenedNav = true;

        current = phase;
        buildStage();

        const step = RECORD_STEPS[phase];
        const backup = phase === 'chapter5-backup';

        card.querySelector('.mobo-tour-step').textContent = step.label;
        card.querySelector('h3').textContent = step.title;
        card.querySelector('.mobo-tour-body').textContent = step.body;
        card.querySelector('.mobo-tour-hint').textContent =
            '지금은 버튼 위치만 살펴보는 연습이에요.';

        focus.classList.add('mobo-tour-blocked');

        // 연습 중 실제 백업·복구 버튼 실행 방지
        nav.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal });

        card.querySelector('.mobo-tour-link').onclick = backup
            ? showChapterFourDone
            : () => showRecordsStep('chapter5-backup');

        const body = card.querySelector('.mobo-tour-body');
        const hint = card.querySelector('.mobo-tour-hint');
        const next = card.querySelector('.mobo-tour-next');
        const label = next.querySelector('span');

        if (backup) {
            body.textContent = '12월 4일, 「달빛 서재」를 10화까지 읽었고 레진 지갑에는 30C가 있어요. 휴대폰을 옮기기 전에 이 기록을 백업해 볼까요?';
            hint.textContent = '연습용 작품과 지갑으로 진행해요.';
            label.textContent = '연습 백업하기';

            next.onclick = () => {
                card.querySelector('h3').textContent = '연습 백업이 준비됐어요';
                body.textContent = 'mobo_backup_20261204.txt';
                hint.textContent = '실제로 백업하면 이런 이름의 파일이 내려받아져요. 20261204는 백업한 날짜예요.';
                label.textContent = '복구 연습으로';
                next.onclick = () => showRecordsStep('chapter5-restore');
                layout();
            };

            next.focus({ preventScroll: true });
        } else {
            const files = {
                'mobo_backup_20261204.txt': { day: '12월 4일', episode: 10, coin: 30 },
                'mobo_backup_20261203.txt': { day: '12월 3일', episode: 9, coin: 33 }
            };

            body.textContent = '다음 날 한 화를 더 읽어서 지금은 11화, 잔액은 27C예요. 연습 파일함에서 돌아가고 싶은 날짜를 골라보세요.';

            const picker = document.createElement('select');
            picker.className = 'modal-select';
            picker.setAttribute('aria-label', '복구할 연습 백업 파일');
            picker.add(new Option('연습 파일 선택', ''));

            for (const name of Object.keys(files)) {
                picker.add(new Option(name, name));
            }

            hint.before(picker);
            hint.textContent = '파일을 고르면 그날의 감상 진도와 잔액을 미리 볼 수 있어요.';
            label.textContent = '이 파일로 연습 복구';
            next.disabled = true;

            picker.onchange = () => {
                const file = files[picker.value];
                next.disabled = !file;

                hint.textContent = file
                    ? `${file.day} 백업 · 「달빛 서재」 ${file.episode}화 · 레진 ${file.coin}C`
                    : '복구할 연습 파일을 선택해 주세요.';

                layout();
            };

            next.onclick = () => {
                const file = files[picker.value];
                if (!file) return;

                picker.remove();
                card.querySelector('h3').textContent = `${file.day} 기록으로 돌아왔어요`;

                body.style.whiteSpace = 'pre-line';
                body.textContent =
                    `「달빛 서재」 진도　11화 → ${file.episode}화\n` +
                    `레진 지갑 잔액　27C → ${file.coin}C`;

                hint.textContent = '실제 복구에서도 작품 진도와 잔액이 선택한 백업 시점으로 돌아가요. 완료 안내가 뜰 때까지 모보를 열어 두세요.';

                const back = card.querySelector('.mobo-tour-link');
                back.querySelector('span').textContent = '다른 파일 고르기';
                back.onclick = () => showRecordsStep('chapter5-restore');

                label.textContent = '튜토리얼 마치기';
                next.onclick = finishRecordsTour;
                next.focus({ preventScroll: true });
                layout();
            };

            picker.focus({ preventScroll: true });
        }

        const target = getTarget();
        target?.scrollIntoView({ block: 'center', behavior: 'instant' });
        nav.addEventListener('animationend', scheduleLayout, { signal });
        layout();
    }

    function finishRecordsTour() {
        chapter2StepAbort?.abort();
        moboCloseTourNav();

        current = 'tour-complete';
        card = null;

        moboFinishTour();
        localStorage.setItem('moboTourCompletedV1', '1');
        localStorage.removeItem(MOBO_TOUR_SKIPPED_KEY);

        const url = new URL(window.location.href);
        url.searchParams.delete('moboTour');
        window.history.replaceState(window.history.state, '', url);

        cover(
            '기본 튜토리얼을 마쳤어요!',
            '이제 좋아하는 작품을 모보에 담아보세요. 즐거운 감상 시간 보내시길 바랍니다!',
            '모보 시작하기',
            'tour-complete'
        );
    }
    function getTarget() {

        if (Object.hasOwn(RECORD_STEPS, current)) {
            const action = RECORD_STEPS[current].action;
            return document.querySelector(
                `#side-nav .mobo-menu-data-actions button[onclick="${action}"]`
            );
        }

        if (current === 'overview') {
            return document.querySelector('.day-nav');
        }

        if (current === 'day') {
            return document.querySelector(
                '.day-nav .day-btn[data-day="월요일"]'
            );
        }

        if (current === 'add') {
            return [...document.querySelectorAll('.webtoon-container .add-work-btn')].find(visible);
        }
        if (current === 'title') return document.getElementById('input-title');
        if (current === 'weekday') {
            return document.getElementById('day-selection-area');
        }

        if (current === 'coin') {
            return document.getElementById('input-coin');
        }

        if (current === 'save') return document.querySelector('#custom-modal .modal-btns .save-btn');


        if (
            current === 'chapter2-cards' ||
            current === 'chapter2-summary' ||
            current === 'chapter2-filter'
        ) {
            let section = tutorialPlatform
                ? document.getElementById(
                    `${tutorialPlatform}-section`
                )
                : null;

            if (!section) {
                section = [...document.querySelectorAll(
                    '.webtoon-container'
                )].find(el =>
                    el.querySelector('.webtoon-card-link')
                );
            }

            if (current === 'chapter2-cards') {
                return section?.querySelector('.scroll-wrapper');
            }


            if (current === 'chapter2-filter') {
                return section?.querySelector('.filter-btn');
            }


            return section?.querySelector('.total-coin-banner');
        }




        if ([
            'chapter2-detail',
            'chapter2-info',
            'chapter2-image',
            'chapter2-progress',
            'chapter2-menu'
        ].includes(current)) {


            if (!tutorialPlatform || tutorialSavedIndex < 0) {
                return null;
            }

            const cards = document.querySelectorAll(
                `#${tutorialPlatform}-list .webtoon-card-link`
            );

            const savedCard = [...cards].find(card =>
                card.dataset.day === '월요일' &&
                Number(card.dataset.idx) === tutorialSavedIndex &&
                card.querySelector('.card-info .title')
                    ?.textContent.trim() === tutorialSavedTitle
            );

            if (!savedCard) return null;

            if (current === 'chapter2-info') {
                return savedCard.querySelector('.card-info');
            }


            if (current === 'chapter2-image') {
                return savedCard.querySelector('.card-thumbnail');
            }

            if (current === 'chapter2-progress') {
                return savedCard.querySelector(
                    '.quick-btn[onclick*="incrementProgress"]'
                );
            }

            if (current === 'chapter2-menu') {
                return savedCard.querySelector('.more-options-btn');
            }

            return savedCard;

        }


        if (current === 'chapter2-actions') {
            return document.querySelector(
                '#action-modal .action-btns-container'
            );
        }

        // 챕터 3 · 재화 관리
        if (current === 'chapter3-wallet') {
            return document.querySelector(
                '.wallet-master-wrapper'
            );
        }

        if (current === 'chapter3-open-wallet') {
            return document.querySelector(
                '.bomtoon-wallet .coin-amount'
            );
        }

        if (current === 'chapter3-balance') {
            return document.getElementById(
                'coin-input-val'
            );
        }

        if (current === 'chapter3-expire') {
            return document.querySelector(
                '#coin-update-modal .expire-warning-box'
            );
        }

        // 챕터 4 · 계산기 열기
        if (current === 'chapter4-menu') {
            return document.querySelector('.menu-btn');
        }

        if (current === 'chapter4-open-calc') {
            return document.querySelector(
                '#side-nav .menu-item[onclick="openCalcModal()"]'
            );
        }

        if (current === 'chapter4-quick-tab') {
            return document.getElementById('calc-mode-quick');
        }

        if (current === 'chapter4-quick-platform') {
            return document.getElementById(
                'quick-deduct-platform'
            );
        }

        if (current === 'chapter4-quick-amount') {
            return document.getElementById(
                'quick-deduct-amount'
            );
        }

        if (current === 'chapter4-quick-actions') {
            return document.querySelector(
                '#calc-quick-section .mobo-quick-actions'
            );
        }

        if (current === 'chapter4-calc-tab') {
            return document.getElementById(
                'calc-mode-calc'
            );
        }

        if (current === 'chapter4-coinback-toggle') {
            return document.querySelector(
                '#calc-modal .coinback-label'
            );
        }

        if (MOBO_CALC_INPUT_STEPS[current]) {
            return document.getElementById(
                MOBO_CALC_INPUT_STEPS[current]
            );
        }

        if (current === 'chapter4-calc-run') {
            return document.getElementById(
                'calc-calculate-btn'
            );
        }

        if (current === 'chapter4-calc-result') {
            return document.querySelector(
                '#calc-result-box .calc-result-summary'
            );
        }

        // 차감할 지갑 선택 및 누적 담기
        if (current === 'chapter4-result-wallet') {
            return document.getElementById(
                'calc-wallet-wrap'
            );
        }

        // 지갑에서 바로 차감하기
        if (current === 'chapter4-result-deduct') {
            return document.getElementById(
                'calc-deduct-btn'
            );
        }

        // 여러 작품 누적 계산 열기
        if (current === 'chapter4-cum-entry') {
            return document.querySelector(
                '#calc-standard-section .mobo-cum-entry-link'
            );
        }

        // 누적 계산 목록
        if (current === 'chapter4-cum-list') {
            return document.getElementById(
                'mobo-cum-items'
            );
        }

        // 누적 계산 하단 버튼
        if (current === 'chapter4-cum-actions') {
            return document.getElementById(
                'mobo-cum-bottom-actions'
            );
        }

        // 연습용 누적 계산 목록
        if (current === 'chapter4-cum-demo') {
            return document.querySelector(
                '#mobo-tour-cum-preview .mobo-cum-group'
            );
        }

        // 연습 작품 제외 및 포함 버튼
        if ([
            'chapter4-cum-demo-toggle',
            'chapter4-cum-demo-include'
        ].includes(current)) {

            return document.getElementById(
                'mobo-tour-cum-toggle'
            );
        }

        // 제외 및 포함 후 변경된 합계
        if ([
            'chapter4-cum-demo-result',
            'chapter4-cum-demo-restored'
        ].includes(current)) {

            return document.querySelector(
                '#mobo-tour-cum-preview .mobo-cum-summary-row'
            );
        }

        return null;
    }
    function hasTitle() {
        return !!document.getElementById('input-title')?.value.trim();
    }
    function hasDay() {
        return [...document.querySelectorAll('input[name="day-chk"]:checked')]
            .some(input => WEEKDAYS.includes(input.value));
    }

    function hasCoin() {
        const raw = document.getElementById('input-coin')?.value.trim() ?? '';

        return /^\d+$/.test(raw) &&
            Number.isSafeInteger(Number(raw)) &&
            Number(raw) <= 100000;
    }

    function workCount() {
        try {
            const raw = localStorage.getItem('WEBTOON_APP_STABLE_V1');
            const saved = raw ? JSON.parse(raw) : {};
            return Object.values(saved.state || {}).reduce((sum, platform) =>
                sum + Object.values(platform || {}).reduce((count, works) =>
                    count + (Array.isArray(works) ? works.length : 0), 0), 0);
        } catch (_) { return -1; }
    }
    function overlayClosed() {
        return document.getElementById('custom-modal')?.style.display === 'none';
    }
    function remove() {
        if (!active) return;

        if (!moboTourFinished) {
            moboSaveTourProgress();
            localStorage.setItem(MOBO_TOUR_LATER_KEY, '1');
        }
        active = false;

        // 튜토리얼에서 열었던 메뉴와 계산기 정리
        moboCloseTourCalcModal();
        moboCloseTourNav();
        // 튜토리얼에서 연 지갑 설정창 정리
        moboCloseTourCoinModal();
        document.removeEventListener(
            'input', moboSaveTourProgress, true
        );

        document.removeEventListener(
            'change', moboSaveTourProgress, true
        );

        window.removeEventListener(
            'pagehide', moboSaveTourProgress
        );
        chapter2StepAbort?.abort();

        if (tourOpenedActionModal) {
            if (typeof closeActionModal === 'function') {
                closeActionModal();
            }

            tourOpenedActionModal = false;
        }

        unlockTutorialDays();
        document.body.classList.remove('mobo-tour-overview');
        window.clearTimeout(timer);
        window.cancelAnimationFrame(frame);
        window.clearTimeout(tourLayoutSettleTimer);
        window.removeEventListener('scroll', scheduleLayout, true);
        window.removeEventListener('resize', scheduleLayout);
        window.visualViewport?.removeEventListener('resize', scheduleLayout);
        window.visualViewport?.removeEventListener('scroll', scheduleLayout);
        document.removeEventListener('click', blockOverviewDayClick, true);

        document.removeEventListener('click', blockTutorialWeekday, true);
        document.removeEventListener('keydown', blockTutorialWeekday, true);

        document.removeEventListener('click', captureClick, false);
        document.removeEventListener('input', fieldUpdate, true);
        document.removeEventListener('change', fieldUpdate, true);
        document.removeEventListener('keydown', handleKeyboard, true);
        document.removeEventListener('focusin', scheduleLayout, true);
        document.removeEventListener('focusout', scheduleLayout, true);
        if (tourOpenedModal && !overlayClosed() && typeof closeAddModal === 'function') {
            closeAddModal();  // Discard only an unsaved tutorial form.
        }
        moboClearIphoneInputGuide();
        root?.remove();
        root = null;
        card = null;
        focus = null;
        masks = [];

        current = null;

        const url = new URL(location.href);
        url.searchParams.delete('moboTour');
        history.replaceState(history.state, '', url);
        updateTourStartButton();

        const pending = Array.from(deferredPopups);
        deferredPopups.clear();
        pending.forEach(callback => queueMicrotask(callback));
    }



    function showChapterTwoStep(phase) {
        if (!active) return;

        const foundIndex = moboFindTutorialWorkIndex();

        if (foundIndex < 0) {
            moboRecoverMissingTutorialWork();
            return;
        }

        tutorialSavedIndex = foundIndex;

        const steps = {
            'chapter2-cards': {
                number: 1,
                title: '등록한 작품 살펴보기',
                body: '등록한 작품은 해당 플랫폼의 목록에 카드 형태로 표시됩니다. 작품별 제목과 감상 정보를 한눈에 확인할 수 있습니다.',
                next: 'chapter2-summary'
            },

            'chapter2-summary': {
                number: 2,
                title: '필요 재화와 정산 정보',
                body: '오늘의 필요 재화는 해당 요일의 작품을 감상하는 데 필요한 금액입니다. 정산 후 남는 재화도 함께 확인할 수 있습니다.',
                next: 'chapter2-filter'
            },


            'chapter2-filter': {
                number: 3,
                title: '작품 카드 설정',
                body: '이 아이콘에서는 작품의 표시 순서를 변경하거나 카드를 숨기는 등 목록의 표시 방식을 설정할 수 있습니다.',
                next: 'chapter2-detail'
            },


            'chapter2-detail': {
                number: 4,
                title: '작품 카드 살펴보기',
                body: '챕터 1에서 등록한 작품입니다. 이제 카드에 표시되는 정보를 하나씩 살펴보겠습니다.',
                next: 'chapter2-info'
            },

            'chapter2-info': {
                number: 5,
                title: '작품 기본 정보',
                body: '카드 아래쪽에서는 작품 제목과 연재 주기, 1화당 필요한 재화를 확인할 수 있습니다.',
                next: 'chapter2-image'
            },


            'chapter2-image': {
                number: 6,
                title: '작품 이미지와 링크',
                body: '카드 위쪽에는 작품 이미지와 현재 감상 진도가 표시됩니다. 작품 링크를 등록했다면 이미지 영역을 눌러 해당 작품 페이지로 이동할 수 있습니다.',
                hint: '이미지와 작품 링크는 나중에 작품 수정 기능에서 추가할 수도 있습니다.',
                next: 'chapter2-progress'
            },

            'chapter2-progress': {
                number: 7,
                title: '감상 진도 변경하기',
                body: '작품을 한 회차 더 감상했다면 ‘+1화’ 버튼으로 진도를 업데이트할 수 있습니다. 강조된 버튼을 한 번 눌러보세요.',
                hint: '진도 변경은 실제 작품 기록에 저장됩니다.',
                next: null
            },


            'chapter2-menu': {
                number: 8,
                title: '작품 관리 메뉴 열기',
                body: '작품 카드 오른쪽 위의 ‘⋮’ 버튼을 누르면 작품 관리 메뉴가 열립니다. 직접 눌러보세요.',
                hint: '강조된 버튼만 누를 수 있습니다.',
                next: null
            },

            'chapter2-actions': {
                number: 9,
                title: '작품 관리 기능 살펴보기',
                body: '이곳에서는 작품 상세 수정, 템플릿으로 복제, 다른 플랫폼으로 이동, 영구 삭제 기능을 사용할 수 있습니다.',
                hint: '지금은 메뉴의 구성만 살펴보겠습니다.',
                next: null
            }




        };

        const step = steps[phase];
        if (!step) return;

        // 이전 단계에서 등록한 클릭 이벤트 정리
        chapter2StepAbort?.abort();
        chapter2StepAbort = new AbortController();

        current = phase;
        buildStage();

        // 이번 챕터의 소개 단계는 모두 클릭 차단


        focus.classList.toggle(
            'mobo-tour-blocked',
            !['chapter2-progress', 'chapter2-menu'].includes(phase) ||
            (
                phase === 'chapter2-progress' &&
                chapter2ProgressExperienced
            )
        );



        card.querySelector('.mobo-tour-step').textContent =
            `CHAPTER 2 · STEP ${step.number}`;

        card.querySelector('h3').textContent = step.title;

        card.querySelector('.mobo-tour-body').textContent =
            step.body;

        // 설명 단계에서는 불필요한 힌트 숨기기

        const hint = card.querySelector('.mobo-tour-hint');

        hint.textContent = step.hint || '';
        hint.style.display = step.hint ? '' : 'none';


        const nextButton = card.querySelector('.mobo-tour-next');




        if (
            phase === 'chapter2-progress' &&
            chapter2ProgressExperienced
        ) {
            // 이미 +1화 체험을 완료했다면 다시 누르지 않음
            nextButton.style.display = '';
            nextButton.onclick = () =>
                showChapterTwoStep('chapter2-menu');

            hint.textContent =
                '이미 +1화 체험을 완료했어요. 다음으로 넘어가 주세요.';
            hint.style.display = '';

        } else if (
            phase === 'chapter2-progress' ||
            phase === 'chapter2-menu'
        ) {
            nextButton.style.display = 'none';

        } else if (step.next) {
            nextButton.style.display = '';
            nextButton.onclick = () =>
                showChapterTwoStep(step.next);

        } else {
            nextButton.style.display = '';

            nextButton.querySelector('span').textContent =
                '다음 챕터';

            nextButton.onclick = showChapterThreeIntro;
        }



        const target = getTarget();

        if (!visible(target)) {
            hint.style.display = '';
            hint.textContent =
                '안내할 영역을 찾지 못했습니다. 작품 목록을 확인해 주세요.';

            nextButton.textContent = '닫기';
            nextButton.onclick = remove;
            return;
        }




        if (
            phase === 'chapter2-progress' &&
            !chapter2ProgressExperienced
        ) {
            const progressBadge = target
                .closest('.webtoon-card-link')
                ?.querySelector('.progress-badge');

            const previousProgress =
                progressBadge?.textContent.trim();

            let transitionPending = false;

            target.addEventListener('click', () => {
                if (
                    !active ||
                    current !== 'chapter2-progress' ||
                    transitionPending
                ) {
                    return;
                }

                const updatedProgress =
                    progressBadge?.textContent.trim();

                if (
                    progressBadge &&
                    updatedProgress !== previousProgress
                ) {
                    chapter2ProgressExperienced = true;
                    moboSaveTourProgress();
                    transitionPending = true;

                    focus.classList.add('mobo-tour-blocked');

                    timer = window.setTimeout(() => {
                        if (
                            active &&
                            current === 'chapter2-progress'
                        ) {
                            showChapterTwoStep('chapter2-menu');
                        }
                    }, 1000);
                }
            }, { signal: chapter2StepAbort.signal });
        }




        if (phase === 'chapter2-menu') {
            target.addEventListener('click', () => {
                if (!active || current !== 'chapter2-menu') {
                    return;
                }

                const actionModal =
                    document.getElementById('action-modal');

                // 실제 작품 관리 메뉴가 열렸는지 확인
                if (actionModal?.style.display === 'flex') {
                    tourOpenedActionModal = true;
                    showChapterTwoStep('chapter2-actions');
                }
            }, {
                once: true,
                signal: chapter2StepAbort.signal
            });
        }


        target.scrollIntoView({
            block: 'center',
            inline: 'nearest',
            behavior: 'instant'
        });

        layout();
    }



    /* =========================================
       CHAPTER 3 · 내 재화 관리
    ========================================= */

    /* 튜토리얼에서 열었던 지갑창만 닫기 */
    function moboCloseTourCoinModal() {
        if (
            tourOpenedCoinModal &&
            typeof closeCoinModal === 'function'
        ) {
            closeCoinModal();
        }

        tourOpenedCoinModal = false;
    }

    /* 챕터 3 시작 화면 */
    function showChapterThreeIntro() {
        if (!active) return;

        chapter2StepAbort?.abort();

        // 챕터 2의 작품 관리 메뉴 정리
        if (tourOpenedActionModal) {
            if (typeof closeActionModal === 'function') {
                closeActionModal();
            }

            tourOpenedActionModal = false;
        }

        moboCloseTourCoinModal();

        current = 'chapter3-intro';
        moboSaveTourProgress();

        cover(
            '챕터 3 · 내 재화 관리하기',
            '플랫폼별 보유 재화를 확인하고, 잔액과 소멸 예정 재화를 관리하는 방법을 알아보겠습니다.',
            '시작하기',
            'chapter3intro'
        );
    }

    /* 챕터 3 개별 스텝 */
    function showChapterThreeStep(phase) {
        if (!active) return;

        const steps = {
            'chapter3-wallet': {
                number: 1,
                title: '내 지갑 살펴보기',
                body: '이곳에서는 플랫폼별로 보유한 코인·캐시·머니를 확인할 수 있습니다. 지갑은 좌우로 넘기면서 살펴볼 수 있어요.',
                next: 'chapter3-open-wallet'
            },

            'chapter3-open-wallet': {
                number: 2,
                title: '지갑 설정 열기',
                body: '지갑에 표시된 재화 숫자를 누르면 잔액과 소멸 예정 재화를 설정할 수 있습니다. 봄툰 코인 숫자를 눌러보세요.',
                hint: '재화는 실제로 변경하지 않습니다.',
                next: null
            },

            'chapter3-balance': {
                number: 3,
                title: '현재 잔액 설정',
                body: '이 입력칸에서는 플랫폼에서 실제로 보유한 재화의 수량을 설정할 수 있습니다. 지금은 입력하지 않고 위치만 확인해 보겠습니다.',
                next: 'chapter3-expire'
            },

            'chapter3-expire': {
                number: 4,
                title: '소멸 예정 재화 설정',
                body: '소멸 예정 재화가 있다면 수량과 소멸 날짜를 입력할 수 있습니다. 소멸 시간도 별도로 지정할 수 있으며, 저장하면 해당 플랫폼 지갑에 안내가 표시됩니다.',
                hint: '지금은 저장하지 않고 설명만 살펴봅니다.',
                next: null
            }
        };

        const step = steps[phase];
        if (!step) return;

        // 이전 스텝의 클릭 이벤트 제거
        chapter2StepAbort?.abort();
        chapter2StepAbort = new AbortController();

        // 지갑 설명 단계로 돌아갈 때 설정창 닫기
        if (
            phase === 'chapter3-wallet' ||
            phase === 'chapter3-open-wallet'
        ) {
            moboCloseTourCoinModal();
        }

        // 입력칸 설명 단계에 직접 복귀하는 경우
        if (
            phase === 'chapter3-balance' ||
            phase === 'chapter3-expire'
        ) {
            const modal =
                document.getElementById('coin-update-modal');

            if (modal?.style.display !== 'flex') {
                updateCoin('bomtoon');
                tourOpenedCoinModal = true;
            }
        }

        // 봄툰 지갑이 보이도록 첫 페이지 선택
        if (phase === 'chapter3-open-wallet') {
            const slider =
                document.getElementById('wallet-slider');

            if (slider) {
                slider.scrollLeft = 0;
            }
        }

        current = phase;
        buildStage();

        // STEP 2에서만 강조된 영역 클릭 허용
        focus.classList.toggle(
            'mobo-tour-blocked',
            phase !== 'chapter3-open-wallet'
        );

        card.querySelector('.mobo-tour-step').textContent =
            `CHAPTER 3 · STEP ${step.number}`;

        card.querySelector('h3').textContent =
            step.title;

        card.querySelector('.mobo-tour-body').textContent =
            step.body;

        const hint =
            card.querySelector('.mobo-tour-hint');

        hint.textContent = step.hint || '';
        hint.style.display = step.hint ? '' : 'none';

        const nextButton =
            card.querySelector('.mobo-tour-next');

        if (phase === 'chapter3-open-wallet') {
            // 실제 숫자를 클릭해야 다음 스텝으로 이동
            nextButton.style.display = 'none';

        } else if (step.next) {
            nextButton.style.display = '';

            nextButton.onclick = () => {
                showChapterThreeStep(step.next);
            };

        } else {
            nextButton.style.display = '';

            nextButton.querySelector('span').textContent =
                '챕터 완료';

            nextButton.onclick = showChapterThreeDone;
        }

        const target = getTarget();

        if (!visible(target)) {
            hint.textContent =
                '안내할 영역을 찾지 못했습니다.';
            hint.style.display = '';

            nextButton.style.display = '';
            nextButton.querySelector('span').textContent =
                '나중에 하기';

            nextButton.onclick = remove;
            return;
        }

        // STEP 2 · 실제 설정창을 열었는지 확인
        if (phase === 'chapter3-open-wallet') {
            target.addEventListener('click', () => {
                window.requestAnimationFrame(() => {
                    if (
                        !active ||
                        current !== 'chapter3-open-wallet'
                    ) {
                        return;
                    }

                    const modal =
                        document.getElementById(
                            'coin-update-modal'
                        );

                    if (modal?.style.display === 'flex') {
                        tourOpenedCoinModal = true;

                        showChapterThreeStep(
                            'chapter3-balance'
                        );
                    }
                });
            }, {
                signal: chapter2StepAbort.signal
            });
        }

        target.scrollIntoView({
            block: 'center',
            inline: 'nearest',
            behavior: 'instant'
        });

        layout();
    }

    /* 현재 마지막 챕터 완료 */
    /* 챕터 3 완료 화면 */
    function showChapterThreeDone() {
        if (!active) return;

        chapter2StepAbort?.abort();

        moboCloseTourCoinModal();

        current = 'chapter3-complete';
        moboSaveTourProgress();

        cover(
            '챕터 3을 완료했어요!',
            '지갑 잔액과 소멸 예정 재화를 관리하는 방법을 알아봤습니다. 다음 챕터에서는 빠른 차감과 정주행 계산기를 직접 사용해 보겠습니다.',
            '다음 챕터로 넘어가기',
            'chapter3done'
        );
    }

    /* =========================================
   CHAPTER 4 · 빠른 차감과 정주행 계산기
========================================= */

    function showChapterFourIntro() {
        if (!active) return;

        chapter2StepAbort?.abort();

        moboCloseTourCoinModal();

        current = 'chapter4-intro';
        moboSaveTourProgress();

        cover(
            '챕터 4 · 빠른 차감과 정주행 계산기',
            '작품 감상에 사용한 재화를 간편하게 기록하고, 정주행에 필요한 재화를 미리 계산하는 방법을 알아보겠습니다.',
            '시작하기',
            'chapter4intro'
        );
    }

    /* 챕터 4 완료 화면 */
    function showChapterFourDone() {

        if (!active) return;

        chapter2StepAbort?.abort();

        // 연습용 목록 제거 및 실제 목록 복원
        moboCloseTourCalcModal();
        moboCloseTourNav();

        current = 'chapter4-complete';

        moboSaveTourProgress();

        cover(
            '챕터 4를 완료했어요!',
            '빠른 차감과 정주행 계산기부터 코인백, 여러 작품 누적 계산까지 모두 알아봤습니다. 이제 작품 감상에 필요한 재화를 더욱 편리하게 관리할 수 있어요.',
            '백업·복구 알아보기',
            'chapter4done'
        );
    }

    /* =========================================
   튜토리얼 전용 누적 계산 예시
========================================= */

    let tourCumListDisplay = null;


    // 연습용 목록 제거 및 실제 목록 복원
    function moboRemoveTourCumDemo() {

        document.getElementById(
            'mobo-tour-cum-preview'
        )?.remove();

        const realList =
            document.getElementById('mobo-cum-items');

        if (realList && tourCumListDisplay !== null) {

            realList.style.display =
                tourCumListDisplay;
        }

        tourCumListDisplay = null;
    }


    // 연습용 누적 계산 목록 생성
    function moboShowTourCumDemo(excluded = false) {

        moboRemoveTourCumDemo();

        const realList =
            document.getElementById('mobo-cum-items');

        if (!realList) return;

        // 기존 목록은 삭제하지 않고 잠시 숨김
        tourCumListDisplay = realList.style.display;
        realList.style.display = 'none';

        const preview = document.createElement('div');

        preview.id = 'mobo-tour-cum-preview';

        Object.assign(preview.style, {
            flex: '1 1 auto',
            minHeight: '0',
            minWidth: '0',
            overflowY: 'auto',
            overflowX: 'hidden'
        });

        const total = excluded ? 255 : 285;
        const count = excluded ? 1 : 2;

        preview.innerHTML = `
        <p class="mobo-cum-description"
           style="font-size:12px; opacity:0.75;">
            튜토리얼 전용 연습 목록
        </p>

        <section class="mobo-cum-group">

            <div class="mobo-cum-group-head">

                <h4 class="mobo-cum-group-title">
                    레진코믹스 · ${count}/2개 포함
                </h4>

            </div>

            <div class="mobo-cum-summary-row">

                <div class="mobo-cum-summary-cell">

                    <span class="mobo-cum-summary-label">
                        총 구매 비용
                    </span>

                    <strong class="mobo-cum-summary-value">
                        ${total} C
                    </strong>

                </div>

                <div class="mobo-cum-summary-cell">

                    <span class="mobo-cum-summary-label">
                        예상 코인백
                    </span>

                    <strong class="mobo-cum-summary-value is-cashback">
                        +127 C
                    </strong>

                </div>

            </div>


            <div class="mobo-cum-card">

                <div class="mobo-cum-card-info">

                    <div class="mobo-cum-card-title">
                        연습 작품 A
                    </div>

                    <div class="mobo-cum-card-desc">
                        255 C · 코인백 +127 C
                    </div>

                </div>

                <div class="mobo-cum-actions">
                    <button type="button"
                            class="mobo-cum-mini">
                        제외
                    </button>
                </div>

            </div>


            <div class="mobo-cum-card ${excluded ? 'is-excluded' : ''}">

                <div class="mobo-cum-card-info">

                    <div class="mobo-cum-card-title">
                        연습 작품 B
                    </div>

                    <div class="mobo-cum-card-desc">
                        30 C · 코인백 +0 C
                        ${excluded ? ' · 합계에서 제외' : ''}
                    </div>

                </div>

                <div class="mobo-cum-actions">

                    <button type="button"
                            id="mobo-tour-cum-toggle"
                            class="mobo-cum-mini">

                        ${excluded ? '포함' : '제외'}

                    </button>

                </div>

            </div>

        </section>
    `;

        realList.before(preview);
    }

    /* 튜토리얼에서 열린 메뉴와 계산기 정리 */
    function moboCloseTourCalcModal() {

        // 실제 누적 목록 복원
        moboRemoveTourCumDemo();

        if (
            tourOpenedCalcModal &&
            typeof closeCalcModal === 'function'
        ) {
            moboCalcClearResult();
            closeCalcModal();
        }

        tourOpenedCalcModal = false;
    }

    function moboCloseTourNav() {
        if (
            tourOpenedNav &&
            typeof closeNav === 'function'
        ) {
            closeNav();
        }

        tourOpenedNav = false;
    }


    /* 챕터 4 개별 STEP */
    function showChapterFourStep(phase) {
        if (!active) return;

        const steps = {
            'chapter4-menu': {
                number: 1,
                title: '편의 기능 살펴보기',
                body: '모보에는 작품 관리 외에도 다양한 편의 기능이 있습니다. 오른쪽 상단의 메뉴 버튼을 눌러보세요.',
                hint: '강조된 메뉴 버튼을 눌러주세요.'
            },

            'chapter4-open-calc': {
                number: 2,
                title: '계산기 열기',
                body: '정주행 계산기와 빠른 차감 기능은 이곳에서 사용할 수 있습니다.',
                hint: '정주행 계산기 · 빠른 차감 메뉴를 눌러주세요.'
            },

            'chapter4-quick-tab': {
                number: 3,
                title: '빠른 차감 기능',
                body: '작품 감상에 사용한 재화를 간편하게 기록할 수 있습니다. 빠른 차감 · 누적 탭을 눌러보세요.',
                hint: '강조된 탭을 눌러주세요.'
            },

            'chapter4-quick-platform': {
                number: 4,
                title: '플랫폼 선택하기',
                body: '이곳에서 재화를 사용한 플랫폼을 선택할 수 있습니다. 플랫폼에 따라 코인, 캐시, 머니 단위가 자동으로 변경됩니다.',
                hint: '튜토리얼에서는 레진코믹스를 기준으로 진행합니다.'
            },

            'chapter4-quick-amount': {
                number: 5,
                title: '사용한 재화 입력하기',
                body: '작품 감상에 사용한 재화를 입력하는 곳입니다. 작품명은 필요한 경우에만 입력하면 됩니다.',
                hint: '연습용으로 3코인을 입력해 보세요.'
            },

            'chapter4-quick-actions': {
                number: 6,
                title: '차감하기와 누적 담기',
                body: '차감하고 기록하기는 실제 지갑에서 재화를 차감하고 지출을 기록합니다. 누적 담기는 여러 작품의 필요 재화를 모아 한 번에 계산할 때 사용합니다.',
                hint: '튜토리얼에서는 실제 재화를 차감하거나 누적 목록에 추가하지 않습니다.'
            },

            'chapter4-calc-tab': {
                number: 7,
                title: '정주행 계산기',
                body: '아직 감상하지 않은 회차를 모두 감상하려면 얼마나 많은 재화가 필요할까요? 정주행 계산기에서 미리 알아볼 수 있습니다.',
                hint: '정주행 계산기 탭을 눌러주세요.'
            },

            'chapter4-calc-example': {
                number: 8,
                title: '작품 총 화수 입력하기',
                body: '정주행하려는 작품의 전체 회차를 입력하는 곳입니다.',
                hint: '연습용으로 100을 입력해 보세요.'
            },

            'chapter4-calc-current': {
                number: 9,
                title: '내가 본 화수 입력하기',
                body: '이미 감상한 회차를 입력하면 아직 감상하지 않은 회차만 계산할 수 있습니다.',
                hint: '연습용으로 15를 입력해 보세요.'
            },

            'chapter4-calc-price': {
                number: 10,
                title: '1화당 필요 재화 입력하기',
                body: '작품 한 회차를 감상하는 데 필요한 재화를 입력해 주세요.',
                hint: '연습용으로 3코인을 입력해 보세요.'
            },

            'chapter4-coinback-toggle': {
                number: 11,
                title: '코인백 / 페이백 적용하기',
                body: '플랫폼에서 코인백이나 페이백 이벤트를 진행한다면 돌려받을 재화까지 함께 계산할 수 있습니다.',
                hint: '강조된 체크박스를 눌러보세요.'
            },

            'chapter4-coinback-percent': {
                number: 12,
                title: '환급 비율 입력하기',
                body: '이벤트에서 돌려받을 재화의 비율을 입력해 주세요. 환급받은 재화로 몇 회차를 더 감상할 수 있는지도 확인할 수 있습니다.',
                hint: '연습용으로 50을 입력해 보세요.'
            },

            'chapter4-calc-run': {
                number: 13,
                title: '필요한 재화 계산하기',
                body: '입력한 정보를 바탕으로 남은 회차를 감상하는 데 필요한 재화와 돌려받을 재화를 계산합니다.',
                hint: '얼마나 필요할까? 버튼을 눌러주세요.'
            },

            'chapter4-calc-result': {
                number: 14,
                title: '정주행 계산 결과',
                body: '남은 화수와 필요한 재화, 코인백으로 돌려받는 금액을 확인할 수 있습니다. 환급받은 재화로 추가 감상할 수 있는 화수도 표시됩니다.',
                hint: '계산만으로는 실제 지갑의 잔액이 변경되지 않습니다.'
            },

            'chapter4-result-wallet': {
                number: 15,
                title: '차감할 지갑과 누적 담기',
                body: '계산한 재화를 어느 플랫폼의 지갑에서 사용할지 선택할 수 있습니다. 누적 담기를 이용하면 계산 결과를 여러 작품의 목록에 추가할 수 있습니다.',
                hint: '지금은 기능의 위치만 확인해 보겠습니다.'
            },

            'chapter4-result-deduct': {
                number: 16,
                title: '지갑에서 바로 차감하기',
                body: '계산한 금액을 선택한 플랫폼의 지갑에서 바로 차감하고 지출을 기록할 수 있습니다.',
                hint: '튜토리얼에서는 실제 재화를 차감하지 않습니다.'
            },

            'chapter4-cum-entry': {
                number: 17,
                title: '여러 작품 누적 계산',
                body: '보고 싶은 작품이 여러 개라면 각각 계산한 결과를 모아 플랫폼별로 필요한 재화를 한눈에 확인할 수 있습니다.',
                hint: '여러 작품 누적 계산 버튼을 눌러주세요.'
            },

            'chapter4-cum-list': {
                number: 18,
                title: '누적 계산 목록',
                body: '누적 담기로 추가한 작품은 이곳에 플랫폼별로 정리됩니다. 작품별 필요 재화와 코인백, 플랫폼별 합계를 확인할 수 있습니다.',
                hint: '아직 담은 작품이 없다면 빈 목록이 표시됩니다.'
            },

            'chapter4-cum-actions': {
                number: 19,
                title: '누적 계산 목록 관리',
                body: '목록 비우기로 담아둔 계산 결과를 삭제하거나, 지갑 차감으로 포함된 작품의 필요 재화를 한 번에 차감할 수 있습니다.',
                hint: '튜토리얼에서는 기존 목록과 지갑을 변경하지 않습니다.'
            },

            'chapter4-cum-demo': {
                number: 20,
                title: '누적 계산 직접 체험하기',
                body: '두 작품을 누적 계산에 담았을 때의 예시입니다. 플랫폼별 총 구매 비용과 예상 코인백을 한눈에 확인할 수 있습니다.',
                hint: '기존 목록과 분리된 연습용 작품입니다.'
            },

            'chapter4-cum-demo-toggle': {
                number: 21,
                title: '계산할 작품 선택하기',
                body: '나중에 감상할 작품은 제외 버튼으로 잠시 합계에서 뺄 수 있습니다. 작품 자체가 삭제되는 것은 아닙니다.',
                hint: '연습 작품 B의 제외 버튼을 눌러보세요.'
            },

            'chapter4-cum-demo-result': {
                number: 22,
                title: '변경된 합계 확인하기',
                body: '제외한 작품의 금액이 총 구매 비용에서 빠졌습니다. 작품을 삭제하지 않고도 필요한 재화를 조정할 수 있습니다.',
                hint: ''
            },

            'chapter4-cum-demo-include': {
                number: 23,
                title: '작품 다시 포함하기',
                body: '제외했던 작품을 다시 감상할 예정이라면 포함 버튼을 눌러 계산 목록의 합계에 추가할 수 있습니다.',
                hint: '연습 작품 B의 포함 버튼을 눌러보세요.'
            },

            'chapter4-cum-demo-restored': {
                number: 24,
                title: '누적 계산 체험 완료',
                body: '다시 포함한 작품의 금액이 합계에 추가되었습니다. 이처럼 감상할 작품만 선택하여 플랫폼별 필요 재화를 관리할 수 있습니다.',
                hint: '연습용 목록이므로 실제 지갑과 누적 계산 기록은 변경되지 않았습니다.'
            }
        };

        const step = steps[phase];
        if (!step) return;

        chapter2StepAbort?.abort();
        chapter2StepAbort = new AbortController();

        // 연습용 목록을 벗어나면 실제 목록 복원
        if (!MOBO_CUM_DEMO_STEPS.includes(phase)) {
            moboRemoveTourCumDemo();
        }


        // STEP 1 · 메뉴가 닫힌 상태
        if (phase === 'chapter4-menu') {
            moboCloseTourCalcModal();
            moboCloseTourNav();
        }


        // STEP 2 · 메뉴가 열린 상태
        if (phase === 'chapter4-open-calc') {
            moboCloseTourCalcModal();

            const nav =
                document.getElementById('side-nav');

            if (nav?.style.display !== 'flex') {
                openNav();
            }

            tourOpenedNav = true;
        }


        // STEP 3 · 계산기가 열린 상태
        // 계산기 사용 단계
        if ([
            'chapter4-quick-tab',
            'chapter4-quick-platform',
            'chapter4-quick-amount',
            'chapter4-quick-actions',
            'chapter4-calc-tab',
            ...MOBO_CALC_PRACTICE_STEPS
        ].includes(phase)) {

            moboCloseTourNav();

            const modal =
                document.getElementById('calc-modal');

            if (modal?.style.display !== 'flex') {
                openCalcModal();

                // 정주행 계산기 연습 기록 복원
                const calcDraft =
                    moboReadTourProgress()?.calcDraft;

                if (calcDraft) {
                    Object.entries(calcDraft).forEach(
                        ([id, value]) => {
                            const input =
                                document.getElementById(id);

                            if (input) {
                                input.value = value;
                            }
                        }
                    );
                }

                // 중단하기 전 연습용 입력값 복원
                const draft =
                    moboReadTourProgress()?.quickDraft;

                if (draft) {
                    const platform =
                        document.getElementById(
                            'quick-deduct-platform'
                        );

                    const amount =
                        document.getElementById(
                            'quick-deduct-amount'
                        );

                    if (platform && draft.platform) {
                        platform.value = draft.platform;
                    }

                    if (amount) {
                        amount.value = draft.amount || '';
                    }

                    updateQuickDeductLabel();
                    updateQuickDeductionPreview();
                }
            }

            tourOpenedCalcModal = true;

            // 튜토리얼에서는 레진코믹스로 고정
            const quickPlatform =
                document.getElementById('quick-deduct-platform');

            if (quickPlatform) {
                quickPlatform.value = 'lezhin';

                updateQuickDeductLabel();
                updateQuickDeductionPreview();
            }

            // STEP에 맞는 계산기 화면 표시
            if (MOBO_CUM_LIST_STEPS.includes(phase)) {

                const cumulative =
                    document.getElementById('mobo-cum-view');

                if (cumulative?.style.display !== 'block') {
                    moboCumOpen('calc');
                }
                // 튜토리얼 전용 연습 목록 표시
                if (MOBO_CUM_DEMO_STEPS.includes(phase)) {

                    moboShowTourCumDemo(
                        [
                            'chapter4-cum-demo-result',
                            'chapter4-cum-demo-include'
                        ].includes(phase)
                    );
                }

            } else if (
                phase === 'chapter4-quick-tab' ||
                MOBO_CALC_PRACTICE_STEPS.includes(phase)
            ) {

                setCalcMode('calc');

            } else {

                setCalcMode('quick');
            }


            // 정주행 계산기 연습 환경 고정
            if (
                MOBO_CALC_PRACTICE_STEPS.includes(phase) &&
                !MOBO_CUM_LIST_STEPS.includes(phase)
            ) {

                const platform =
                    document.getElementById('calc-platform');

                platform.value = 'coin';

                // 입력값 초기화 없이 재화 단위만 표시
                const priceLabel =
                    document.getElementById('calc-price-label');

                if (priceLabel) {
                    priceLabel.textContent =
                        '1화당 코인 (레진/봄툰)';
                }

                const coinback =
                    document.getElementById(
                        'calc-coinback-toggle'
                    );

                // 코인백 체험 단계에 맞춰 체크 상태 유지
                coinback.checked = [
                    'chapter4-coinback-percent',
                    'chapter4-calc-run',
                    ...MOBO_CALC_RESULT_STEPS
                ].includes(phase);

                toggleCoinbackInput();


                // 계산 결과 설명 단계에서는 결과 유지
                if (!MOBO_CALC_RESULT_STEPS.includes(phase)) {
                    moboCalcClearResult();
                }


                // 계산 결과 화면에서 이어하기
                if (MOBO_CALC_RESULT_STEPS.includes(phase)) {

                    const result =
                        document.getElementById(
                            'calc-result-box'
                        );

                    if (result?.style.display !== 'block') {
                        calculateCoins();
                    }

                    // 정상 결과가 없다면 입력 단계로 복귀
                    if (result?.style.display !== 'block') {
                        showChapterFourStep(
                            'chapter4-calc-example'
                        );
                        return;
                    }
                }
            }

            // 실제 차감 및 누적 담기 등
            // 안내 중 허용하지 않은 계산기 버튼 차단
            modal?.addEventListener('click', event => {
                const allowed = getTarget();

                const isBlockedStep =
                    MOBO_CALC_READONLY_STEPS.includes(current);

                if (
                    isBlockedStep ||
                    !allowed?.contains(event.target)
                ) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            }, {
                capture: true,
                signal: chapter2StepAbort.signal
            });

            modal?.addEventListener('keydown', event => {

                if (
                    event.key === 'Tab' ||
                    event.key === 'Escape'
                ) return;

                const allowed = getTarget();

                const blocked =
                    MOBO_CALC_READONLY_STEPS.includes(current);

                if (
                    blocked ||
                    !allowed?.contains(event.target)
                ) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }

            }, {
                capture: true,
                signal: chapter2StepAbort.signal
            });


            // 키보드 자동 열림 방지
            const totalInput =
                document.getElementById('calc-total');

            totalInput?.blur();

            const signal = chapter2StepAbort.signal;

            window.setTimeout(() => {
                if (
                    !signal.aborted &&
                    active &&
                    current === phase
                ) {
                    totalInput?.blur();
                    layout();
                }
            }, 150);
        }


        current = phase;
        buildStage();


        // 실제 버튼을 눌러야 하는 STEP만 클릭 허용
        focus.classList.toggle(
            'mobo-tour-blocked',
            MOBO_CALC_READONLY_STEPS.includes(phase)
        );

        card.querySelector('.mobo-tour-step').textContent =
            `CHAPTER 4 · STEP ${step.number}`;

        card.querySelector('h3').textContent =
            step.title;

        card.querySelector('.mobo-tour-body').textContent =
            step.body;

        const hint =
            card.querySelector('.mobo-tour-hint');

        hint.textContent = step.hint || '';
        hint.style.display = step.hint ? '' : 'none';


        const nextButton =
            card.querySelector('.mobo-tour-next');

        // 직접 버튼을 누르는 방식
        nextButton.style.display = 'none';


        const target = getTarget();

        if (!visible(target)) {
            hint.textContent =
                '안내할 영역을 찾지 못했습니다.';

            hint.style.display = '';

            nextButton.style.display = '';
            nextButton.querySelector('span').textContent =
                '나중에 하기';

            nextButton.onclick = remove;

            return;
        }


        // STEP 1 · 햄버거 메뉴 직접 열기
        if (phase === 'chapter4-menu') {
            target.addEventListener('click', () => {
                window.requestAnimationFrame(() => {
                    if (
                        !active ||
                        current !== 'chapter4-menu'
                    ) return;

                    const nav =
                        document.getElementById('side-nav');

                    if (nav?.style.display === 'flex') {
                        tourOpenedNav = true;

                        showChapterFourStep(
                            'chapter4-open-calc'
                        );
                    }
                });
            }, {
                signal: chapter2StepAbort.signal
            });
        }


        // STEP 2 · 계산기 직접 열기
        if (phase === 'chapter4-open-calc') {
            target.addEventListener('click', () => {
                window.requestAnimationFrame(() => {
                    if (
                        !active ||
                        current !== 'chapter4-open-calc'
                    ) return;

                    const modal =
                        document.getElementById('calc-modal');

                    if (modal?.style.display === 'flex') {
                        tourOpenedNav = false;
                        tourOpenedCalcModal = true;

                        showChapterFourStep(
                            'chapter4-quick-tab'
                        );
                    }
                });
            }, {
                signal: chapter2StepAbort.signal
            });
        }

        // STEP 3 · 빠른 차감 탭 직접 선택
        if (phase === 'chapter4-quick-tab') {

            target.addEventListener('click', () => {
                window.requestAnimationFrame(() => {
                    if (
                        !active ||
                        current !== 'chapter4-quick-tab'
                    ) return;

                    if (target.classList.contains('active')) {
                        showChapterFourStep(
                            'chapter4-quick-platform'
                        );
                    }
                });
            }, {
                signal: chapter2StepAbort.signal
            });
        }


        // STEP 4 · 플랫폼 선택
        if (phase === 'chapter4-quick-platform') {

            nextButton.style.display = '';

            nextButton.onclick = () => {
                showChapterFourStep(
                    'chapter4-quick-amount'
                );
            };

            target.addEventListener('keydown', event => {
                if (event.key === 'Tab' || event.key === 'Escape') {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();
            }, {
                signal: chapter2StepAbort.signal
            });
        }


        // STEP 5 · 사용 금액 입력
        if (phase === 'chapter4-quick-amount') {

            nextButton.style.display = '';

            function updateAmountStep() {
                const raw = target.value.trim();
                const amount = Number(raw);

                const valid =
                    /^\d+$/.test(raw) &&
                    Number.isSafeInteger(amount) &&
                    amount > 0;

                nextButton.disabled = !valid;

                moboSaveTourProgress();

                scheduleLayout();
            }

            target.addEventListener(
                'input',
                updateAmountStep,
                {
                    signal: chapter2StepAbort.signal
                }
            );

            nextButton.onclick = () => {
                if (nextButton.disabled) return;

                target.blur();

                showChapterFourStep(
                    'chapter4-quick-actions'
                );
            };

            updateAmountStep();
        }


        // STEP 6 · 차감과 누적 담기 설명
        if (phase === 'chapter4-quick-actions') {

            nextButton.style.display = '';

            nextButton.onclick = () => {
                showChapterFourStep(
                    'chapter4-calc-tab'
                );
            };
        }

        // STEP 7 · 정주행 계산기 탭 직접 선택
        if (phase === 'chapter4-calc-tab') {

            target.addEventListener('click', () => {
                window.requestAnimationFrame(() => {

                    if (
                        !active ||
                        current !== 'chapter4-calc-tab'
                    ) return;

                    if (target.classList.contains('active')) {
                        showChapterFourStep(
                            'chapter4-calc-example'
                        );
                    }

                });
            }, {
                signal: chapter2StepAbort.signal
            });
        }


        // STEP 11 · 코인백 체크박스 직접 선택
        if (phase === 'chapter4-coinback-toggle') {

            const checkbox =
                document.getElementById(
                    'calc-coinback-toggle'
                );

            checkbox.addEventListener('change', () => {

                if (
                    !active ||
                    current !== 'chapter4-coinback-toggle'
                ) return;

                if (checkbox.checked) {

                    window.requestAnimationFrame(() => {

                        if (
                            active &&
                            current === 'chapter4-coinback-toggle'
                        ) {
                            showChapterFourStep(
                                'chapter4-coinback-percent'
                            );
                        }

                    });
                }

            }, {
                signal: chapter2StepAbort.signal
            });
        }

        // STEP 8~10 · 정주행 계산기 입력 체험
        if (MOBO_CALC_INPUT_STEPS[phase]) {

            const nextSteps = {
                'chapter4-calc-example':
                    'chapter4-calc-current',

                'chapter4-calc-current':
                    'chapter4-calc-price',

                'chapter4-calc-price':
                    'chapter4-coinback-toggle',

                'chapter4-coinback-percent':
                    'chapter4-calc-run'
            };

            nextButton.style.display = '';

            function updateCalcInputStep() {

                const raw = target.value.trim();
                const value = Number(raw);

                const total = Number(
                    document.getElementById(
                        'calc-total'
                    ).value
                );

                let valid =
                    /^\d+$/.test(raw) &&
                    Number.isSafeInteger(value) &&
                    value <= 100000;

                if (phase === 'chapter4-calc-current') {

                    valid =
                        valid &&
                        value >= 0 &&
                        value < total;

                } else if (phase === 'chapter4-coinback-percent') {

                    // 코인백 연습용 입력값: 1~100%
                    valid =
                        valid &&
                        value >= 1 &&
                        value <= 100;

                } else {

                    valid = valid && value > 0;
                }

                nextButton.disabled = !valid;

                moboSaveTourProgress();
                scheduleLayout();
            }

            target.addEventListener(
                'input',
                updateCalcInputStep,
                {
                    signal: chapter2StepAbort.signal
                }
            );

            nextButton.onclick = () => {

                if (nextButton.disabled) return;

                target.blur();

                showChapterFourStep(
                    nextSteps[phase]
                );
            };

            updateCalcInputStep();
        }


        // STEP 11 · 실제 계산 실행
        if (phase === 'chapter4-calc-run') {

            target.addEventListener('click', () => {

                window.requestAnimationFrame(() => {

                    if (
                        !active ||
                        current !== 'chapter4-calc-run'
                    ) return;

                    const result =
                        document.getElementById(
                            'calc-result-box'
                        );

                    if (result?.style.display === 'block') {

                        showChapterFourStep(
                            'chapter4-calc-result'
                        );
                    }
                });

            }, {
                signal: chapter2StepAbort.signal
            });
        }

        // STEP 14~16, STEP 18 · 설명 단계
        const explanationNextSteps = {

            'chapter4-calc-result':
                'chapter4-result-wallet',

            'chapter4-result-wallet':
                'chapter4-result-deduct',

            'chapter4-result-deduct':
                'chapter4-cum-entry',

            'chapter4-cum-list':
                'chapter4-cum-actions',

            'chapter4-cum-actions':
                'chapter4-cum-demo',

            'chapter4-cum-demo':
                'chapter4-cum-demo-toggle',

            'chapter4-cum-demo-result':
                'chapter4-cum-demo-include'
        };
        if (explanationNextSteps[phase]) {

            nextButton.style.display = '';
            nextButton.disabled = false;

            nextButton.onclick = () => {

                showChapterFourStep(
                    explanationNextSteps[phase]
                );

            };
        }


        // STEP 17 · 여러 작품 누적 계산 직접 열기
        if (phase === 'chapter4-cum-entry') {

            target.addEventListener('click', () => {

                window.requestAnimationFrame(() => {

                    if (
                        !active ||
                        current !== 'chapter4-cum-entry'
                    ) return;

                    const cumulative =
                        document.getElementById(
                            'mobo-cum-view'
                        );

                    if (
                        cumulative?.style.display === 'block'
                    ) {

                        showChapterFourStep(
                            'chapter4-cum-list'
                        );

                    }
                });

            }, {
                signal: chapter2StepAbort.signal
            });
        }

        // STEP 21 · 연습 작품 제외 체험
        // STEP 21, 23 · 연습 작품 제외 및 포함 체험
        if ([
            'chapter4-cum-demo-toggle',
            'chapter4-cum-demo-include'
        ].includes(phase)) {

            target.addEventListener('click', () => {

                if (!active || current !== phase) {
                    return;
                }

                const nextPhase =
                    phase === 'chapter4-cum-demo-toggle'
                        ? 'chapter4-cum-demo-result'
                        : 'chapter4-cum-demo-restored';

                showChapterFourStep(nextPhase);

            }, {
                signal: chapter2StepAbort.signal
            });
        }


        // STEP 24 · 챕터 완료 버튼
        if (phase === 'chapter4-cum-demo-restored') {

            nextButton.style.display = '';
            nextButton.disabled = false;

            nextButton.querySelector('span').textContent =
                '챕터 완료';

            nextButton.onclick = showChapterFourDone;
        }
        if (!moboIsIphoneInputPhase()) {
            target.scrollIntoView({
                block: 'center',
                inline: 'nearest',
                behavior: 'instant'
            });
        }

        layout();

        // 메뉴 슬라이드 애니메이션 중 강조 영역 위치 동기화
        if (phase === 'chapter4-open-calc') {
            const signal = chapter2StepAbort.signal;
            const startedAt = performance.now();

            function syncMenuLayout(now) {
                if (
                    signal.aborted ||
                    !active ||
                    current !== 'chapter4-open-calc'
                ) return;

                layout();

                if (now - startedAt < 400) {
                    window.requestAnimationFrame(syncMenuLayout);
                }
            }

            window.requestAnimationFrame(syncMenuLayout);
        }
    }


    function showChapterTwoIntro() {
        current = 'chapter2-intro';
        moboSaveTourProgress();

        cover(
            '챕터 2 · 등록한 작품 관리하기',
            '앞서 등록한 작품을 목록에서 확인하고, 작품 관리 기능을 살펴보겠습니다.',
            '시작하기',
            'chapter2intro'
        );
    }


    function cover(title, body, primary, isFinal) {

        moboClearIphoneInputGuide();
        root.innerHTML = '';
        const bg = document.createElement('div');
        bg.className = 'mobo-tour-coverall';

        bg.innerHTML = `
        <section class="mobo-tour-welcome" role="dialog" aria-modal="true">
            <div class="mobo-tour-welcome-head">
                <span class="mobo-tour-brand">MOBO</span>
                <span class="mobo-tour-kicker">
                    ${isFinal === 'resume'
                ? 'CONTINUE'
                : isFinal === 'chapter2intro'
                    ? 'CHAPTER 02'
                    : isFinal
                        ? 'CHAPTER 01 · COMPLETE'
                        : 'GETTING STARTED'}
                </span>
            </div>

            <div class="mobo-tour-welcome-copy">
                <h2></h2>
                <p></p>
            </div>

            
<div class="mobo-tour-welcome-actions">
    <button class="mobo-tour-link" type="button"></button>

    <button class="mobo-tour-next" type="button">
        <span class="mobo-tour-next-label"></span>
        <i data-lucide="arrow-right"></i>
    </button>
</div>

        </section>
    `;

        bg.querySelector('h2').textContent = title;
        bg.querySelector('p').textContent = body;

        if (isFinal === 'tour-complete') {
            bg.classList.add('mobo-tour-finished');
            bg.querySelector('.mobo-tour-kicker').textContent = 'COMPLETE';
            bg.querySelector('.mobo-tour-link').remove();

            const button = bg.querySelector('.mobo-tour-next');
            button.querySelector('.mobo-tour-next-label').textContent = primary;
            button.querySelector('i')?.remove();
            button.style.gridColumn = '1 / -1';

            button.onclick = () => {
                remove();
                updateTourStartButton();
            };

            root.append(bg);
            button.focus({ preventScroll: true });
            return;
        }

        // 챕터 3 화면 상단 표시
        if (isFinal === 'chapter3intro') {
            bg.querySelector('.mobo-tour-kicker').textContent =
                'CHAPTER 03';
        }

        if (isFinal === 'chapter4intro') {
            bg.querySelector('.mobo-tour-kicker').textContent =
                'CHAPTER 04';
        }

        if (isFinal === 'chapter4done') {
            bg.querySelector('.mobo-tour-kicker').textContent =
                'CHAPTER 04 · COMPLETE';
        }

        if (isFinal === 'chapter3done') {
            bg.querySelector('.mobo-tour-kicker').textContent =
                'CHAPTER 03 · COMPLETE';
        }


        /* 이어하기 화면에서 처음부터 다시 시작할 수 있게 */
        if (isFinal === 'resume') {
            const restartBtn = document.createElement('button');

            restartBtn.type = 'button';
            restartBtn.className = 'mobo-tour-restart';
            restartBtn.textContent = '처음부터 다시 하기';

            restartBtn.onclick = () => {
                // 튜토리얼 기록만 초기화
                localStorage.removeItem(MOBO_TOUR_PROGRESS_KEY);
                localStorage.removeItem(MOBO_TOUR_LATER_KEY);

                // 튜토리얼 첫 화면으로 재진입
                window.location.reload();
            };

            bg.querySelector('.mobo-tour-welcome')
                .appendChild(restartBtn);
        }


        if (isFinal === 'missing-work') {
            bg.querySelector('.mobo-tour-kicker').textContent =
                'CHAPTER 02 · RECOVERY';
        }

        // 튜토리얼 완성 후 실제 측정 시간으로 변경
        /* 최초 튜토리얼 시작 화면 - 소요 시간 및 목차 */

        if (!isFinal) {

            const overview = document.createElement('div');

            overview.className = 'mobo-tour-overview-info';

            overview.innerHTML = `
        <div class="mobo-tour-duration">
            <i data-lucide="clock"></i>
            <span>약 5~10분 · 총 5개 챕터</span>
        </div>

        <div class="mobo-tour-chapter-list">

            <div>
                <span>01</span>
                <strong>첫 작품 등록하기</strong>
            </div>

            <div>
                <span>02</span>
                <strong>등록한 작품 관리하기</strong>
            </div>

            <div>
                <span>03</span>
                <strong>내 재화 관리하기</strong>
            </div>

            <div>
                <span>04</span>
                <strong>빠른 차감과 정주행 계산기</strong>
            </div>

            <div>
                <span>05</span>
                <strong>백업 및 복구</strong>
            </div>

        </div>

        <div class="mobo-tour-resume-notice">
            <i data-lucide="info"></i>
            <span>
                중간에 나가도 진행하던 단계부터
                이어할 수 있어요.
            </span>
        </div>
    `;

            bg.querySelector('.mobo-tour-welcome-copy')
                .appendChild(overview);
        }

        const startBtn = bg.querySelector('.mobo-tour-next');
        startBtn.querySelector('.mobo-tour-next-label').textContent = primary;

        startBtn.onclick = () => {

            if (isFinal === 'chapter3intro') {
                showChapterThreeStep('chapter3-wallet');
                return;
            }

            if (isFinal === 'chapter3done') {
                showChapterFourIntro();
                return;
            }

            if (isFinal === 'chapter4intro') {
                showChapterFourStep('chapter4-menu');
                return;
            }

            if (isFinal === 'chapter4done') {
                showRecordsStep('chapter5-backup');
                return;
            }

            if (isFinal === 'missing-work') {
                showPhase('add');
                return;
            }

            if (isFinal === 'resume') {
                const saved = moboReadTourProgress();
                moboRestoreTourProgress(saved);
                return;
            }

            if (isFinal === 'chapter2intro') {
                showChapterTwoStep('chapter2-cards');
            }
            else if (isFinal) {
                showChapterTwoIntro();
            } else {
                showPhase('overview');
            }
        };


        const laterBtn = bg.querySelector('.mobo-tour-link');

        laterBtn.textContent = '나중에 하기';
        laterBtn.onclick = remove;

        // 최초 환영 화면에서만 건너뛰기 제공
        if (!isFinal) {

            laterBtn.textContent = '건너뛰기';

            laterBtn.onclick = () => {

                // 이미 완료한 사용자의 완료 기록은 유지
                if (!localStorage.getItem('moboTourCompletedV1')) {
                    localStorage.setItem(MOBO_TOUR_SKIPPED_KEY, '1');
                }

                // 진행 기록 정리
                moboFinishTour();

                // 튜토리얼 화면 닫기
                remove();
            };
        }



        // 챕터 4 완료 화면의 보조 버튼
        if (isFinal === 'chapter4done') {

            laterBtn.textContent = '다시 확인하기';

            laterBtn.onclick = () => {

                showChapterFourStep(
                    'chapter4-cum-demo-restored'
                );

            };
        }

        if (
            isFinal &&
            !['resume', 'missing-work'].includes(isFinal)
        ) {
            startBtn.querySelector(
                '[data-lucide="arrow-right"], svg'
            )?.remove();
        }

        root.append(bg);
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
        startBtn.focus({ preventScroll: true });
    }

    function buildStage() {
        moboSaveTourProgress();
        moboClearIphoneInputGuide();
        root.innerHTML = '';
        masks = Array.from({ length: 4 }, () => {
            const mask = document.createElement('div');
            mask.className = 'mobo-tour-mask';
            root.append(mask);
            return mask;
        });
        focus = document.createElement('div');
        focus.className = 'mobo-tour-focus';
        focus.setAttribute('aria-hidden', 'true');
        root.append(focus);
        card = document.createElement('section');
        card.className = 'mobo-tour-card';
        card.setAttribute('role', 'status');
        card.setAttribute('aria-live', 'polite');
        card.innerHTML = `
          <span class="mobo-tour-step"></span>
          <h3></h3><p class="mobo-tour-body"></p>
          <p class="mobo-tour-hint"></p>
          <div class="mobo-tour-actions">
            <button class="mobo-tour-link" type="button">
    <i data-lucide="arrow-left"></i>
    <span>이전 스텝</span>
</button>
            
<button class="mobo-tour-next" type="button">
    <span>다음</span>
    <i data-lucide="arrow-right"></i>
</button>

          </div>`;
        card.querySelector('.mobo-tour-link').onclick = previous;
        card.querySelector('.mobo-tour-next').onclick = next;
        root.append(card);

        // 모바일 키보드 입력 중 표시할 미니 가이드
        miniGuide = document.createElement('div');
        miniGuide.className = 'mobo-tour-mini-guide';
        miniGuide.setAttribute('role', 'note');
        root.append(miniGuide);

        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }

    }


    const tutorialDayLocks = new Map();

    function lockTutorialDays() {
        document
            .querySelectorAll('#day-selection-area input[type="checkbox"]')
            .forEach(input => {
                if (!tutorialDayLocks.has(input)) {
                    tutorialDayLocks.set(input, input.disabled);
                }

                input.disabled = true;
            });
    }

    function unlockTutorialDays() {
        tutorialDayLocks.forEach((wasDisabled, input) => {
            input.disabled = wasDisabled;
        });

        tutorialDayLocks.clear();
    }


    /* 이전 스텝으로 돌아가기 */
    function previous() {
        if (!active) return;

        window.clearTimeout(timer);

        // 챕터 1의 첫 단계에서는 환영 화면으로
        if (current === 'overview') {
            cover(
                '모보에 오신 것을 환영합니다.',
                '튜토리얼을 통해 모보의 주요 기능을 익혀보세요. 건너뛰어도 사용 가이드에서 언제든 다시 시작할 수 있어요.',
                '시작하기',
                false
            );
            return;
        }

        // 챕터 1
        const chapter1Index = PHASES.indexOf(current);

        if (chapter1Index > 0) {
            if (current === 'title') {
                // 제목을 기억하고 작품 추가 창을 닫음
                tutorialTitleDraft =
                    document.getElementById('input-title')?.value || '';

                if (
                    tourOpenedModal &&
                    !overlayClosed() &&
                    typeof closeAddModal === 'function'
                ) {
                    closeAddModal();
                }

                tourOpenedModal = false;
            }

            showPhase(PHASES[chapter1Index - 1]);
            return;
        }

        // 챕터 2
        const chapter2Steps = [
            'chapter2-cards',
            'chapter2-summary',
            'chapter2-filter',
            'chapter2-detail',
            'chapter2-info',
            'chapter2-image',
            'chapter2-progress',
            'chapter2-menu',
            'chapter2-actions'
        ];

        const chapter2Index = chapter2Steps.indexOf(current);

        if (chapter2Index === 0) {
            showChapterTwoIntro();
            return;
        }

        if (chapter2Index > 0) {
            // 관리 메뉴가 열려 있다면 먼저 닫기
            if (
                current === 'chapter2-actions' &&
                typeof closeActionModal === 'function'
            ) {
                closeActionModal();
                tourOpenedActionModal = false;
            }

            showChapterTwoStep(
                chapter2Steps[chapter2Index - 1]
            );
        }

        // 챕터 3 이전 스텝
        if (current === 'chapter3-wallet') {
            showChapterThreeIntro();
            return;
        }

        if (current === 'chapter3-open-wallet') {
            showChapterThreeStep('chapter3-wallet');
            return;
        }

        if (current === 'chapter3-balance') {
            showChapterThreeStep('chapter3-open-wallet');
            return;
        }

        if (current === 'chapter3-expire') {
            showChapterThreeStep('chapter3-balance');
            return;
        }

        // 챕터 4 이전 스텝
        if (current === 'chapter4-menu') {
            moboCloseTourNav();
            moboCloseTourCalcModal();
            showChapterFourIntro();
            return;
        }

        if (current === 'chapter4-open-calc') {
            showChapterFourStep('chapter4-menu');
            return;
        }

        if (current === 'chapter4-quick-tab') {
            showChapterFourStep('chapter4-open-calc');
            return;
        }

        if (current === 'chapter4-quick-platform') {
            showChapterFourStep('chapter4-quick-tab');
            return;
        }

        if (current === 'chapter4-quick-amount') {
            showChapterFourStep('chapter4-quick-platform');
            return;
        }

        if (current === 'chapter4-quick-actions') {
            showChapterFourStep('chapter4-quick-amount');
            return;
        }

        if (current === 'chapter4-calc-tab') {
            showChapterFourStep('chapter4-quick-actions');
            return;
        }

        // 정주행 계산기 이전 스텝
        if (MOBO_CALC_PRACTICE_STEPS.includes(current)) {

            const index =
                MOBO_CHAPTER4_STEPS.indexOf(current);

            showChapterFourStep(
                MOBO_CHAPTER4_STEPS[index - 1]
            );

            return;
        }
    }



    function showPhase(phase) {
        if (!active) return;

        // 작품 등록 단계에서는 반드시 월요일 탭으로 전환
        if (phase === 'add' && viewDay !== '월요일') {
            changeDay('월요일');
        }

        current = phase;


        if (phase === 'weekday') {
            moboSetScheduleOpen(true);
            lockTutorialDays();
        } else {
            moboSetScheduleOpen(false);
            unlockTutorialDays();
        }

        document.body.classList.toggle(
            'mobo-tour-overview',
            phase === 'overview'
        );


        if (phase === 'save') {
            startCount = workCount();

            tutorialSavedTitle =
                document.getElementById('input-title')?.value.trim() || '';

            try {
                const saved = JSON.parse(
                    localStorage.getItem('WEBTOON_APP_STABLE_V1') || '{}'
                );

                tutorialSavedIndex =
                    saved.state?.[tutorialPlatform]?.['월요일']?.length ?? -1;

            } catch (error) {
                tutorialSavedIndex = -1;
            }
        }


        buildStage();


        focus.classList.toggle(
            'mobo-tour-blocked',
            phase === 'overview' || phase === 'weekday'
        );


        const c = COPY[phase];
        card.querySelector('.mobo-tour-step').textContent =
            'STEP ' + (PHASES.indexOf(phase) + 1) + ' / ' + TOTAL;
        card.querySelector('h3').textContent = c.title;
        card.querySelector('.mobo-tour-body').textContent = c.body;

        const hintEl = card.querySelector('.mobo-tour-hint');
        hintEl.textContent = c.hint || '';
        hintEl.hidden = !c.hint;

        const btn = card.querySelector('.mobo-tour-next');
        btn.style.display = ['overview', 'title', 'weekday', 'coin'].includes(phase) ? '' : 'none';
        fieldUpdate();
        const target = getTarget();
        if (!visible(target)) {
            card.querySelector('.mobo-tour-hint').textContent =
                '안내할 버튼을 찾지 못했습니다. 튜토리얼을 종료하고 다시 실행해 주세요.';
            masks.forEach(mask => { mask.style.inset = '0'; mask.style.width = '100%'; mask.style.height = '100%'; });
            focus.style.display = 'none';
            card.style.left = '14px';
            card.style.top = '28px';
            return;
        }

        if (!moboIsIphoneInputPhase()) {
            target.scrollIntoView({
                block: 'center',
                inline: 'nearest',
                behavior: 'instant'
            });
        }

        layout();

    }


    function next() {
        if (current === 'overview') {
            showPhase('day');

        } else if (current === 'title' && hasTitle()) {
            showPhase('weekday');

        } else if (current === 'weekday' && hasDay()) {
            showPhase('coin');

        } else if (current === 'coin' && hasCoin()) {
            showPhase('save');
        }
    }


    function fieldUpdate() {
        if (!card) return;
        const btn = card.querySelector('.mobo-tour-next');
        if (!btn) return;
        if (current === 'title') btn.disabled = !hasTitle();
        else if (current === 'weekday') btn.disabled = !hasDay();

        else if (current === 'coin') btn.disabled = !hasCoin();

    }


    function blockTutorialWeekday(event) {
        if (!active || current !== 'weekday') return;

        const target = event.target;

        if (!target.closest?.('#day-selection-area')) return;

        if (
            event.type === 'keydown' &&
            event.key !== ' ' &&
            event.key !== 'Enter'
        ) {
            return;
        }

        event.preventDefault();
        event.stopImmediatePropagation();
    }



    function blockOverviewDayClick(event) {
        if (!active || current !== 'overview') return;

        if (event.target.closest('.day-nav')) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }


    function captureClick(event) {
        if (!active || !card || card.contains(event.target)) return;

        const target = getTarget();
        if (!target?.contains(event.target)) return;

        if (current === 'day') {
            showPhase('add');


        } else if (current === 'add') {
            tutorialPlatform = event.target
                .closest('.webtoon-container')
                ?.id.replace('-section', '') || null;

            tourOpenedModal = true;

            showPhase('title');

            // 이전 단계로 돌아가기 전 입력했던 제목 복원
            if (tutorialTitleDraft !== null) {
                const titleInput =
                    document.getElementById('input-title');

                if (titleInput) {
                    titleInput.value = tutorialTitleDraft;
                }

                tutorialTitleDraft = null;
                fieldUpdate();
            }

        } else if (current === 'save') {
            // 실제 저장 성공 여부를 확인한 뒤 진행
            checkSaved(0);
        }
    }

    function checkSaved(retry) {
        if (!active || current !== 'save') return;
        const newCount = workCount();
        if (overlayClosed() && newCount > startCount && startCount >= 0) {
            tourOpenedModal = false;
            current = 'done';
            moboSaveTourProgress();

            cover(
                '첫 작품 등록을 완료했습니다!',
                '첫 번째 작품이 모보에 등록되었습니다. 다음 챕터에서는 등록한 작품을 확인하고 관리하는 방법을 알아보겠습니다.',
                '다음 챕터로 넘어가기',
                true
            );

            return;
        }

        if (retry < 200 && !overlayClosed()) {
            timer = window.setTimeout(
                () => checkSaved(retry + 1),
                150
            );
        }

    }
    function handleKeyboard(event) {
        if (!active) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            remove();
        }
        if (event.key === 'Tab' && card && current !== 'done') {
            const target = getTarget();
            const withinAllowed = card.contains(document.activeElement) ||
                target?.contains(document.activeElement);
            if (!withinAllowed) {
                event.preventDefault();
                const focusable = target?.matches('button,input,textarea,select') ?
                    target : target?.querySelector('button,input,textarea,select');
                (focusable || card.querySelector('button'))?.focus();
            }
        }
    }
    // 작품 추가 창의 크기가 변하면 온보딩 강조 위치도 갱신
    const tourWorkObserver = new ResizeObserver(() => {
        if (active && ['title', 'weekday', 'coin', 'save'].includes(current)) {
            scheduleLayout();
        }
    });

    document.querySelectorAll('#mobo-schedule-card, #mobo-work-scroll')
        .forEach(element => tourWorkObserver.observe(element));
    function scheduleLayout() {

        if (!active || !card || !current || current === 'done') return;

        window.cancelAnimationFrame(frame);

        frame = window.requestAnimationFrame(layout);

        window.clearTimeout(tourLayoutSettleTimer);

        tourLayoutSettleTimer = window.setTimeout(() => {

            if (active && card && current && current !== 'done') {
                layout();
            }

        }, 320);
    }


    /* iPhone 입력 단계 전용 처리 */

    function moboIsIphoneInputPhase() {

        return /iPhone|iPod/.test(navigator.userAgent) &&
            [
                'title',
                'coin',
                'chapter4-quick-amount',
                ...Object.keys(MOBO_CALC_INPUT_STEPS)
            ].includes(current);

    }

    function moboClearIphoneInputGuide() {

        if (card?.classList.contains('mobo-iphone-inline-card')) {
            card.remove();
        }

        root?.classList.remove('mobo-iphone-inline');

        document.querySelectorAll('.mobo-iphone-keyboard-tour')
            .forEach(modal => {

                modal.classList.remove(
                    'mobo-iphone-keyboard-tour'
                );

                modal.style.removeProperty('--mobo-keyboard-height');
                modal.style.removeProperty('--mobo-keyboard-top');

            });

    }

    function moboLayoutIphoneInput(target) {

        if (!moboIsIphoneInputPhase()) return false;

        const scroll = target.closest(
            '#mobo-work-scroll, #mobo-calc-scroll'
        );

        const modal = target.closest(
            '#custom-modal, #calc-modal'
        );

        if (!scroll || !modal) return false;

        const vv = window.visualViewport;
        const height = vv?.height || window.innerHeight;

        const keyboard =
            document.activeElement === target &&
            tourFullViewportHeight - height > 120 &&
            Math.abs((vv?.scale || 1) - 1) < 0.05;

        if (keyboard) {

            modal.style.setProperty(
                '--mobo-keyboard-height',
                `${Math.round(height)}px`
            );

            modal.style.setProperty(
                '--mobo-keyboard-top',
                `${Math.round(vv?.offsetTop || 0)}px`
            );

        }

        modal.classList.toggle(
            'mobo-iphone-keyboard-tour',
            keyboard
        );

        root.classList.add('mobo-iphone-inline');

        // 기존 안내 카드를 실제 입력칸 근처로 이동
        if (!card.classList.contains('mobo-iphone-inline-card')) {

            const anchor = target.closest(
                '#mobo-work-info-row, ' +
                '#mobo-price-progress-row, ' +
                '.calc-input-pair, ' +
                '.coinback-box'
            ) || target.parentElement;

            card.classList.add('mobo-iphone-inline-card');

            card.style.cssText = '';

            anchor.before(card);

            // 다음 단계로 이동할 때 키보드 닫기
            card.querySelector('.mobo-tour-next')
                ?.addEventListener('click', () => target.blur(), true);

            card.querySelector('.mobo-tour-link')
                ?.addEventListener('click', () => target.blur(), true);

            // 모달 내부에서만 위치 조정
            const rect = card.getBoundingClientRect();
            const bounds = scroll.getBoundingClientRect();

            scroll.scrollTop += rect.top - bounds.top - 8;

        }

        return true;

    }

    // 입력 단계에서 다른 실행 버튼의 오작동 방지
    document.addEventListener('click', event => {

        if (
            !active ||
            !card?.classList.contains('mobo-iphone-inline-card')
        ) return;

        const target = getTarget();

        if (
            card.contains(event.target) ||
            target?.contains(event.target) ||
            target?.closest('label')?.contains(event.target)
        ) return;

        if (
            event.target.matches?.('.modal-overlay') ||
            event.target.closest?.(
                'button, input, select, textarea, label, a, [onclick]'
            )
        ) {

            event.preventDefault();
            event.stopImmediatePropagation();

        }

    }, true);

    function layout() {
        const target = getTarget();
        if (!visible(target) || !card) return;

        // iPhone 입력 단계는 별도 레이아웃 사용
        if (moboLayoutIphoneInput(target)) return;

        const highlightTarget = current === 'coin'
            ? (target.closest('.mobo-number-card') ?? target)
            : target;

        let raw = highlightTarget.getBoundingClientRect();

        // 정주행 결과와 코인백 결과 함께 강조
        if (current === 'chapter4-calc-result') {

            const coinbackResult =
                document.getElementById(
                    'calc-coinback-result'
                );

            if (visible(coinbackResult)) {

                const b =
                    coinbackResult.getBoundingClientRect();

                raw = {
                    left: Math.min(raw.left, b.left),
                    top: Math.min(raw.top, b.top),
                    right: Math.max(raw.right, b.right),
                    bottom: Math.max(raw.bottom, b.bottom)
                };
            }
        }

        if (current === 'chapter2-summary') {
            const balance = target
                .closest('.webtoon-container')
                ?.querySelector('.balance-info');

            if (visible(balance)) {
                const b = balance.getBoundingClientRect();

                raw = {
                    left: Math.min(raw.left, b.left),
                    top: Math.min(raw.top, b.top),
                    right: Math.max(raw.right, b.right),
                    bottom: Math.max(raw.bottom, b.bottom)
                };
            }
        }



        const w = window.innerWidth;
        const h = window.innerHeight;

        const vw = window.visualViewport;

        const visibleTop = vw?.offsetTop || 0;
        const visibleBottom = visibleTop + (vw?.height || h);

        const visibleLeft = vw?.offsetLeft || 0;
        const visibleRight = visibleLeft + (vw?.width || w);

        // 키보드 표시 상태 확인
        const isInputStep = [
            'title',
            'coin',
            'chapter4-quick-amount',
            ...Object.keys(MOBO_CALC_INPUT_STEPS)
        ].includes(current);

        const keyboardOpen =
            window.matchMedia('(pointer: coarse)').matches &&
            isInputStep &&
            document.activeElement === target &&
            tourFullViewportHeight - (vw?.height || h) > 130;

        card.style.visibility =
            keyboardOpen ? 'hidden' : 'visible';

        card.style.pointerEvents =
            keyboardOpen ? 'none' : 'auto';

        // 실제 스크롤 영역 기준으로 입력창 위치 조정
        if (keyboardOpen) {

            const scroll = target.closest(
                '#mobo-work-scroll, #calc-modal .modal-content'
            );

            if (scroll) {

                const bounds = scroll.getBoundingClientRect();
                const rect = target.getBoundingClientRect();

                const safeTop =
                    Math.max(visibleTop, bounds.top) + 8;

                const safeBottom =
                    Math.min(visibleBottom, bounds.bottom) - 8;

                if (safeBottom - safeTop >= rect.height) {

                    if (rect.bottom > safeBottom) {

                        scroll.scrollTop +=
                            rect.bottom - safeBottom;

                    } else if (rect.top < safeTop) {

                        scroll.scrollTop -=
                            safeTop - rect.top;

                    }
                }
            }

            // 스크롤 이후 실제 강조 영역 다시 측정
            raw = highlightTarget.getBoundingClientRect();
        }

        // 변경된 위치를 기준으로 강조 영역 계산
        const pad = current === 'overview' ? 0 : 5;

        const left = Math.max(0, Math.min(w, raw.left - pad));
        const top = Math.max(0, Math.min(h, raw.top - pad));

        const right = Math.max(left, Math.min(w, raw.right + pad));
        const bottom = Math.max(top, Math.min(h, raw.bottom + pad));

        const setMask = (el, x, y, width, height) => {

            Object.assign(el.style, {
                left: x + 'px',
                top: y + 'px',
                width: Math.max(0, width) + 'px',
                height: Math.max(0, height) + 'px'
            });

        };

        setMask(masks[0], 0, 0, w, top);
        setMask(masks[1], 0, top, left, bottom - top);
        setMask(masks[2], right, top, w - right, bottom - top);
        setMask(masks[3], 0, bottom, w, h - bottom);

        Object.assign(focus.style, {
            display: 'block',
            left: left + 'px',
            top: top + 'px',
            width: (right - left) + 'px',
            height: (bottom - top) + 'px'
        });



        /* 키보드가 열리면 입력칸 위에 미니 안내 표시 */
        if (miniGuide) {
            miniGuide.style.display =
                keyboardOpen ? 'block' : 'none';

            if (keyboardOpen) {
                const miniGuideMessages = {
                    'title':
                        '"테스트"라고 입력해 보세요!',

                    'coin':
                        '1화당 필요 재화를 입력해 주세요!',

                    'chapter4-quick-amount':
                        '연습용으로 3을 입력해 보세요!',

                    'chapter4-calc-example':
                        '총 화수 100을 입력해 보세요!',

                    'chapter4-calc-current':
                        '감상한 화수 15를 입력해 보세요!',

                    'chapter4-calc-price':
                        '1화당 3을 입력해 보세요!',

                    'chapter4-coinback-percent':
                        '코인백 비율 50을 입력해 보세요!'

                };

                miniGuide.textContent =
                    miniGuideMessages[current] || '';

                // 스크롤 후 입력칸 위치를 다시 확인
                const rect = target.getBoundingClientRect();


                miniGuide.style.maxWidth = Math.max(
                    0, visibleRight - visibleLeft - 24
                ) + 'px';

                const guideW = miniGuide.offsetWidth;
                const guideH = miniGuide.offsetHeight;

                const guideLeft = Math.max(
                    visibleLeft + 12,
                    Math.min(
                        visibleRight - guideW - 12,
                        rect.left + (rect.width - guideW) / 2
                    )
                );

                const above = rect.top - guideH - 12;
                const below = rect.bottom + 12;

                const canAbove =
                    above >= visibleTop + 8 &&
                    above + guideH <= visibleBottom - 8;

                const canBelow =
                    below >= visibleTop + 8 &&
                    below + guideH <= visibleBottom - 8;

                if (!canAbove && !canBelow) {

                    miniGuide.style.display = 'none';

                } else {

                    miniGuide.classList.toggle(
                        'mobo-tour-mini-below',
                        !canAbove
                    );

                    Object.assign(miniGuide.style, {
                        left: guideLeft + 'px',
                        top: (canAbove ? above : below) + 'px'
                    });

                }

            }
        }


        const cardW = card.offsetWidth, cardH = card.offsetHeight;
        const cardLeft = Math.max(14, Math.min(w - cardW - 14, left + (right - left) / 2 - cardW / 2));
        const below = bottom + 16, above = top - cardH - 16;
        let cardTop = below + cardH <= visibleBottom - 10 ? below :
            above >= visibleTop + 10 ? above :
                Math.max(visibleTop + 10, visibleBottom - cardH - 10);
        cardTop = Math.min(cardTop, h - cardH - 6);
        Object.assign(card.style, { left: cardLeft + 'px', top: cardTop + 'px' });

        // 직접 터치가 필요한 온보딩 단계 강조
        const tapSteps = [
            'day',
            'add',
            'save',
            'chapter2-progress',
            'chapter2-menu',
            'chapter3-open-wallet',
            'chapter4-menu',
            'chapter4-open-calc',
            'chapter4-quick-tab',
            'chapter4-calc-tab',
            'chapter4-coinback-toggle',
            'chapter4-calc-run',
            'chapter4-cum-entry',
            'chapter4-cum-demo-toggle',
            'chapter4-cum-demo-include'
        ];

        const showTapGuide =
            tapSteps.includes(current) &&
            !focus.classList.contains('mobo-tour-blocked');

        focus.classList.toggle(
            'mobo-tour-tap',
            showTapGuide
        );

        // 설명 카드와 겹치지 않는 위치에 TAP 표시
        const tapBelow = cardTop < top;

        focus.classList.toggle(
            'mobo-tour-tap-below',
            tapBelow
        );

        focus.classList.toggle(
            'mobo-tour-tap-label-hidden',
            tapBelow
                ? bottom + 28 > visibleBottom
                : top - 28 < visibleTop
        );
    }
    function begin(directResume = false) {
        if (active) return;

        active = true;
        entryPending = false;
        moboTourFinished = false;

        // 키보드가 열리기 전 모바일 화면 높이 기억
        tourFullViewportHeight = Math.max(
            window.innerHeight,
            window.visualViewport?.height || 0
        );

        root = document.createElement('div');
        root.id = 'mobo-tour-root';
        document.body.append(root);
        window.addEventListener('scroll', scheduleLayout, true);
        window.addEventListener('resize', scheduleLayout);
        window.visualViewport?.addEventListener('resize', scheduleLayout);
        window.visualViewport?.addEventListener('scroll', scheduleLayout);
        document.addEventListener('click', blockOverviewDayClick, true);

        document.addEventListener('click', blockTutorialWeekday, true);
        document.addEventListener('keydown', blockTutorialWeekday, true);

        document.addEventListener('click', captureClick, false);
        document.addEventListener('input', fieldUpdate, true);
        document.addEventListener('change', fieldUpdate, true);
        document.addEventListener('keydown', handleKeyboard, true);
        document.addEventListener('focusin', scheduleLayout, true);
        document.addEventListener('focusout', scheduleLayout, true);

        // 입력 중이거나 앱을 종료할 때도 진행 상태 보관
        document.addEventListener(
            'input', moboSaveTourProgress, true
        );

        document.addEventListener(
            'change', moboSaveTourProgress, true
        );

        window.addEventListener(
            'pagehide', moboSaveTourProgress
        );


        const savedTour = moboReadTourProgress();

        if (!savedTour) {
            tutorialPlatform = null;
            tutorialSavedIndex = -1;
            tutorialSavedTitle = '';
            tutorialTitleDraft = null;
            tourOpenedModal = false;
            chapter2ProgressExperienced = false;
        }
        // 하단 이어하기 버튼으로 실행했다면
        // 확인창 없이 저장된 STEP으로 바로 이동
        if (directResume && savedTour) {
            moboRestoreTourProgress(savedTour);
            return;
        }

        if (savedTour) {
            const chapter1Index =
                PHASES.indexOf(savedTour.phase);

            const chapter2Index =
                MOBO_CHAPTER2_STEPS.indexOf(savedTour.phase);

            const chapter3Index =
                MOBO_CHAPTER3_STEPS.indexOf(savedTour.phase);

            const chapter4Index =
                MOBO_CHAPTER4_STEPS.indexOf(savedTour.phase);

            let stepLabel = RECORD_STEPS[savedTour.phase]?.label || '이전에 진행하던 단계';

            if (chapter1Index >= 0) {
                stepLabel =
                    `챕터 1 · STEP ${chapter1Index + 1}`;

            } else if (chapter2Index >= 0) {
                stepLabel =
                    `챕터 2 · STEP ${chapter2Index + 1}`;

            } else if (chapter3Index >= 0) {
                stepLabel =
                    `챕터 3 · STEP ${chapter3Index + 1}`;

            } else if (chapter4Index >= 0) {
                stepLabel =
                    `챕터 4 · STEP ${chapter4Index + 1}`;

            } else if (savedTour.phase === 'done') {
                stepLabel = '챕터 1 완료 화면';

            } else if (savedTour.phase === 'chapter2-intro') {
                stepLabel = '챕터 2 시작 화면';

            } else if (savedTour.phase === 'chapter3-intro') {
                stepLabel = '챕터 3 시작 화면';

            } else if (savedTour.phase === 'chapter3-complete') {
                stepLabel = '챕터 3 완료 화면';

            } else if (savedTour.phase === 'chapter4-intro') {
                stepLabel = '챕터 4 시작 화면';

            } else if (savedTour.phase === 'chapter4-complete') {
                stepLabel = '챕터 4 완료 화면';
            }


            cover(
                '튜토리얼을 이어서 할까요?',
                `${stepLabel}에서 멈췄어요. 이어하기를 누르면 해당 단계부터 다시 시작해요.`,
                '이어하기',
                'resume'
            );

        } else {
            cover(
                '모보에 오신 것을 환영합니다.',
                '튜토리얼을 통해 모보의 주요 기능을 익혀보세요. 건너뛰어도 사용 가이드에서 언제든 다시 시작할 수 있어요.',
                '시작하기',
                false
            );
        }


    }

    function waitForApp(directResume = false) {
        if (active) return;

        const openModal = [
            ...document.querySelectorAll('.modal-overlay')
        ].some(el =>
            visible(el) &&
            getComputedStyle(el).display !== 'none'
        );

        if (openModal) {
            window.setTimeout(
                () => waitForApp(directResume),
                600
            );
            return;
        }

        begin(directResume);
    }


    /* =========================================
       모바일 뒤로가기 · 튜토리얼 중단
    ========================================= */

    window.addEventListener('popstate', event => {
        if (installGuide?.open) {
            event.stopImmediatePropagation();
            continueOnWeb();
            return;
        }

        if (!active) {
            updateTourStartButton();
            return;
        }

        event.stopImmediatePropagation();
        remove();
    }, true);

    // 브라우저가 이전 화면을 복원했을 때도 갱신
    window.addEventListener(
        'pageshow',
        updateTourStartButton
    );

    const workTip = document.getElementById('mobo-work-schedule-tip');
    const scheduleToggle = document.getElementById('mobo-schedule-toggle');
    const WORK_TIP_KEY = 'moboWorkScheduleTipSeenV1';

    document.addEventListener('mobo:work-add-open', () => {
        if (workTip) workTip.hidden = true;
    });

    workTip?.querySelector('button')?.addEventListener('click', () => {
        workTip.hidden = true;
        scheduleToggle?.focus({ preventScroll: true });
    });

    scheduleToggle?.addEventListener('click', () => {
        if (workTip) workTip.hidden = true;
    });


    const installGuide = document.getElementById('mobo-install-guide');


    /* =========================================
       MOBO - 기기별 이미지 설치 가이드
    ========================================= */

    function moboInitInstallGuide() {

        if (!installGuide) return;

        const ua = navigator.userAgent;

        const isIos =
            /iPhone|iPad|iPod/i.test(ua) ||
            (
                navigator.platform === 'MacIntel' &&
                navigator.maxTouchPoints > 1
            );

        const isIosChrome =
            isIos && /CriOS/i.test(ua);

        /* 운영체제별 설치 안내 데이터 */

        const installSteps = {

            android: [

                {
                    image: 'android-step1.webp',
                    title: 'Chrome 메뉴를 열어주세요.',
                    desc:
                        '주소창 오른쪽 위의 점 세 개(⋮) 버튼을 눌러주세요.'
                },

                {
                    image: 'android-step2.webp',
                    title: '설치 및 바로가기 만들기',
                    desc:
                        '메뉴에서 설치 및 바로가기 만들기 또는 홈 화면에 추가를 선택해 주세요.',
                    zoom: true
                },

                {
                    image: 'android-step3.webp',
                    title: '모보를 설치해 주세요!',
                    desc:
                        '앱 설치를 선택해 주세요. 이미 설치되어 있다면 앱 열기를 눌러주세요.'
                }

            ],

            ios: [

                {
                    image: 'ios-step1.webp',
                    title: 'Safari 메뉴를 열어주세요.',
                    desc:
                        '주소창의 점 세 개를 눌러주세요. 공유 버튼이 바로 보이면 바로 눌러도 좋아요.'
                },

                {
                    image: 'ios-step2.webp',
                    title: '공유 버튼을 눌러주세요.',
                    desc:
                        '메뉴에서 공유 아이콘을 찾아 선택해 주세요.'
                },

                {
                    image: 'ios-step3.webp',
                    title: '홈 화면에 추가하기',
                    desc:
                        '더 보기를 누른 뒤 홈 화면에 추가를 선택해 주세요.'
                },

                {
                    image: 'ios-step4.webp',
                    title: '이제 모보를 시작해 볼까요?',
                    desc:
                        '웹 앱으로 열기 옵션이 있다면 켜고, 오른쪽 위의 추가를 눌러주세요.'
                }

            ]

        };

        /* 현재 접속한 기기에 맞춰 자동 선택 */

        let os = isIos ? 'ios' : 'android';

        let step = 0;

        const tabs = installGuide.querySelectorAll(
            '[data-install-os]'
        );

        const label = document.getElementById(
            'mobo-install-step-label'
        );

        const image = document.getElementById(
            'mobo-install-image'
        );

        const frame = document.getElementById(
            'mobo-install-frame'
        );

        const caption = document.getElementById(
            'mobo-install-caption'
        );

        const title = document.getElementById(
            'mobo-install-step-title'
        );

        const desc = document.getElementById(
            'mobo-install-step-desc'
        );

        const prev = document.getElementById(
            'mobo-install-prev'
        );

        const next = document.getElementById(
            'mobo-install-next'
        );

        const dots = document.getElementById(
            'mobo-install-dots'
        );

        const noticeTitle = document.getElementById(
            'mobo-install-notice-title'
        );

        const noticeDesc = document.getElementById(
            'mobo-install-notice-desc'
        );

        /* 화면 갱신 */

        function render() {

            const steps = installSteps[os];
            const item = steps[step];

            tabs.forEach(tab => {

                tab.setAttribute(
                    'aria-pressed',
                    String(tab.dataset.installOs === os)
                );

            });

            label.textContent =
                `${step + 1} / ${steps.length}`;

            image.src = './images/install/' + item.image;
            image.alt = item.title;

            image.classList.toggle(
                'is-android-menu',
                Boolean(item.zoom)
            );

            title.textContent = item.title;
            desc.textContent = item.desc;

            prev.disabled = step === 0;
            next.disabled = step === steps.length - 1;

            /* 페이지 도트 갱신 */

            dots.innerHTML = '';

            steps.forEach((_, index) => {

                const dot = document.createElement('span');

                dot.className =
                    'mobo-install-dot' +
                    (index === step ? ' active' : '');

                dots.appendChild(dot);

            });

            /* 운영체제별 추가 안내 */

            if (os === 'android') {

                noticeTitle.textContent =
                    '설치가 잘되지 않나요?';

                noticeDesc.textContent =
                    '홈 화면과 앱 목록을 확인하고, 설치되지 않았다면 새로고침 후 다시 시도해 주세요.';

            } else {

                noticeTitle.textContent =
                    'iPhone · iPad 사용자 안내';

                noticeDesc.textContent =
                    (
                        isIosChrome
                            ? 'Chrome에서는 공유 → 홈 화면에 추가를 선택하세요. '
                            : ''
                    ) +
                    'Safari에서 입력 시 화면이 확대될 수 있어 홈 화면에 추가한 후 사용하시는 것을 권장해요.';

            }

            /* 전환 애니메이션 */

            [frame, caption].forEach(el => {

                el.classList.remove(
                    'mobo-install-transition'
                );

                void el.offsetWidth;

                el.classList.add(
                    'mobo-install-transition'
                );

            });

        }

        /* 단계 이동 */

        function moveStep(direction) {

            const newStep = step + direction;

            if (
                newStep < 0 ||
                newStep >= installSteps[os].length
            ) return;

            step = newStep;

            render();

        }

        /* 운영체제 탭 전환 */

        tabs.forEach(tab => {

            tab.addEventListener('click', () => {

                if (os === tab.dataset.installOs) return;

                os = tab.dataset.installOs;
                step = 0;

                render();

            });

        });

        prev.addEventListener('click', () => {
            moveStep(-1);
        });

        next.addEventListener('click', () => {
            moveStep(1);
        });

        /* 모바일 좌우 스와이프 */

        let touchX = 0;
        let touchY = 0;
        let touching = false;

        frame.addEventListener('touchstart', event => {

            if (event.touches.length !== 1) {
                touching = false;
                return;
            }

            touching = true;

            touchX = event.touches[0].clientX;
            touchY = event.touches[0].clientY;

        }, { passive: true });

        frame.addEventListener('touchend', event => {

            if (!touching) return;

            touching = false;

            const dx =
                event.changedTouches[0].clientX - touchX;

            const dy =
                event.changedTouches[0].clientY - touchY;

            if (
                Math.abs(dx) < 40 ||
                Math.abs(dx) <= Math.abs(dy)
            ) return;

            moveStep(dx < 0 ? 1 : -1);

        }, { passive: true });

        frame.addEventListener('touchcancel', () => {
            touching = false;
        });

        render();

        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }

    }


    function launchTour(directResume = false, fromMenu = false) {
        if (active) return;
        entryPending = true;

        const seenKey = launchedAsApp
            ? 'moboAppWelcomeSeenV1'
            : 'moboWebWelcomeSeenV1';

        localStorage.setItem(seenKey, '1');

        const url = new URL(location.href);
        if (url.searchParams.get('moboTour') !== '1') {
            url.searchParams.set('moboTour', '1');

            if (fromMenu) {
                history.pushState({ moboTour: true }, '', url);
            } else {
                history.replaceState(history.state, '', url);
            }
        }

        updateTourStartButton();
        waitForApp(directResume);
    }


    /* 신규 사용자 서비스 소개 온보딩 */

    let moboIntroSkipTour = false;


    /* 설치 안내 이후 최종 진입 */

    function moboCompleteIntroEntry(skipTour = false) {

        localStorage.setItem('moboIntroSeenV1', '1');

        if (!skipTour) {
            launchTour();
            return;
        }

        localStorage.setItem('moboTourSkippedV1', '1');

        const seenKey = launchedAsApp
            ? 'moboAppWelcomeSeenV1'
            : 'moboWebWelcomeSeenV1';

        localStorage.setItem(seenKey, '1');

        moboFinishTour();

        entryPending = false;

        const url = new URL(location.href);
        url.searchParams.delete('moboTour');

        history.replaceState(history.state, '', url);

        updateTourStartButton();

        const pending = Array.from(deferredPopups);

        deferredPopups.clear();

        pending.forEach(callback =>
            queueMicrotask(callback)
        );

    }


    /* 서비스 소개 다음에 설치 안내 표시 */

    function moboOpenInstallAfterIntro(skipTour = false) {

        moboIntroSkipTour = skipTour;

        // 이미 설치된 웹앱은 설치 안내 생략

        if (
            launchedAsApp ||
            !firstWebVisit ||
            !installGuide
        ) {
            moboCompleteIntroEntry(skipTour);
            return;
        }

        if (!installGuide.open) {

            moboInitInstallGuide();

            installGuide.showModal();

        }

    }


    /* 서비스 소개 먼저 표시 */

    function moboOpenEntryIntro() {

        const alreadySeen =
            localStorage.getItem('moboIntroSeenV1') === '1';

        const existing =
            window.moboReleaseAudience === 'existing' ||
            localStorage.getItem('moboReleaseAudienceV1') === 'existing';

        const hasTourHistory =
            localStorage.getItem('moboTourCompletedV1') ||
            localStorage.getItem('moboTourSkippedV1') ||
            localStorage.getItem('moboTourLaterV1') ||
            moboReadTourProgress();

        if (
            (!moboGuideTest && existing) ||
            hasTourHistory ||
            tourRequested ||
            !(firstWebVisit || firstAppVisit)
        ) {
            launchTour();
            return;
        }

        if (
            alreadySeen ||
            typeof window.moboShowIntro !== 'function'
        ) {
            moboOpenInstallAfterIntro(false);
            return;
        }

        const opened = window.moboShowIntro({

            onStart: () => {
                moboOpenInstallAfterIntro(false);
            },

            onSkip: () => {
                moboOpenInstallAfterIntro(true);
            }

        });

        if (!opened) {
            moboOpenInstallAfterIntro(false);
        }

    }


    /* 설치하지 않고 웹으로 계속하기 */

    function continueOnWeb() {

        if (installGuide?.open) {
            installGuide.close();
        }

        moboCompleteIntroEntry(moboIntroSkipTour);

    }

    document.getElementById('mobo-continue-web')
        ?.addEventListener('click', continueOnWeb);

    installGuide?.addEventListener('cancel', event => {
        event.preventDefault();
        continueOnWeb();
    });

    window.addEventListener('load', () => {
        if (!entryPending) return;

        const entryUrl = new URL(location.href);

        if (
            entryUrl.searchParams.get('moboTour') === '1' &&
            entryUrl.searchParams.get('from') === 'guide'
        ) {
            entryUrl.searchParams.delete('from');
            history.replaceState(history.state, '', entryUrl);
            launchTour(false);
            return;
        }

        moboOpenEntryIntro();
    });
})();