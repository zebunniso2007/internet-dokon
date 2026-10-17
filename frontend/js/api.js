// Backend manzili - server.js qaysi portda ishlasa, shuni yozing
const API_BASE = `http://${window.location.hostname}:5000/api`;

function getToken() {
    return localStorage.getItem('token');
}

function getUser() {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
}

function saveSession(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
}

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

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || 'Xatolik yuz berdi');
    }
    return data;
}

// Navbar'dagi savat sonini yangilash (har sahifada chaqiriladi)
async function updateCartCount() {
    const el = document.getElementById('cart-count');
    if (!el) return;
    if (!getToken()) { el.textContent = '0'; return; }
    try {
        const items = await apiFetch('/cart');
        const total = items.reduce((sum, i) => sum + i.quantity, 0);
        el.textContent = total;
    } catch {
        el.textContent = '0';
    }
}

// Sotuvchi bo'lish funksiyasi
async function becomeSeller() {
    if (!confirm("Sotuvchi bo'lishni xohlaysizmi? Shundan keyin mahsulot qo'sha olasiz.")) return;
    try {
        const data = await apiFetch('/auth/become-seller', { method: 'PUT' });
        saveSession(data.token, data.user);
        window.location.href = 'seller.html';
    } catch (e) {
        alert(e.message);
    }
}

function renderNavAuth() {
    const el = document.getElementById('nav-auth');
    if (!el) return;
    const user = getUser();
    if (user) {
        let roleLink = '';
        if (user.role === 'admin') {
            roleLink = '<a href="admin.html">Admin</a> <a href="seller.html">Mahsulotlarim</a>';
        } else if (user.role === 'seller') {
            roleLink = '<a href="seller.html">Mahsulotlarim</a>';
        } else {
            roleLink = '<a href="#" onclick="becomeSeller()">Sotuvchi bo\'lish</a>';
        }
        el.innerHTML = `
            <span>${user.full_name}</span>
            ${roleLink}
            <a href="orders.html">Buyurtmalarim</a>
            <a href="#" onclick="logout()">Chiqish</a>
        `;
    } else {
        el.innerHTML = `<a href="login.html">Kirish</a>`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    renderNavAuth();
    updateCartCount();
});
