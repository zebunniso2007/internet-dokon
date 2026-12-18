// Backend manzili: js/config.js dagi DOKON_API_BASE, bo'sh bo'lsa development manzili
const API_BASE = window.DOKON_API_BASE || `http://${window.location.hostname}:5000/api`;

// Rasm yo'q bo'lganda ichki SVG (tashqi xizmatga bog'liq emas)
function placeholderImg(size = 220) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="#EFE6D6"/><text x="50%" y="50%" fill="#8A7F6E" font-family="sans-serif" font-size="${Math.round(size / 9)}" text-anchor="middle" dominant-baseline="middle">Rasm yo'q</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Parol maydonlariga "ko'zcha" tugmasi qo'shadi (bosilsa parol ko'rinadi/yashiriladi)
const EYE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.9 10.9 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12A3 3 0 1 1 9.88 9.88"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

// Sahifadagi barcha parol maydonlariga "ko'rsatish" tugmasini bir marta qo'shadi.
// Kirish: yo'q (DOM dagi input[type=password] elementlar). Chiqish: yo'q, faqat DOM o'zgaradi.
function addPasswordToggles() {
    document.querySelectorAll('input[type="password"]').forEach((input) => {
        if (input.dataset.toggleAdded) return;
        input.dataset.toggleAdded = '1';
        const wrap = document.createElement('div');
        wrap.className = 'password-wrap';
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'password-toggle';
        btn.innerHTML = EYE_ICON;
        btn.setAttribute('aria-label', 'Parolni ko\'rsatish');
        btn.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            btn.innerHTML = show ? EYE_OFF_ICON : EYE_ICON;
            btn.setAttribute('aria-label', show ? 'Parolni yashirish' : 'Parolni ko\'rsatish');
        });
        wrap.appendChild(btn);
    });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addPasswordToggles);
else addPasswordToggles();

// localStorage'dan JWT tokenni o'qiydi.
// Kirish: yo'q. Chiqish: token matni yoki null.
function getToken() {
    return localStorage.getItem('token');
}

// localStorage'dan kirgan foydalanuvchi ma'lumotini (JSON) o'qiydi.
// Kirish: yo'q. Chiqish: user obyekti yoki null.
function getUser() {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
}

// Tokenni va foydalanuvchini localStorage'ga saqlaydi hamda 'sessionchange' hodisasini yuboradi.
// Kirish: token (matn), user (obyekt). Chiqish: yo'q.
function saveSession(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    document.dispatchEvent(new Event('sessionchange'));
}

// Sessiyani tozalaydi (token va user o'chiriladi) va login sahifasiga o'tkazadi.
// Kirish: yo'q. Chiqish: yo'q (sahifa almashadi).
function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = 'login.html';
}

// Markaziy fetch funksiyasi - token avtomatik qo'shiladi
async function apiFetch(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
    });

    // Login/register 401 = noto'g'ri ma'lumot (sessiya tugashi emas): xato matni ko'rsatilsin
    if (res.status === 401 && !/^\/auth\/(login|register)\b/.test(path)) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = 'login.html';
        return;
    }

    const data = await res.json().catch(() => ({}));
    // Vaqtinchalik parol bilan kirgan: avval yangi parol o'rnatishi shart (logout QILINMAYDI)
    if (res.status === 403 && data.code === 'PASSWORD_CHANGE_REQUIRED') {
        if (!/change-password\.html$/i.test(window.location.pathname)) {
            window.location.href = 'change-password.html';
        }
        throw new Error(data.message || "Avval yangi parol o'rnating");
    }
    if (!res.ok) {
        throw new Error(data.message || 'Xatolik yuz berdi');
    }
    return data;
}

// Buyurtma holatlarining o'zbekcha nomlari (server qiymatlari inglizcha qoladi)
const ORDER_STATUS_LABELS = {
    pending: 'Kutilmoqda',
    paid: "To'langan",
    shipped: "Jo'natilgan",
    completed: 'Yakunlangan',
    cancelled: 'Bekor qilingan'
};
// Buyurtma holati kodini (masalan 'completed') o'zbekcha yozuviga aylantiradi.
// Kirish: status (matn). Chiqish: o'zbekcha nom; topilmasa status matnining o'zi.
function orderStatusLabel(status) {
    return ORDER_STATUS_LABELS[status] || String(status ?? '');
}

// Savat soni o'zgarganda belgi "sakrab" qo'yadi (CSS .bump; harakat kamaytirilsa o'chiq)
function bumpCartCount(el) {
    el.classList.remove('bump');
    void el.offsetWidth; // animatsiyani qayta boshlash uchun
    el.classList.add('bump');
}

// Navbar'dagi savat sonini yangilash (har sahifada chaqiriladi)
async function updateCartCount() {
    const el = document.getElementById('cart-count');
    if (!el) return;
    if (!getToken()) { el.textContent = '0'; setBottomCartCount(0); return; }
    try {
        const items = await apiFetch('/cart');
        const total = items.reduce((sum, i) => sum + i.quantity, 0);
        const changed = el.textContent !== String(total);
        el.textContent = total;
        setBottomCartCount(total);
        if (changed && el.dataset.ready) bumpCartCount(el);
        el.dataset.ready = '1';
    } catch {
        el.textContent = '0';
        setBottomCartCount(0);
    }
}

// Pastki paneldagi "Savat" belgisi (telefonda tepadagi savat yashirin, son shu yerda ko'rinadi).
// Kirish: n (son). Chiqish: yo'q; 0 bo'lsa belgi yashirinadi.
function setBottomCartCount(n) {
    const b = document.getElementById('bottom-cart-count');
    if (!b) return;
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !(n > 0);
}

// HTML ga qo'yiladigan matnni xavfsiz qilish (begona kod kiritishdan himoya)
function escapeHtml(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Sotuvchi bo'lish: ariza yuboriladi, admin tasdiqlashi kerak
async function becomeSeller() {
    if (!(await UI.confirm("Sotuvchi bo'lish uchun ariza yuborasizmi? Admin tasdiqlagach mahsulot qo'sha olasiz.", { title: "Sotuvchi bo'lish" }))) return;
    try {
        const data = await apiFetch('/auth/become-seller', { method: 'PUT' });
        saveSession(getToken(), data.user);
        renderNavAuth();
        await UI.alert(data.message);
    } catch (e) {
        await UI.alert(e.message);
    }
}

// Ariza kutayotgan foydalanuvchi uchun: admin tasdiqlagan bo'lsa, rol yangilanadi
async function refreshSession() {
    const u = getUser();
    if (!u || u.role !== 'customer' || u.seller_status !== 'pending') return;
    try {
        const data = await apiFetch('/auth/me');
        if (data && data.user) {
            saveSession(data.token || getToken(), data.user);
            renderNavAuth();
        }
    } catch (e) { /* jim */ }
}

// Navbardagi #nav-auth qismini foydalanuvchi roliga qarab (admin, sotuvchi, mehmon) to'ldiradi.
// Kirish: yo'q (localStorage dagi user). Chiqish: yo'q, #nav-auth innerHTML yangilanadi.
function renderNavAuth() {
    const el = document.getElementById('nav-auth');
    if (!el) return;
    const user = getUser();
    if (user) {
        let roleLink = '';
        if (user.role === 'admin') {
            roleLink = `
                <a href="admin.html" class="nav-icon nav-role" title="Admin paneli" aria-label="Admin paneli">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                <span class="nav-label" aria-hidden="true">Admin</span>
                </a>
                <a href="seller.html" class="nav-icon nav-role" title="Mahsulotlarim" aria-label="Mahsulotlarim">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                <span class="nav-label" aria-hidden="true">Sotuvchi</span>
                </a>`;
        } else if (user.role === 'seller') {
            roleLink = `
                <a href="seller.html" class="nav-icon nav-role" title="Mahsulotlarim" aria-label="Mahsulotlarim">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                <span class="nav-label" aria-hidden="true">Sotuvchi</span>
                </a>`;
        } else if (user.seller_status === 'pending' || user.seller_status === 'rejected') {
            const stText = user.seller_status === 'pending'
                ? "Sotuvchilik arizangiz ko'rib chiqilmoqda"
                : "Arizangiz rad etildi. Admin bilan bog'laning";
            roleLink = `
                <a href="#" onclick="UI.alert(this.title); return false;" class="nav-icon nav-extra" title="${stText}" aria-label="${stText}">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                <span class="nav-label" aria-hidden="true">Ariza</span>
                </a>`;
        } else {
            roleLink = `
                <a href="#" onclick="becomeSeller()" class="nav-icon nav-extra" title="Sotuvchi bo'lish" aria-label="Sotuvchi bo'lish">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="19" y1="8" x2="19" y2="14"></line><line x1="16" y1="11" x2="22" y2="11"></line></svg>
                <span class="nav-label" aria-hidden="true">Sotuvchilik</span>
                </a>`;
        }
        // "Buyurtmalar" havolasi barcha kirgan foydalanuvchilarga (savat yonida)
        const ordersLink = `
            <a href="orders.html" class="nav-icon nav-extra" title="Buyurtmalar" aria-label="Buyurtmalar">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="13" y2="16"></line></svg>
            <span class="nav-label" aria-hidden="true">Buyurtmalar</span>
                </a>`;
        el.innerHTML = `
            ${ordersLink}
            ${roleLink}
            <a href="profile.html" class="nav-icon nav-extra" title="Profil" aria-label="Profil">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
            <span class="nav-label" aria-hidden="true">Profil</span>
                </a>
            <a href="#" onclick="logout()" class="nav-icon nav-extra" title="Chiqish" aria-label="Chiqish">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            <span class="nav-label" aria-hidden="true">Chiqish</span>
                </a>
        `;
    } else {
        el.innerHTML = `<a href="login.html" class="nav-icon nav-extra" title="Kirish" aria-label="Kirish"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg><span class="nav-label" aria-hidden="true">Kirish</span></a>`;
    }
}

// Pastki menyu: faol bo'lim va profil havolasi (har sahifada)
function setupBottomNav() {
    const nav = document.querySelector('.bottom-nav');
    if (!nav) return;
    const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const profile = document.getElementById('bottom-profile-link');
    if (profile) profile.href = getUser() ? 'profile.html' : 'login.html';

    // Savat belgisi (soni updateCartCount da yoziladi)
    const cartItem = nav.querySelector('.bottom-nav-item[href="cart.html"]');
    if (cartItem && !document.getElementById('bottom-cart-count')) {
        const badge = document.createElement('span');
        badge.id = 'bottom-cart-count';
        badge.className = 'bottom-cart-count';
        badge.hidden = true;
        badge.setAttribute('aria-label', 'Savatdagi mahsulotlar soni');
        badge.textContent = '0';
        cartItem.appendChild(badge);
        const top = document.getElementById('cart-count');
        if (top && Number(top.textContent) > 0) setBottomCartCount(Number(top.textContent));
    }
    // "Buyurtmalar": faqat kirgan foydalanuvchiga, savatdan keyin (telefonda tepa navbar o'rniga)
    if (getUser() && cartItem && !nav.querySelector('.bottom-nav-item[href="orders.html"]')) {
        const a = document.createElement('a');
        a.href = 'orders.html';
        a.className = 'bottom-nav-item';
        a.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="13" y2="16"></line></svg><span>Buyurtmalar</span>';
        cartItem.after(a);
    }

    const map = {
        'index.html': 'index.html', 'product.html': 'index.html', 'cart.html': 'cart.html',
        'orders.html': 'orders.html', 'login.html': 'profile', 'register.html': 'profile',
        'seller.html': 'profile', 'admin.html': 'profile', 'profile.html': 'profile', 'change-password.html': 'profile'
    };
    const target = map[page];
    nav.querySelectorAll('.bottom-nav-item').forEach(item => {
        const isProfile = item.id === 'bottom-profile-link';
        const active = target === 'profile' ? isProfile : item.getAttribute('href') === target;
        item.classList.toggle('active', active);
        if (active && !item.querySelector('.icon-bg')) {
            const svg = item.querySelector('svg');
            if (svg) {
                const wrap = document.createElement('div');
                wrap.className = 'icon-bg';
                item.insertBefore(wrap, svg);
                wrap.appendChild(svg);
            }
        }
    });
}

// Kompyuter navbarida "Bosh sahifa" tugmasi (.nav-right boshiga, savatdan oldin).
// Telefonda yashirin (CSS): u yerda pastki panelda "Asosiy" bor. Statik matn, foydalanuvchi ma'lumoti yo'q.
function addHomeLink() {
    const right = document.querySelector('nav .nav-right');
    if (!right || right.querySelector('.nav-home')) return;
    const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const a = document.createElement('a');
    a.href = 'index.html';
    a.className = 'nav-icon nav-home';
    a.title = 'Bosh sahifa';
    a.setAttribute('aria-label', 'Bosh sahifa');
    if (page === 'index.html') {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
    }
    a.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg><span class="nav-label" aria-hidden="true">Bosh sahifa</span>';
    right.insertBefore(a, right.firstChild);
}

// Statik "Savat" havolasiga yozuv qo'shadi (HTML'ni o'zgartirmasdan, hamma sahifada)
function addCartLabel() {
    document.querySelectorAll('a.nav-icon[href="cart.html"]').forEach((a) => {
        if (a.querySelector('.nav-label')) return;
        const span = document.createElement('span');
        span.className = 'nav-label';
        span.setAttribute('aria-hidden', 'true');
        span.textContent = 'Savat';
        a.insertBefore(span, a.querySelector('#cart-count'));
    });
}

// Brauzerning ruscha/inglizcha "Choose file" tugmasi o'rniga o'zbekcha tugma.
// Haqiqiy input vizual yashiriladi (klaviatura fokusi qoladi), <label for> uni ochadi.
function enhanceFileInputs() {
    document.querySelectorAll('input[type="file"]').forEach((input) => {
        if (input.dataset.uzFile) return;
        input.dataset.uzFile = '1';
        input.classList.add('file-input-hidden');
        const wrap = document.createElement('div');
        wrap.className = 'file-picker';
        const label = document.createElement('label');
        label.className = 'file-picker-btn';
        label.htmlFor = input.id;
        label.textContent = 'Rasm tanlash';
        const name = document.createElement('span');
        name.className = 'file-picker-name';
        name.id = input.id + '-name';
        name.setAttribute('role', 'status');
        name.textContent = 'Fayl tanlanmagan';
        input.setAttribute('aria-describedby', name.id);
        input.parentNode.insertBefore(wrap, input.nextSibling);
        wrap.append(label, name);
        input.addEventListener('change', () => {
            const f = input.files && input.files[0];
            name.textContent = f ? f.name : 'Fayl tanlanmagan';
        });
        if (input.form) input.form.addEventListener('reset', () => { name.textContent = 'Fayl tanlanmagan'; });
    });
}

document.addEventListener('DOMContentLoaded', () => {
    addHomeLink();
    addCartLabel();
    enhanceFileInputs();
    renderNavAuth();
    updateCartCount();
    setupBottomNav();
    refreshSession();
});

// === Rasm yuklash (WP-7) ===
const UPLOAD_MAX_BYTES = 3 * 1024 * 1024;
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Rasm manzilini <img src> uchun tayyorlaydi. Yuklangan rasm nisbiy ('/uploads/..') bo'ladi:
// API manzili to'liq URL bo'lsa (lokal dev: boshqa port), API origin'i qo'shiladi.
function imgSrc(url) {
    if (typeof url !== 'string' || !url) return '';
    if (url.startsWith('/uploads/') && /^https?:\/\//i.test(API_BASE)) {
        try { return new URL(API_BASE).origin + url; } catch { return url; }
    }
    return url;
}

// Fayl tanlanganda brauzerda tekshiradi: xato bo'lsa matn, aks holda null (haqiqiy tekshiruv serverda)
function checkImageFile(file) {
    if (!UPLOAD_TYPES.includes(file.type)) return 'Faqat JPEG, PNG yoki WebP rasm tanlang';
    if (file.size > UPLOAD_MAX_BYTES) return 'Rasm hajmi 3 MB dan oshmasligi kerak';
    return null;
}

// Rasmni serverga yuboradi, { url } qaytaradi. Content-Type QO'YILMAYDI:
// brauzer multipart chegarasini o'zi qo'shadi (apiFetch JSON uchun, bu yerda ishlatilmaydi).
async function uploadImage(file) {
    const fd = new FormData();
    fd.append('image', file);
    const headers = {};
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/uploads`, { method: 'POST', headers, body: fd });
    if (res.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = 'login.html';
        return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Rasm yuklanmadi');
    return data;
}

// Forma uchun: fayl tanlash -> tekshiruv -> yuklash -> URL maydoni to'ldiriladi + oldindan ko'rish.
// Qo'lda URL kiritish ham ishlayveradi. ids: { file, url, preview }
function setupImageUpload({ file, url, preview }) {
    const fileEl = document.getElementById(file);
    const urlEl = document.getElementById(url);
    const prevEl = document.getElementById(preview);
    if (!fileEl || !urlEl || !prevEl) return;
    const showPreview = () => {
        const src = imgSrc(urlEl.value.trim());
        prevEl.hidden = !src;
        if (src) prevEl.src = src; else prevEl.removeAttribute('src');
    };
    urlEl.addEventListener('input', showPreview);
    if (urlEl.form) urlEl.form.addEventListener('reset', () => setTimeout(showPreview, 0));
    fileEl.addEventListener('change', async () => {
        const f = fileEl.files && fileEl.files[0];
        if (!f) return;
        const problem = checkImageFile(f);
        if (problem) {
            fileEl.value = '';
            UI.toast(problem, { type: 'error' });
            return;
        }
        fileEl.disabled = true;
        try {
            const data = await uploadImage(f);
            if (data && data.url) {
                urlEl.value = data.url;
                showPreview();
                UI.toast('Rasm yuklandi', { type: 'success' });
            }
        } catch (e) {
            UI.toast(e.message, { type: 'error' });
        } finally {
            fileEl.value = '';
            fileEl.disabled = false;
        }
    });
    showPreview();
}
