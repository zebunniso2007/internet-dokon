(function () {
    const NAMES = { bahor: 'Bahor', yoz: 'Yoz', kuz: 'Kuz', qish: 'Qish' };

    // Oyga qarab faslni aniqlash: mart-may bahor, iyun-avgust yoz, sentyabr-noyabr kuz, dekabr-fevral qish
    function getAutoSeason() {
        const month = new Date().getMonth();
        if (month >= 2 && month <= 4) return 'bahor';
        if (month >= 5 && month <= 7) return 'yoz';
        if (month >= 8 && month <= 10) return 'kuz';
        return 'qish';
    }

    function setSeason(season) {
        document.documentElement.setAttribute('data-season', season);
        try { localStorage.setItem('user-season', season); } catch (e) {}
        document.querySelectorAll('.season-dot').forEach(function (d) {
            d.classList.toggle('selected', d.getAttribute('data-s') === season);
        });
        // Boshqa kodlar (masalan banner shakllari) fasl o'zgarganini bilishi uchun
        document.dispatchEvent(new CustomEvent('seasonchange', { detail: season }));
    }

    // Sahifa chizilishidan oldin ishlaydi (head ichida), shuning uchun rang "sakramaydi"
    var saved = null;
    try { saved = localStorage.getItem('user-season'); } catch (e) {}
    var initial = NAMES[saved] ? saved : getAutoSeason();
    document.documentElement.setAttribute('data-season', initial);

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
            dot.onclick = function () { setSeason(s); };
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
    }

    document.addEventListener('DOMContentLoaded', createSeasonSelector);
})();
