const box = document.getElementById('cart-box');

// Savat sahifasini yuklaydi: mahsulotlar jadvali, ombor ogohlantirishi va buyurtma formasini chizadi.
// Kirish: yo'q (token va API dan savat). Chiqish: yo'q, #cart-box to'ldiriladi.
async function loadCart() {
    if (!getToken()) {
        box.innerHTML = `<p>Savatni ko'rish uchun <a href="login.html">tizimga kiring</a>.</p>`;
        return;
    }
    box.innerHTML = '<p class="state-msg">Yuklanmoqda...</p>';
    try {
        const items = await apiFetch('/cart');
        if (items.length === 0) {
            box.innerHTML = '<p>Savat bo\'sh. <a href="index.html">Xarid qilishni boshlang</a>.</p>';
            return;
        }
        const total = items.reduce((sum, i) => sum + Number(i.subtotal), 0);
        // Savatdagi miqdor ombordan ko'p bo'lsa ogohlantiramiz (buyurtma 400 bilan rad etiladi)
        const stockWarn = (i) => {
            const stock = Math.max(0, Number(i.stock_qty) || 0);
            if (i.quantity <= stock) return '';
            const text = stock === 0
                ? 'Bu mahsulot omborda tugagan. Savatdan o\'chiring.'
                : `Omborda faqat ${stock} dona bor. Savatdan o'chirib, qaytadan qo'shing.`;
            return `<p class="cart-warn" role="alert">${escapeHtml(text)}</p>`;
        };
        const hasProblem = items.some((i) => i.quantity > (Number(i.stock_qty) || 0));
        box.innerHTML = `
            ${hasProblem ? '<p class="cart-warn" role="alert">Ba\'zi mahsulotlar omborda yetarli emas. Buyurtma berishdan oldin savatni to\'g\'rilang.</p>' : ''}
            <table>
                <tr><th>Mahsulot</th><th>Narx</th><th>Soni</th><th>Jami</th></tr>
                ${items.map(i => `
                    <tr>
                        <td>${escapeHtml(i.name)}${stockWarn(i)}<br><button class="btn-danger" onclick="removeItem(${i.id})" style="margin-top:6px;">O'chirish</button></td>
                        <td>${Number(i.price).toLocaleString()} so'm</td>
                        <td>${i.quantity}</td>
                        <td>${Number(i.subtotal).toLocaleString()} so'm</td>
                    </tr>
                `).join('')}
                <tr class="total-row"><td colspan="3">Umumiy summa</td><td>${total.toLocaleString()} so'm</td></tr>
            </table>
            <form id="checkout-form" class="checkout-form" novalidate>
                <h2>Yetkazib berish ma'lumotlari</h2>
                <label for="co-phone">Telefon raqami</label>
                <input type="tel" id="co-phone" inputmode="tel" autocomplete="tel" placeholder="+998 90 123 45 67" required>
                <p class="error" id="co-phone-err" role="alert"></p>
                <label for="co-address">Manzil</label>
                <textarea id="co-address" rows="3" maxlength="300" autocomplete="street-address" placeholder="Shahar, ko'cha, uy, kvartira" required></textarea>
                <p class="error" id="co-address-err" role="alert"></p>
                <label for="co-comment">Izoh (ixtiyoriy)</label>
                <textarea id="co-comment" rows="2" maxlength="500" placeholder="Masalan: kurer qo'ng'iroq qilsin"></textarea>
                <p class="error" id="co-comment-err" role="alert"></p>
                <fieldset class="pay-methods">
                    <legend>To'lov usuli</legend>
                    <label class="pay-option pay-active" for="pay-cash">
                        <input type="radio" name="payment" id="pay-cash" value="cash" checked>
                        <span>Yetkazilganda naqd</span>
                    </label>
                    <label class="pay-option pay-disabled" for="pay-card">
                        <input type="radio" name="payment" id="pay-card" value="card" disabled>
                        <span>Karta</span>
                        <span class="pay-soon">tez orada</span>
                    </label>
                </fieldset>
                <button type="submit" id="checkout-btn"${hasProblem ? ' disabled' : ''}>Buyurtma berish</button>
                <p id="msg" class="checkout-msg" role="status"></p>
            </form>
        `;
        initCheckoutForm();
    } catch (e) {
        box.innerHTML = `<p class="state-msg error">Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Savatdan bitta mahsulotni o'chiradi, so'ng savat sonini va sahifani yangilaydi.
// Kirish: id (savat elementi raqami). Chiqish: yo'q.
async function removeItem(id) {
    await apiFetch(`/cart/${id}`, { method: 'DELETE' });
    updateCartCount();
    loadCart();
}

// ===== Buyurtma berish formasi (WP-2f) =====
const CONTACT_KEY = 'dokon_contact'; // oxirgi telefon va manzil (maxfiy ma'lumot emas)

// Oldin saqlangan telefon va manzilni localStorage'dan o'qiydi.
// Kirish: yo'q. Chiqish: { phone, address } obyekti (matnlar bo'sh bo'lishi mumkin).
function readSavedContact() {
    try {
        const c = JSON.parse(localStorage.getItem(CONTACT_KEY) || '{}');
        return {
            phone: typeof c.phone === 'string' ? c.phone : '',
            address: typeof c.address === 'string' ? c.address : ''
        };
    } catch {
        return { phone: '', address: '' };
    }
}

// Server bilan bir xil qoida: +998XXXXXXXXX, 998XXXXXXXXX yoki 9 ta raqam
function isValidPhone(raw) {
    const t = String(raw || '').replace(/[\s\-()]/g, '');
    return /^(\+998|998)?\d{9}$/.test(t);
}

// Buyurtma formasidagi xato matnini berilgan elementga yozadi (matn bo'lmasa tozalaydi).
// Kirish: id (element id), text (xabar, ixtiyoriy). Chiqish: yo'q.
function setCoErr(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text || '';
}

// Telefon, manzil va izohni tekshiradi, xatolarni formada ko'rsatadi.
// Kirish: yo'q (formadagi maydonlar). Chiqish: to'g'ri bo'lsa { phone, address, comment }, aks holda null.
function validateCheckout() {
    const phone = document.getElementById('co-phone').value;
    const address = document.getElementById('co-address').value.trim();
    const comment = document.getElementById('co-comment').value.trim();
    let ok = true;
    setCoErr('co-phone-err'); setCoErr('co-address-err'); setCoErr('co-comment-err');
    if (!isValidPhone(phone)) {
        setCoErr('co-phone-err', "Telefon raqami noto'g'ri. Masalan: +998901234567"); ok = false;
    }
    const aLen = [...address].length;
    if (aLen < 5 || aLen > 300) {
        setCoErr('co-address-err', "Manzil 5 dan 300 belgigacha bo'lishi kerak"); ok = false;
    }
    if ([...comment].length > 500) {
        setCoErr('co-comment-err', "Izoh 500 belgidan oshmasligi kerak"); ok = false;
    }
    return ok ? { phone: phone.trim(), address, comment } : null;
}

// Buyurtma formasini tayyorlaydi: saqlangan kontaktni to'ldiradi va submit hodisasini ulaydi.
// Kirish: yo'q. Chiqish: yo'q.
function initCheckoutForm() {
    const form = document.getElementById('checkout-form');
    if (!form) return;
    const saved = readSavedContact();
    document.getElementById('co-phone').value = saved.phone;
    document.getElementById('co-address').value = saved.address;
    form.addEventListener('submit', (e) => { e.preventDefault(); checkout(); });
}

let checkoutBusy = false;

// Buyurtmani serverga naqd to'lov bilan yuboradi; muvaffaqiyatda orders sahifasiga o'tkazadi, xatoda xabar beradi.
// Kirish: yo'q (validateCheckout natijasi). Chiqish: yo'q; checkoutBusy bayrog'i ikki marta yuborilishni oldini oladi.
async function checkout() {
    if (checkoutBusy) return;
    const data = validateCheckout();
    if (!data) return;
    const btn = document.getElementById('checkout-btn');
    const msg = document.getElementById('msg');
    checkoutBusy = true;
    if (btn) btn.disabled = true;
    const body = { phone: data.phone, address: data.address, payment_method: 'cash' };
    if (data.comment) body.comment = data.comment;
    try {
        const result = await apiFetch('/orders', { method: 'POST', body });
        if (!result) return; // 401: apiFetch loginga yo'naltirdi
        try {
            localStorage.setItem(CONTACT_KEY, JSON.stringify({ phone: data.phone, address: data.address }));
        } catch { /* xotira to'la bo'lsa ham buyurtma o'tadi */ }
        msg.textContent = `Buyurtma qabul qilindi! Raqami: ${result.order_id}`;
        msg.style.color = 'green';
        updateCartCount();
        setTimeout(() => window.location.href = 'orders.html', 1200);
        // Muvaffaqiyatda tugma qayta yoqilmaydi: ikki marta buyurtma berilmasin
    } catch (e) {
        UI.toast(e.message, { type: 'error', duration: 5000 });
        checkoutBusy = false;
        if (btn) btn.disabled = false;
    }
}

loadCart();
