(() => {
    'use strict';
    const base = './images/intro/';
    const pages = [
        { title: '여러 플랫폼을 오가며\n작품을 챙기기 번거롭지 않으신가요?', desc: '보고 있는 작품이 늘어날수록\n기억해야 할 일정도 많아지니까요.', art: 'reader' },
        { title: '오늘 볼 작품을 한눈에', desc: '이제부터 플랫폼별 작품과 필요한 재화를\n한 곳에서 확인해 보세요.', art: 'works' },
        { title: '복잡한 연재 주기도 쉽게', desc: '매주, 10일, 격주 연재부터\n정기 휴재와 복귀 일정까지 관리해 보세요.', art: 'schedule' },
        { title: '정산과 알림까지, 더 편하게', desc: '재화와 소비 기록을 관리하고\n연재·미출석·소멸 알림도 받아보세요.', art: 'settlement' }
    ];
    window.moboShowIntro = function ({ onStart, onSkip }) {
        if (document.getElementById('mobo-intro')) return true;
        if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return false;
        const dialog = document.createElement('dialog');
        dialog.id = 'mobo-intro';
        dialog.setAttribute('aria-labelledby', 'mobo-intro-title');
        dialog.innerHTML = `
            <div class="mi-header"><button type="button" class="mi-skip">건너뛰기</button></div>
            <section class="mi-content" aria-live="polite">
                <h2 id="mobo-intro-title" tabindex="-1" autofocus></h2><p class="mi-desc"></p>
                <div class="mi-art"></div>
            </section>
            <div class="mi-footer">
    <div class="mi-nav">

        <button type="button" class="mi-prev"
            aria-label="이전 페이지">

            <svg xmlns="http://www.w3.org/2000/svg"
                width="24" height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="lucide lucide-chevron-left"
                aria-hidden="true">

                <path d="m15 18-6-6 6-6"/>

            </svg>

        </button>

        <div class="mi-dots"></div>

        <span class="mi-count"></span>

    </div>

    <button type="button" class="mi-next">다음</button>

    <button type="button" class="mi-direct" hidden>
        바로 사용하기
    </button>

</div>`;
        const q = s => dialog.querySelector(s);
        const art = q('.mi-art');
        let index = 0, finished = false, start = null;
        const img = (name, cls, alt) => `<img class="${cls}" src="${base}${name}" alt="${alt}" draggable="false">`;
        const visuals = {
            reader: () => `<div class="mi-platforms"><span>레진</span><span>봄툰</span><span>리디</span><span>미스터블루</span></div>${img('reader.png', 'mi-reader', '휴대폰으로 작품을 보는 사람')}`,
            works: () => img('works-list.webp', 'mi-phone mi-back', '봄툰과 리디 작품 목록') + img('works-home.webp', 'mi-phone mi-front', '요일별 작품과 지갑 화면'),
            schedule: () => img('schedule.webp', 'mi-single', '작품 연재 일정과 휴재 설정'),
            settlement: () =>
                '<div class="mi-settlement-stage">' +
                img('settlement-phone.webp', 'mi-tilted', '모보 작품 목록') +
                img('mobo-intro-logo.webp', 'mi-brand', '모보 로고') +
                img('settlement-card.webp', 'mi-settlement', '선택한 작품 정산 화면') +
                '</div>'
        };
        function render() {
            const page = pages[index], last = index === pages.length - 1;
            q('h2').textContent = page.title;
            q('.mi-desc').textContent = page.desc;
            art.dataset.art = page.art;
            q('.mi-content').dataset.art = page.art;
            art.innerHTML = visuals[page.art]();
            q('.mi-prev').disabled = index === 0;
            q('.mi-skip').style.visibility = last ? 'hidden' : 'visible';
            q('.mi-next').textContent = last ? '튜토리얼 시작하기' : '다음';
            q('.mi-direct').hidden = !last;
            q('.mi-count').textContent = `${index + 1} / ${pages.length}`;
            q('.mi-dots').innerHTML = pages.map((_, i) => `<button type="button" data-page="${i}" aria-label="${i + 1}번째 페이지" ${i === index ? 'aria-current="step"' : ''}></button>`).join('');
            q('.mi-content').scrollTop = 0;
            q('.mi-content').classList.remove('mi-enter');
            void q('.mi-content').offsetWidth;
            q('.mi-content').classList.add('mi-enter');
        }
        function finish(skip) {
            if (finished) return;
            finished = true;
            dialog.close();
            dialog.remove();
            (skip ? onSkip : onStart)();
        }
        function move(delta) {
            const next = index + delta;
            if (next < 0 || next >= pages.length) return;
            index = next;
            render();
        }
        q('.mi-next').onclick = () => index === pages.length - 1 ? finish(false) : move(1);
        q('.mi-prev').onclick = () => move(-1);
        q('.mi-skip').onclick = q('.mi-direct').onclick = () => finish(true);
        q('.mi-dots').onclick = e => {
            const button = e.target.closest('[data-page]');
            if (button) { index = Number(button.dataset.page); render(); }
        };
        dialog.addEventListener('cancel', e => { e.preventDefault(); finish(true); });
        dialog.addEventListener('keydown', e => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
            if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
        });
        art.addEventListener('touchstart', e => {
            start = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
        }, { passive: true });
        art.addEventListener('touchend', e => {
            if (!start) return;
            const dx = e.changedTouches[0].clientX - start[0], dy = e.changedTouches[0].clientY - start[1];
            start = null;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
        }, { passive: true });
        art.addEventListener('touchcancel', () => { start = null; });
        document.body.append(dialog);
        try {
            render();

            if (typeof lucide !== 'undefined') {
                lucide.createIcons();
            }

            dialog.showModal();


            // 실제 표시 가능한 화면 높이 계산
            const introViewport = window.visualViewport;

            function syncIntroHeight() {
                if (!dialog.isConnected || !dialog.open) return;

                const height =
                    introViewport && introViewport.scale === 1
                        ? Math.min(
                            window.innerHeight,
                            introViewport.height
                        )
                        : window.innerHeight;

                if (height > 0) {
                    dialog.style.setProperty(
                        '--mi-visible-height',
                        Math.floor(height) + 'px'
                    );
                }
            }

            // 최초 실행 시 화면 높이 보정
            syncIntroHeight();

            requestAnimationFrame(() => {
                syncIntroHeight();
                requestAnimationFrame(syncIntroHeight);
            });

            const introResizeTimer =
                setTimeout(syncIntroHeight, 300);

            // 화면 접기·펼치기 및 화면 크기 변경 대응
            window.addEventListener(
                'resize', syncIntroHeight
            );

            window.addEventListener(
                'pageshow', syncIntroHeight
            );

            introViewport?.addEventListener(
                'resize', syncIntroHeight
            );

            // 인트로 종료 시 이벤트 정리
            dialog.addEventListener('close', () => {
                clearTimeout(introResizeTimer);

                window.removeEventListener(
                    'resize', syncIntroHeight
                );

                window.removeEventListener(
                    'pageshow', syncIntroHeight
                );

                introViewport?.removeEventListener(
                    'resize', syncIntroHeight
                );
            }, { once: true });


        } catch (error) {
            dialog.remove();
            console.warn(error);
            return false;
        }
        return true;
    };
})();
