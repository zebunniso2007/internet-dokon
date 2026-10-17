const box = document.getElementById('cart-box');

async function loadCart() {
    if (!getToken()) {
        box.innerHTML = `<p>Savatni ko'rish uchun <a href="login.html">tizimga kiring</a>.</p>`;
        return;
    }
    try {
        const items = await apiFetch('/cart');
        if (items.length === 0) {
            box.innerHTML = '<p>Savat bo\'sh. <a href="index.html">Xarid qilishni boshlang</a>.</p>';
            return;
        }
        const total = items.reduce((sum, i) => sum + Number(i.subtotal), 0);
        box.innerHTML = `
            <table>
                <tr><th>Mahsulot</th><th>Narx</th><th>Soni</th><th>Jami</th><th></th></tr>
                ${items.map(i => `
                    <tr>
                        <td>${i.name}</td>
                        <td>${Number(i.price).toLocaleString()} so'm</td>
                        <td>${i.quantity}</td>
                        <td>${Number(i.subtotal).toLocaleString()} so'm</td>
                        <td><button class="btn-danger" onclick="removeItem(${i.id})">O'chirish</button></td>
                    </tr>
                `).join('')}
                <tr class="total-row"><td colspan="3">Umumiy summa</td><td colspan="2">${total.toLocaleString()} so'm</td></tr>
            </table>
            <br>
            <button onclick="checkout()">Buyurtma berish</button>
            <p id="msg" style="margin-top:10px;"></p>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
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
