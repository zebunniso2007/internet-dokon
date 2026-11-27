const box = document.getElementById('cart-box');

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
            <br>
            <button onclick="checkout()"${hasProblem ? ' disabled' : ''}>Buyurtma berish</button>
            <p id="msg" style="margin-top:10px;"></p>
        `;
    } catch (e) {
        box.innerHTML = `<p class="state-msg error">Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

async function removeItem(id) {
    await apiFetch(`/cart/${id}`, { method: 'DELETE' });
    updateCartCount();
    loadCart();
}

async function checkout() {
    const msg = document.getElementById('msg');
    try {
        const result = await apiFetch('/orders', { method: 'POST' });
        msg.style.color = 'green';
        msg.textContent = `Buyurtma qabul qilindi! Raqami: ${result.order_id}`;
        updateCartCount();
        setTimeout(() => window.location.href = 'orders.html', 1200);
    } catch (e) {
        msg.style.color = 'red';
        msg.textContent = e.message;
    }
}

loadCart();
