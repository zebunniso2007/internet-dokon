(function() {
    const seasons = {
        bahor: { start: 2, end: 4 }, // Mart, Aprel, May (0-indexed: 2, 3, 4)
        yoz: { start: 5, end: 7 },   // Iyun, Iyul, Avgust (5, 6, 7)
        kuz: { start: 8, end: 10 },  // Sentyabr, Oktyabr, Noyabr (8, 9, 10)
        qish: { start: 11, end: 1 }  // Dekabr, Yanvar, Fevral (11, 0, 1)
    };

    function getAutoSeason() {
        const month = new Date().getMonth();
        if (month >= 2 && month <= 4) return 'bahor';
        if (month >= 5 && month <= 7) return 'yoz';
        if (month >= 8 && month <= 10) return 'kuz';
        return 'qish';
    }

    function setSeason(season) {
        document.documentElement.setAttribute('data-season', season);
        localStorage.setItem('user-season', season);
    }

    // Initialize
    const savedSeason = localStorage.getItem('user-season');
    const initialSeason = savedSeason || getAutoSeason();
    setSeason(initialSeason);

    // Create selector UI
    function createSeasonSelector() {
        const container = document.createElement('div');
        container.className = 'season-selector';

        const colors = {
            bahor: '#C2336B',
            yoz: '#0B7A8A',
            kuz: '#A3262F',
            qish: '#1B3B8B'
        };

        Object.keys(colors).forEach(s => {
            const dot = document.createElement('button');
            dot.className = 'season-dot';
            dot.style.backgroundColor = colors[s];
            dot.title = s.charAt(0).toUpperCase() + s.slice(1);
            dot.onclick = () => setSeason(s);
            container.appendChild(dot);
        });

        document.body.appendChild(container);
    }

    window.addEventListener('DOMContentLoaded', createSeasonSelector);
})();
