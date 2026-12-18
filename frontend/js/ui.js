// Brauzerning alert() / confirm() oynalari o'rniga ishlatiladigan modal va toast tizimi.
//   await UI.confirm("Savol?", { danger: true })  -> true yoki false
//   await UI.alert("Xabar")                       -> OK bosilgach
//   UI.toast("Saqlandi", { type: "success" })     -> bloklamaydi, o'zi yo'qoladi
(function () {
    'use strict';

    const TYPES = ['success', 'error', 'info'];

    // Navbat: bir vaqtda faqat bitta modal ochiladi. Ikkinchi chaqiruv kelsa,
    // u ochiq oynani almashtirmaydi, balki navbatga tushadi va birinchisi yopilgach ochiladi.
    // Shunda hech bir so'rov yo'qolmaydi, va har bir Promise o'z javobini oladi.
    const queue = [];
    let active = null; // hozir ochiq turgan modal yozuvi
    let seq = 0;

    let toastRegion = null;

    // Toast uchun konteyner. Sahifa oxirida yuklanadi, shuning uchun body bor.
    // Toast xabarlari joylashadigan konteynerni bir marta yaratadi va qaytaradi.
    // Kirish: yo'q. Chiqish: konteyner elementi (div).
    function getToastRegion() {
        if (!toastRegion) {
            toastRegion = document.createElement('div');
            toastRegion.className = 'ui-toast-region';
            document.body.appendChild(toastRegion);
        }
        return toastRegion;
    }
    if (document.body) getToastRegion();
    else document.addEventListener('DOMContentLoaded', getToastRegion);

    // Modal oynasi uchun tugma yasaydi va bosilganda onClick ni chaqiradi.
    // Kirish: label (matn), className (CSS klass), onClick (funksiya). Chiqish: tugma elementi.
    function makeButton(label, className, onClick) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = className;
        btn.textContent = label;
        btn.addEventListener('click', onClick);
        return btn;
    }

    // Tab va Shift+Tab fokusni modal ichida ushlab turadi, Esc esa bekor qiladi
    // Modal ochiq bo'lganda klaviaturani boshqaradi: Esc bekor qiladi, Tab fokusni modal ichida ushlab turadi.
    // Kirish: e (klaviatura hodisasi). Chiqish: yo'q.
    function onKeydown(e) {
        if (!active) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
            return;
        }
        if (e.key !== 'Tab') return;
        const buttons = Array.from(active.backdrop.querySelectorAll('button:not([disabled])'));
        if (buttons.length === 0) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        const inside = active.backdrop.contains(document.activeElement);
        if (e.shiftKey) {
            if (!inside || document.activeElement === first) {
                e.preventDefault();
                last.focus();
            }
        } else if (!inside || document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }

    // Navbatdagi modal oynani (tasdiq yoki xabar) DOM ga chizadi va fokusni tugmaga beradi.
    // Kirish: item (sarlavha, matn, tugma sozlamalari). Chiqish: yo'q; backdrop body ga qo'shiladi.
    function render(item) {
        const titleId = 'ui-modal-title-' + item.id;
        const textId = 'ui-modal-text-' + item.id;

        const backdrop = document.createElement('div');
        backdrop.className = 'ui-backdrop';

        const dialog = document.createElement('div');
        dialog.className = 'ui-modal';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', titleId);
        dialog.setAttribute('aria-describedby', textId);

        const heading = document.createElement('h2');
        heading.id = titleId;
        heading.className = 'ui-modal-title';
        heading.textContent = item.title;

        const body = document.createElement('p');
        body.id = textId;
        body.className = 'ui-modal-text';
        body.textContent = item.message;

        const actions = document.createElement('div');
        actions.className = 'ui-modal-actions';

        let cancelBtn = null;
        if (item.kind === 'confirm') {
            cancelBtn = makeButton(item.cancelText, 'ui-btn ui-btn-cancel', () => finish(false));
            actions.appendChild(cancelBtn);
        }
        const okBtn = makeButton(
            item.okText,
            'ui-btn ui-btn-ok' + (item.danger ? ' ui-btn-danger' : ''),
            () => finish(true)
        );
        actions.appendChild(okBtn);

        dialog.append(heading, body, actions);
        backdrop.appendChild(dialog);

        // Orqa fon bosilsa bekor qilinadi. Matn tanlashda sichqoncha modal ichida
        // boshlanib, fonda tugasa ham yopilmasligi uchun mousedown'ni eslab qolamiz.
        let downOnBackdrop = false;
        backdrop.addEventListener('mousedown', (e) => { downOnBackdrop = e.target === backdrop; });
        backdrop.addEventListener('click', (e) => {
            if (downOnBackdrop && e.target === backdrop) finish(false);
            downOnBackdrop = false;
        });

        item.opener = document.activeElement;
        item.backdrop = backdrop;
        document.body.appendChild(backdrop);
        document.addEventListener('keydown', onKeydown, true);

        // Fokus: xavfli tasdiqlashda "Bekor qilish" ga (tasodifiy Enter o'chirmasin),
        // qolgan hollarda "OK" ga. Enter tugmasi fokusdagi tugmani bosadi.
        (item.danger && cancelBtn ? cancelBtn : okBtn).focus();
    }

    // Navbatdagi modalni ochadi, agar hozir boshqa modal ochiq bo'lmasa.
    // Kirish: yo'q. Chiqish: yo'q.
    function openNext() {
        if (active || queue.length === 0) return;
        active = queue.shift();
        render(active);
    }

    // Ochiq modalni yopadi, natijani Promise ga beradi va navbatdagi modalni ochadi.
    // Kirish: result (true yoki false). Chiqish: yo'q.
    function finish(result) {
        const item = active;
        if (!item) return;
        active = null;
        document.removeEventListener('keydown', onKeydown, true);
        item.backdrop.remove();
        // Fokus ochilgan joyga qaytadi (agar element hali sahifada bo'lsa)
        if (item.opener && document.contains(item.opener) && typeof item.opener.focus === 'function') {
            item.opener.focus();
        }
        item.resolve(item.kind === 'confirm' ? result : undefined);
        openNext();
    }

    // Modal so'rovini navbatga qo'shadi va javob berilganda hal bo'ladigan Promise qaytaradi.
    // Kirish: item (tur, matn va tugma sozlamalari). Chiqish: Promise.
    function enqueue(item) {
        return new Promise((resolve) => {
            item.id = ++seq;
            item.resolve = resolve;
            queue.push(item);
            openNext();
        });
    }

    // Foydalanuvchidan tasdiq so'raydi (Ha / Bekor): UI.confirm() ning asosiy funksiyasi.
    // Kirish: message (savol), title, okText, cancelText, danger (true bo'lsa qizil tugma). Chiqish: Promise<boolean>.
    function confirm(message, { title = 'Tasdiqlash', okText = 'Ha', cancelText = 'Bekor qilish', danger = false } = {}) {
        return enqueue({
            kind: 'confirm',
            message: String(message ?? ''),
            title: String(title),
            okText: String(okText),
            cancelText: String(cancelText),
            danger: Boolean(danger)
        });
    }

    // Modal xabar ko'rsatadi va OK bosilguncha kutadi (brauzer alert() o'rniga).
    // Kirish: message (matn), title, okText. Chiqish: Promise (OK bosilgach).
    function alert(message, { title = 'Xabar', okText = 'OK' } = {}) {
        return enqueue({
            kind: 'alert',
            message: String(message ?? ''),
            title: String(title),
            okText: String(okText),
            danger: false
        });
    }

    // Toast: xato uchun role="alert", qolganlari uchun role="status" (aria-live="polite")
    // Vaqtinchalik xabar (toast) ko'rsatadi; duration ms dan keyin o'zi yo'qoladi, kodni bloklamaydi.
    // Kirish: message, type ('success', 'error', 'info'), duration (ms). Chiqish: yo'q.
    function toast(message, { type = 'info', duration = 3000 } = {}) {
        const kind = TYPES.includes(type) ? type : 'info';
        const el = document.createElement('div');
        el.className = 'ui-toast ui-toast-' + kind;
        if (kind === 'error') {
            el.setAttribute('role', 'alert');
        } else {
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
        }
        el.textContent = String(message ?? '');
        getToastRegion().appendChild(el);
        if (duration > 0) setTimeout(() => el.remove(), duration);
    }

    window.UI = { alert, confirm, toast };
})();
