// Sakura: bezak animatsiyalar (hammasi ixtiyoriy, sayt ularsiz ham to'liq ishlaydi).
//  1) Sakura barglari: bitta yengil <canvas>, eng ko'pi bilan 18 ta barg.
//     Tab yashirilsa, hero ekrandan chiqsa yoki "harakatni kamaytirish" yoqilgan bo'lsa to'xtaydi.
//  2) Skroll bilan paydo bo'lish (IntersectionObserver; qo'llab-quvvatlanmasa hammasi darhol ko'rinadi).
(function () {
    'use strict';

    var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    // Foydalanuvchi "harakatni kamaytirish" sozlamasini yoqqanmi-yo'qmi tekshiradi.
    // Kirish: yo'q. Chiqish: true (kamaytirish yoqilgan) yoki false.
    function reduced() { return !!(reduceQuery && reduceQuery.matches); }

    // ---------- Skroll bilan paydo bo'lish ----------
    var io = null;
    // Skroll bilan paydo bo'ladigan (.reveal) elementlarni kuzatishni yoqadi.
    // Kirish: yo'q. Chiqish: yo'q; kerak bo'lsa js-reveal klassi qo'shiladi.
    function setupReveal() {
        if (reduced() || !('IntersectionObserver' in window)) return; // js-reveal klassi qo'shilmaydi: hammasi ko'rinadi
        document.documentElement.classList.add('js-reveal');
        io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) {
                    en.target.classList.add('in');
                    io.unobserve(en.target);
                }
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
        observeAll(document);
    }
    // Berilgan ichidagi hali ko'rinmagan .reveal kartalarni kuzatuvga qo'shadi va ketma-ket kechikish beradi.
    // Kirish: root (qidiruv ildizi, bo'lmasa document). Chiqish: yo'q.
    function observeAll(root) {
        var list = (root || document).querySelectorAll('.reveal:not(.in)');
        for (var i = 0; i < list.length; i++) {
            // Kartalar ketma-ket (har biri 50 ms kechikib) chiqadi, lekin 6 tadan keyin sekinlashmaydi
            list[i].style.setProperty('--d', Math.min(i % 12, 5) * 50 + 'ms');
            if (io) io.observe(list[i]); else list[i].classList.add('in');
        }
    }
    // index.js yangi kartalarni chizgach chaqiradi
    window.Brand = window.Brand || {};
    // Yangi chizilgan kartalar uchun animatsiyani qayta ishga tushiradi (index.js chaqiradi).
    // Kirish: root (ixtiyoriy DOM element). Chiqish: yo'q.
    window.Brand.reveal = function (root) { observeAll(root || document); };

    // ---------- Sakura barglari ----------
    var host, canvas, ctx, petals = [], rafId = 0, last = 0, acc = 0;
    var running = false, heroVisible = true, colors = ['#F7CAD1', '#F3B8C2'], kind = 'petal';
    var W = 0, H = 0, DPR = 1;

    var SEASON_STYLE = {
        bahor: { colors: ['#F7CAD1', '#F3B8C2', '#FBDDE2'], kind: 'petal' },
        yoz:   { colors: ['#FFE08A', '#F2B01E', '#FFF3C4'], kind: 'dot' },
        kuz:   { colors: ['#E3A21A', '#C8552B', '#B5532A'], kind: 'petal' },
        qish:  { colors: ['#FFFFFF', '#DCE8F7', '#BFD3EE'], kind: 'dot' }
    };

    // a va b oralig'ida tasodifiy son qaytaradi.
    // Kirish: a, b (sonlar). Chiqish: a dan b gacha tasodifiy son.
    function rnd(a, b) { return a + Math.random() * (b - a); }

    // Bitta sakura bargi (yoki nuqta) uchun tasodifiy holat obyektini yaratadi.
    // Kirish: initial (true bo'lsa ekran ichida, false bo'lsa tepadan boshlanadi). Chiqish: barg obyekti.
    function makePetal(initial) {
        var size = rnd(7, 13);
        return {
            x: rnd(0, W),
            y: initial ? rnd(-20, H) : rnd(-40, -10),
            s: size,
            vy: rnd(22, 46),
            sway: rnd(14, 34),
            swayF: rnd(0.5, 1.2),
            ph: rnd(0, 6.28),
            rot: rnd(0, 6.28),
            vr: rnd(-1.1, 1.1),
            flip: rnd(1.2, 2.4),
            c: colors[(Math.random() * colors.length) | 0],
            a: rnd(0.55, 0.9)
        };
    }

    // Joriy faslga qarab barglar rangi va turini (barg yoki nuqta) yangilaydi.
    // Kirish: yo'q (data-season atributi). Chiqish: yo'q.
    function applySeason() {
        var s = document.documentElement.getAttribute('data-season') || 'bahor';
        var st = SEASON_STYLE[s] || SEASON_STYLE.bahor;
        colors = st.colors; kind = st.kind;
        for (var i = 0; i < petals.length; i++) petals[i].c = colors[(Math.random() * colors.length) | 0];
    }

    // Canvasni hero bo'limi o'lchamiga moslaydi (yuqori aniqlik bilan).
    // Kirish: yo'q. Chiqish: yo'q; canvas o'lchami yangilanadi.
    function resize() {
        if (!host || !canvas) return;
        var r = host.getBoundingClientRect();
        DPR = Math.min(window.devicePixelRatio || 1, 1.5);
        W = Math.max(1, Math.round(r.width));
        H = Math.max(1, Math.round(r.height));
        canvas.width = Math.round(W * DPR);
        canvas.height = Math.round(H * DPR);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    // Bitta barg yoki nuqtani canvas ga chizadi (aylanish va silkinish bilan).
    // Kirish: p (barg obyekti), t (vaqt, sekundda). Chiqish: yo'q; canvas ga chiziladi.
    function drawPetal(p, t) {
        // barg: ikki yarim ellips + uchida kichik o'yiq (logotipdagi sakura bargi shakli)
        var s = p.s;
        ctx.save();
        ctx.translate(p.x + Math.sin(t * p.swayF + p.ph) * p.sway, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(t * p.flip + p.ph))));
        ctx.globalAlpha = p.a;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        if (kind === 'dot') {
            ctx.arc(0, 0, s * 0.38, 0, 6.2832);
        } else {
            ctx.moveTo(0, s * 0.6);
            ctx.bezierCurveTo(-s * 0.75, s * 0.2, -s * 0.6, -s * 0.7, -s * 0.12, -s * 0.62);
            ctx.lineTo(0, -s * 0.46);
            ctx.lineTo(s * 0.12, -s * 0.62);
            ctx.bezierCurveTo(s * 0.6, -s * 0.7, s * 0.75, s * 0.2, 0, s * 0.6);
        }
        ctx.fill();
        ctx.restore();
    }

    // Animatsiyaning har kadri: barglarni pastga siljitadi va qayta chizadi.
    // Kirish: now (brauzer vaqti, ms). Chiqish: yo'q; keyingi kadr so'raladi.
    function frame(now) {
        if (!running) return;
        rafId = requestAnimationFrame(frame);
        var dt = (now - last) / 1000;
        last = now;
        if (dt > 0.25) dt = 0.016; // tabdan qaytganda sakrab ketmasin
        acc += dt;
        if (acc < 1 / 30) return; // 30 kadr/s yetarli (kuchsiz telefonlar uchun)
        var step = acc; acc = 0;
        var t = now / 1000;
        ctx.clearRect(0, 0, W, H);
        for (var i = 0; i < petals.length; i++) {
            var p = petals[i];
            p.y += p.vy * step;
            p.rot += p.vr * step;
            if (p.y > H + 20) { p = petals[i] = makePetal(false); }
            drawPetal(p, t);
        }
    }

    // Animatsiyani boshlaydi, faqat hero ko'rinib turganda va kamaytirish yoqilmagan bo'lsa.
    // Kirish: yo'q. Chiqish: yo'q.
    function start() {
        if (running || !canvas || reduced() || document.hidden || !heroVisible) return;
        running = true;
        last = performance.now();
        acc = 0;
        rafId = requestAnimationFrame(frame);
    }
    // Animatsiyani to'xtatadi va kadr so'rovini bekor qiladi.
    // Kirish: yo'q. Chiqish: yo'q.
    function stop() {
        running = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
    }

    // Barglar animatsiyasini butunlay o'chiradi va canvas ni DOM dan olib tashlaydi.
    // Kirish: yo'q. Chiqish: yo'q.
    function teardown() {
        stop();
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
        canvas = null; ctx = null; petals = [];
    }

    // Hero bo'limiga canvas qo'shadi va barglar animatsiyasini ishga tushiradi.
    // Kirish: yo'q (#banner-shapes elementi). Chiqish: yo'q.
    function setupPetals() {
        host = document.getElementById('banner-shapes');
        if (!host || reduced()) return;
        canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        host.appendChild(canvas);
        ctx = canvas.getContext('2d');
        if (!ctx) { teardown(); return; }
        resize();
        applySeason();
        var count = window.innerWidth < 640 ? 12 : 18;
        for (var i = 0; i < count; i++) petals.push(makePetal(true));

        if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host);
        else window.addEventListener('resize', resize);
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (es) {
                heroVisible = es[0].isIntersecting;
                if (heroVisible) start(); else stop();
            }).observe(host);
        }
        document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
        document.addEventListener('seasonchange', applySeason);
        start();
    }

    // "Harakatni kamaytirish" keyin yoqilsa ham barglar o'chadi
    if (reduceQuery) {
        var onChange = function () { if (reduced()) { teardown(); document.documentElement.classList.remove('js-reveal'); } };
        if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onChange);
        else if (reduceQuery.addListener) reduceQuery.addListener(onChange);
    }

    // Hero'dagi "Mahsulot qidirish" tugmasi navbar'dagi qidiruv maydoniga o'tkazadi
    // Hero'dagi "Mahsulot qidirish" tugmasini navbardagi qidiruv maydoniga bog'laydi.
    // Kirish: yo'q (#hero-search-btn, #search-input). Chiqish: yo'q.
    function setupHeroSearch() {
        var btn = document.getElementById('hero-search-btn');
        var input = document.getElementById('search-input');
        if (!btn || !input) return;
        btn.addEventListener('click', function () {
            input.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
            input.focus({ preventScroll: true });
        });
    }

    // Brand skriptining boshlang'ich funksiyasi: skroll, barglar va qidiruv tugmasini ishga tushiradi.
    // Kirish: yo'q. Chiqish: yo'q.
    function init() {
        setupReveal();
        setupPetals();
        setupHeroSearch();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
