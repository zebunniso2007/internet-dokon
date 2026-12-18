(function () {
    const NAMES = { bahor: 'Bahor', yoz: 'Yoz', kuz: 'Kuz', qish: 'Qish' };

    // Faslni (bahor, yoz, kuz, qish) sahifaga qo'yadi, xohlasa localStorage ga saqlaydi va 'seasonchange' hodisasini yuboradi.
    // Kirish: season (fasl kaliti), persist (true bo'lsa saqlaydi). Chiqish: yo'q.
    function setSeason(season, persist) {
        document.documentElement.setAttribute('data-season', season);
        if (persist) { try { localStorage.setItem('user-season', season); } catch (e) {} }
        document.querySelectorAll('.season-dot').forEach(function (d) {
            d.classList.toggle('selected', d.getAttribute('data-s') === season);
        });
        // Boshqa kodlar (masalan banner shakllari) fasl o'zgarganini bilishi uchun
        document.dispatchEvent(new CustomEvent('seasonchange', { detail: season }));
    }

    // Sahifa chizilishidan oldin ishlaydi (head ichida), shuning uchun rang "sakramaydi"
    var saved = null;
    try { saved = localStorage.getItem('user-season'); } catch (e) {}
    // Birinchi marta kelgan mehmon uchun standart: pushti bahor (foydalanuvchi o'zi tanlamagan bo'lsa)
    var initial = NAMES[saved] ? saved : 'bahor';
    document.documentElement.setAttribute('data-season', initial);

    // Fasl tanlash tugmalarini (nuqtalar va ochish tugmasi) yasaydi va sahifaga qo'shadi.
    // Kirish: yo'q. Chiqish: yo'q; .season-selector elementi body ga qo'shiladi.
    function createSeasonSelector() {
        const box = document.createElement('div');
        box.className = 'season-selector';

        const options = document.createElement('div');
        options.className = 'season-options';
        Object.keys(NAMES).forEach(function (s) {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'season-dot';
            dot.setAttribute('data-s', s);
            dot.title = NAMES[s];
            dot.setAttribute('aria-label', NAMES[s] + ' fasli');
            dot.onclick = function () { setSeason(s, true); };
            options.appendChild(dot);
        });

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'season-toggle';
        toggle.title = 'Fasl rangini tanlash';
        toggle.setAttribute('aria-label', 'Fasl rangini tanlash');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.onclick = function () {
            const open = box.classList.toggle('open');
            toggle.setAttribute('aria-expanded', String(open));
        };

        box.appendChild(options);
        box.appendChild(toggle);
        document.body.appendChild(box);
        setSeason(document.documentElement.getAttribute('data-season'));
        hideOnScrollDown(box);
    }

    // Telefonda: pastga aylantirganda Fasl va Yordam tugmalari kontentni yopmasin deb yashirinadi,
    // yuqoriga aylantirilganda yoki sahifa oxirida qaytadi (CSS: html.fab-away, faqat <768px).
    // Kirish: box (fasl tanlagich elementi). Chiqish: yo'q.
    function hideOnScrollDown(box) {
        var lastY = window.pageYOffset || 0;
        window.addEventListener('scroll', function () {
            var y = window.pageYOffset || 0;
            if (Math.abs(y - lastY) < 6) return;
            var nearBottom = y + window.innerHeight >= document.documentElement.scrollHeight - 80;
            var away = y > lastY && y > 120 && !nearBottom && !box.classList.contains('open');
            document.documentElement.classList.toggle('fab-away', away);
            lastY = y;
        }, { passive: true });
    }

    document.addEventListener('DOMContentLoaded', createSeasonSelector);
})();
