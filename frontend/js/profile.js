// Profil sahifasi: ma'lumot, ism va parol o'zgartirish
const box = document.getElementById('profile-box');
const nameForm = document.getElementById('name-form');
const passForm = document.getElementById('pass-form');
const shopForm = document.getElementById('shop-form');

const roleLabels = { customer: 'Xaridor', seller: 'Sotuvchi', admin: 'Admin' };
const sellerLabels = {
    none: 'Ariza yuborilmagan',
    pending: "Ko'rib chiqilmoqda",
    approved: 'Tasdiqlangan',
    rejected: 'Rad etilgan'
};

// Berilgan elementga xabar matnini yozadi; ok bo'lsa yashil uslub qo'shadi.
// Kirish: el (element), text (matn), ok (true yoki false). Chiqish: yo'q.
function showMsg(el, text, ok) {
    el.textContent = text;
    el.classList.toggle('ok', !!ok);
}

// Foydalanuvchi ma'lumotlarini, rolini, sotuvchi holatini va buyurtmalar sonini profil kartasida chizadi.
// Kirish: user (obyekt), ordersCount (son). Chiqish: yo'q; do'kon formasi faqat ruxsat bo'lganda ochiladi.
function renderProfile(user, ordersCount) {
    const status = user.seller_status || 'none';
    box.innerHTML = `
        <div class="profile-card">
            <div class="profile-row"><span>Ism</span><strong>${escapeHtml(user.full_name)}</strong></div>
            <div class="profile-row"><span>Email</span><strong>${escapeHtml(user.email)}</strong></div>
            <div class="profile-row"><span>Rol</span>
                <span class="role-badge role-${escapeHtml(user.role)}">${escapeHtml(roleLabels[user.role] || user.role)}</span></div>
            ${user.role === 'customer' ? `<div class="profile-row"><span>Sotuvchi holati</span>
                <strong>${escapeHtml(sellerLabels[status] || status)}</strong></div>` : ''}
            <div class="profile-row"><span>Buyurtmalar soni</span>
                <strong class="mono">${Number(ordersCount) || 0}</strong></div>
            ${user.role === 'customer' && status === 'none' ? `<button type="button" class="btn-ghost profile-seller-btn" id="become-seller-btn">Sotuvchi bo'lish uchun ariza yuborish</button>` : ''}
            <a href="orders.html" class="btn profile-orders-link">Buyurtmalarim</a>
        </div>`;
    document.getElementById('full-name').value = user.full_name;
    // Do'kon nomi faqat tasdiqlangan sotuvchi va admin uchun
    const canShop = user.role === 'admin' || (user.role === 'seller' && status === 'approved');
    shopForm.hidden = !canShop;
    document.getElementById('shop-name').value = user.shop_name || '';
}

// Profil sahifasini yuklaydi: /auth/me dan ma'lumot olib, sessiyani yangilaydi va chizadi.
// Kirish: yo'q (token). Chiqish: yo'q; xato bo'lsa xabar chiqadi.
async function loadProfile() {
    if (!getToken()) {
        box.innerHTML = `<p>Profilni ko'rish uchun <a href="login.html">tizimga kiring</a>.</p>`;
        return;
    }
    box.innerHTML = '<p class="state-msg">Yuklanmoqda...</p>';
    try {
        const data = await apiFetch('/auth/me');
        if (!data) return;
        saveSession(data.token || getToken(), data.user);
        renderNavAuth();
        renderProfile(data.user, data.orders_count);
        nameForm.hidden = false;
        passForm.hidden = false;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// "Sotuvchi bo'lish" tugmasi (telefonda tepa navbarda yo'q, shu yerda): ariza yuboriladi, karta yangilanadi
box.addEventListener('click', async (e) => {
    if (!e.target.closest('#become-seller-btn')) return;
    const count = box.querySelector('.mono')?.textContent;
    await becomeSeller();
    const user = getUser();
    if (user) renderProfile(user, count);
});

// "Chiqish" tugmasi: telefonda tepa navbarda chiqish yo'q, shu yerda; kirgan foydalanuvchiga ko'rinadi
const logoutBox = document.getElementById('profile-logout');
document.getElementById('logout-btn').addEventListener('click', logout);
logoutBox.hidden = !getToken();

nameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('name-msg');
    const full_name = document.getElementById('full-name').value.trim();
    if (!full_name) { showMsg(msg, "Ism bo'sh bo'lmasligi kerak", false); return; }
    try {
        const data = await apiFetch('/auth/profile', { method: 'PUT', body: { full_name } });
        if (!data) return;
        // localStorage dagi foydalanuvchini yangilash (token o'sha-o'sha)
        saveSession(getToken(), data.user);
        renderNavAuth();
        const count = box.querySelector('.mono')?.textContent;
        renderProfile(data.user, count);
        showMsg(msg, data.message, true);
    } catch (err) {
        showMsg(msg, err.message, false);
    }
});

shopForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('shop-msg');
    const shop_name = document.getElementById('shop-name').value.trim();
    if (shop_name && (shop_name.length < 3 || shop_name.length > 60)) {
        showMsg(msg, "Do'kon nomi 3-60 belgi bo'lishi kerak", false);
        return;
    }
    try {
        const data = await apiFetch('/auth/profile', { method: 'PUT', body: { shop_name } });
        if (!data) return;
        saveSession(getToken(), data.user);
        const count = box.querySelector('.mono')?.textContent;
        renderProfile(data.user, count);
        showMsg(msg, data.message, true);
    } catch (err) {
        showMsg(msg, err.message, false);
    }
});

passForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('pass-msg');
    const old_password = document.getElementById('old-password').value;
    const new_password = document.getElementById('new-password').value;
    if ([...new_password].length < 8) { showMsg(msg, "Yangi parol kamida 8 belgidan iborat bo'lsin", false); return; }
    try {
        const data = await apiFetch('/auth/password', { method: 'PUT', body: { old_password, new_password } });
        if (!data) return;
        // Parol o'zgargach eski token bekor bo'ladi: serverdan kelgan yangi tokenni saqlaymiz
        if (data.token) {
            saveSession(data.token, getUser());
        }
        passForm.reset();
        showMsg(msg, data.message, true);
    } catch (err) {
        showMsg(msg, err.message, false);
    }
});

loadProfile();
