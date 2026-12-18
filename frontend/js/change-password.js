// Yangi parol o'rnatish sahifasi (vaqtinchalik parol bilan kirganlar uchun)
const MIN_PASSWORD = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi

// Tokensiz kirib bo'lmaydi: avval login
if (!getToken()) {
    window.location.replace('login.html');
}

const cpForm = document.getElementById('cp-form');
const cpOld = document.getElementById('cp-old');
const cpNew = document.getElementById('cp-new');
const cpRepeat = document.getElementById('cp-repeat');
const cpSubmit = document.getElementById('cp-submit');

// Berilgan id dagi xato matni elementini yangilaydi (matn bo'lmasa tozalaydi).
// Kirish: id (element id), text (ixtiyoriy). Chiqish: yo'q.
function setErr(id, text) {
    document.getElementById(id).textContent = text || '';
}

// Parol maydonlarini tekshiradi: eski parol, yangi parol uzunligi va bayt hajmi, takror va eskisidan farqi.
// Kirish: yo'q (formadagi qiymatlar). Chiqish: hammasi to'g'ri bo'lsa true, aks holda false.
function validate() {
    let ok = true;
    setErr('cp-old-err'); setErr('cp-new-err'); setErr('cp-repeat-err'); setErr('cp-error');
    const oldP = cpOld.value;
    const newP = cpNew.value;
    if (!oldP) { setErr('cp-old-err', 'Vaqtinchalik parolni kiriting'); ok = false; }
    if ([...newP].length < MIN_PASSWORD) {
        setErr('cp-new-err', `Yangi parol kamida ${MIN_PASSWORD} belgidan iborat bo'lsin`); ok = false;
    } else if (new TextEncoder().encode(newP).length > MAX_PASSWORD_BYTES) {
        setErr('cp-new-err', `Yangi parol ${MAX_PASSWORD_BYTES} baytdan oshmasligi kerak`); ok = false;
    } else if (newP === oldP) {
        setErr('cp-new-err', 'Yangi parol vaqtinchalik paroldan farq qilishi kerak'); ok = false;
    }
    if (cpRepeat.value !== newP) { setErr('cp-repeat-err', 'Parollar bir xil emas'); ok = false; }
    return ok;
}

cpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (cpSubmit.disabled || !getToken() || !validate()) return;
    cpSubmit.disabled = true;
    try {
        const data = await apiFetch('/auth/password', {
            method: 'PUT',
            body: { old_password: cpOld.value, new_password: cpNew.value }
        });
        if (!data || !data.token) return; // 401 bo'lsa apiFetch o'zi loginga yo'naltirgan
        // Yangi token bilan sessiyani yangilaymiz; foydalanuvchi ma'lumotini serverdan olamiz
        let user = Object.assign({}, getUser(), { must_change_password: false });
        saveSession(data.token, user);
        try {
            const fresh = await apiFetch('/auth/me');
            if (fresh && fresh.user) {
                user = Object.assign({}, fresh.user, { must_change_password: false });
                saveSession(fresh.token || data.token, user);
            }
        } catch (_) { /* eski ma'lumot bilan davom etamiz */ }
        UI.toast("Parol o'rnatildi", { type: 'success' });
        window.location.href = 'index.html';
    } catch (err) {
        setErr('cp-error', err.message);
        cpSubmit.disabled = false;
    }
});
