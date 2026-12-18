// Yordam paneli: tayyor savollar va oldindan yozilgan javoblar.
// Muhim: kiritilgan matn faqat brauzerda solishtiriladi. U serverga yuborilmaydi,
// localStorage'ga yozilmaydi va innerHTML'ga qo'yilmaydi (faqat textContent).
(function () {
    'use strict';

    var FAQ = [
        {
            q: 'Buyurtma qanday beriladi?',
            a: "Mahsulotni tanlab «Savatga» soling, so'ng Savat sahifasida telefon raqami va manzilni kiriting hamda «Buyurtma berish» tugmasini bosing. Buyurtma berish uchun tizimga kirgan bo'lishingiz kerak."
        },
        {
            q: "To'lov qanday?",
            a: "Hozircha to'lov faqat yetkazib berilganda naqd pul bilan qabul qilinadi. Karta orqali to'lov tez orada qo'shiladi."
        },
        {
            q: 'Yetkazib berish qayerga va qancha?',
            a: "Yetkazib berish hududi, muddati va narxi haqidagi batafsil ma'lumot «Yetkazib berish» sahifasida.",
            link: { href: 'delivery.html', text: 'Yetkazib berish sahifasi' }
        },
        {
            q: 'Qaytarish qanday?',
            a: "Buyurtma hali «Kutilmoqda» holatida bo'lsa, uni «Buyurtmalar» sahifasidan o'zingiz bekor qilishingiz mumkin. Yetkazilgan mahsulotni qaytarish bo'yicha «Foydalanish shartlari» sahifasiga qarang yoki biz bilan bog'laning.",
            link: { href: 'terms.html', text: 'Foydalanish shartlari' }
        },
        {
            q: 'Parolni unutdim, nima qilaman?',
            a: "Kirish sahifasidagi «Parolni unutdim» tugmasini bosing, email manzilingizni yozib so'rov yuboring. Administrator siz bilan bog'lanib, vaqtinchalik parol beradi.",
            link: { href: 'login.html', text: 'Kirish sahifasi' }
        },
        {
            q: "Sotuvchi bo'lish uchun nima qilish kerak?",
            a: "Ro'yxatdan o'ting va tizimga kiring, so'ng Profil sahifasidagi (kompyuterda yuqoridagi) «Sotuvchi bo'lish» tugmasi orqali ariza yuboring. Administrator tasdiqlagach mahsulot qo'sha olasiz."
        },
        {
            q: 'Aloqa',
            a: "Biz bilan bog'lanish uchun «Aloqa» sahifasiga o'ting.",
            link: { href: 'contact.html', text: 'Aloqa sahifasi' }
        }
    ];

    var UNKNOWN = 'Tushunmadim. Quyidagi savollardan birini tanlang';

    // Solishtirish uchun: bo'sh joylar, harf katta-kichikligi va apostrof turlari farqi hisobga olinmaydi
    // Matnni solishtirish uchun tayyorlaydi: bo'shliqlar, apostrof turlari va katta-kichik harf farqini olib tashlaydi.
    // Kirish: text (matn yoki null). Chiqish: normallashtirilgan kichik harfli matn.
    function normalize(text) {
        return String(text == null ? '' : text)
            .replace(/[‘’ʻʼʹ`´′]/g, "'")
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    // Foydalanuvchi savoliga FAQ ro'yxatidagi mos javobni topadi.
    // Kirish: text (savol matni). Chiqish: FAQ yozuvi yoki topilmasa null.
    function findAnswer(text) {
        var n = normalize(text);
        if (!n) return null;
        for (var i = 0; i < FAQ.length; i++) {
            if (normalize(FAQ[i].q) === n) return FAQ[i];
        }
        return null;
    }

    // Berilgan teg bilan yangi DOM elementi yaratadi va unga klass hamda matn qo'yadi.
    // Kirish: tag (teg nomi), className (ixtiyoriy), text (ixtiyoriy). Chiqish: yaratilgan element.
    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    // Yordam vidjetini (tugma, oyna va savol-javob) sahifaga qo'shadi; allaqachon bor bo'lsa to'xtaydi.
    // Kirish: yo'q. Chiqish: yo'q; DOM ga elementlar qo'shiladi.
    function init() {
        if (document.getElementById('help-launcher')) return;

        var launcher = el('button', 'help-launcher', 'Yordam');
        launcher.type = 'button';
        launcher.id = 'help-launcher';
        launcher.title = 'Yordam';
        launcher.setAttribute('aria-haspopup', 'dialog');
        launcher.setAttribute('aria-expanded', 'false');
        launcher.setAttribute('aria-controls', 'help-panel');

        var panel = el('div', 'help-panel');
        panel.id = 'help-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-labelledby', 'help-title');
        panel.hidden = true;

        var head = el('div', 'help-head');
        var title = el('h2', 'help-title', 'Yordam');
        title.id = 'help-title';
        var closeBtn = el('button', 'help-close', '×');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', 'Yordamni yopish');
        head.append(title, closeBtn);

        var log = el('div', 'help-log');
        log.setAttribute('role', 'log');
        log.setAttribute('aria-live', 'polite');
        log.setAttribute('aria-label', 'Suhbat');

        var chips = el('div', 'help-chips');
        chips.setAttribute('role', 'group');
        chips.setAttribute('aria-label', 'Tayyor savollar');

        var form = el('form', 'help-form');
        form.setAttribute('autocomplete', 'off');
        var input = el('input', 'help-input');
        input.type = 'text';
        input.id = 'help-input';
        input.maxLength = 120;
        input.placeholder = 'Savolni yozing yoki tanlang';
        input.setAttribute('aria-label', 'Savolingiz');
        input.setAttribute('autocomplete', 'off');
        var send = el('button', 'help-send', 'Yuborish');
        send.type = 'submit';
        form.append(input, send);

        panel.append(head, log, chips, form);
        document.body.append(launcher, panel);

        function addBubble(kind, text, link) {
            var b = el('div', 'help-bubble help-' + kind);
            b.appendChild(el('span', null, text)); // faqat textContent
            if (link) {
                b.appendChild(document.createElement('br'));
                var a = el('a', 'help-link', link.text);
                a.href = link.href;
                b.appendChild(a);
            }
            log.appendChild(b);
            log.scrollTop = log.scrollHeight;
        }

        function ask(item, shownText) {
            addBubble('user', shownText);
            addBubble('bot', item.a, item.link);
        }

        FAQ.forEach(function (item) {
            var chip = el('button', 'help-chip', item.q);
            chip.type = 'button';
            chip.addEventListener('click', function () { ask(item, item.q); });
            chips.appendChild(chip);
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var raw = input.value;
            if (!raw.trim()) return;
            var item = findAnswer(raw);
            if (item) {
                ask(item, item.q);
            } else {
                // Kiritilgan matn javobda ham takrorlanmaydi; faqat umumiy xabar chiqadi
                addBubble('user', raw.trim().slice(0, 120));
                addBubble('bot', UNKNOWN);
                chips.hidden = false;
                chips.scrollIntoView({ block: 'nearest' });
            }
            input.value = '';
        });

        function focusables() {
            return Array.prototype.slice.call(
                panel.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]')
            ).filter(function (n) { return !n.hidden; });
        }

        function open() {
            panel.hidden = false;
            launcher.setAttribute('aria-expanded', 'true');
            launcher.hidden = true;
            if (!log.childNodes.length) {
                addBubble('bot', "Salom! Savolingizni tanlang yoki yozing.");
            }
            document.addEventListener('keydown', onKey, true);
            chips.firstChild.focus();
        }

        function close() {
            panel.hidden = true;
            launcher.hidden = false;
            launcher.setAttribute('aria-expanded', 'false');
            document.removeEventListener('keydown', onKey, true);
            launcher.focus();
        }

        function onKey(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                close();
                return;
            }
            if (e.key !== 'Tab') return;
            var list = focusables();
            if (!list.length) return;
            var first = list[0];
            var last = list[list.length - 1];
            var inside = panel.contains(document.activeElement);
            if (e.shiftKey) {
                if (!inside || document.activeElement === first) { e.preventDefault(); last.focus(); }
            } else if (!inside || document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }

        launcher.addEventListener('click', open);
        closeBtn.addEventListener('click', close);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
