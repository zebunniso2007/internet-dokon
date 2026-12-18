const box = document.getElementById('orders-box');

// To'lov usullari (hozircha faqat naqd pul)
const paymentLabels = { cod: "Naqd pul (yetkazib berilganda)", cash: "Naqd pul (yetkazib berilganda)" };

// Foydalanuvchining buyurtmalarini API dan olib, ro'yxat ko'rinishida chizadi.
// Kirish: yo'q (token va /orders/my). Chiqish: yo'q; #orders-box to'ldiriladi.
async function loadOrders() {
    if (!getToken()) {
        box.innerHTML = `<p>Buyurtmalarni ko'rish uchun <a href="login.html">tizimga kiring</a>.</p>`;
        return;
    }
    try {
        const orders = await apiFetch('/orders/my');
        if (orders.length === 0) {
            box.innerHTML = '<p>Hali buyurtmalaringiz yo\'q.</p>';
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>№</th><th>Sana</th><th>Summa</th><th>Holati</th><th>Amal</th></tr>
                ${orders.map(o => `
                    <tr class="order-row" data-id="${o.id}" tabindex="0" title="Tafsilotlarni ko'rish">
                        <td>${o.id}</td>
                        <td>${new Date(o.created_at).toLocaleString()}</td>
                        <td>${Number(o.total_price).toLocaleString()} so'm</td>
                        <td>${escapeHtml(orderStatusLabel(o.status))}</td>
                        <td>${o.status === 'pending' ? `<button class="btn-danger" onclick="event.stopPropagation(); cancelOrder(${o.id})">Bekor qilish</button>` : ''}</td>
                    </tr>
                `).join('')}
            </table></div>
        `;
        box.querySelectorAll('.order-row').forEach(row => {
            row.addEventListener('click', () => toggleOrderItems(row));
            row.addEventListener('keydown', (e) => {
                if (e.target !== row) return; // ichidagi tugma (Bekor qilish) o'z hodisasini olsin
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOrderItems(row); }
            });
        });
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Qatorni bosganda buyurtma tarkibini ochish/yopish
async function toggleOrderItems(row) {
    const next = row.nextElementSibling;
    if (next && next.classList.contains('order-detail-row')) {
        next.remove();
        row.classList.remove('open');
        return;
    }
    row.classList.add('open');
    const detail = document.createElement('tr');
    detail.className = 'order-detail-row';
    detail.innerHTML = '<td colspan="5">Yuklanmoqda...</td>';
    row.after(detail);
    try {
        const order = await apiFetch(`/orders/${row.dataset.id}`);
        detail.innerHTML = `
            <td colspan="5">
                <dl class="order-contact">
                    <dt>Telefon</dt><dd>${escapeHtml(order.phone || '—')}</dd>
                    <dt>Manzil</dt><dd>${escapeHtml(order.address || '—')}</dd>
                    <dt>Izoh</dt><dd>${escapeHtml(order.comment || '—')}</dd>
                    <dt>To'lov usuli</dt><dd>${escapeHtml(paymentLabels[order.payment_method] || order.payment_method || '—')}</dd>
                </dl>
                <table class="order-items">
                    <tr><th>Mahsulot</th><th>Soni</th><th>Narxi</th><th>Jami</th></tr>
                    ${order.items.map(i => `
                        <tr>
                            <td>${escapeHtml(i.product_name)}</td>
                            <td>${i.quantity}</td>
                            <td>${Number(i.price).toLocaleString()} so'm</td>
                            <td>${(Number(i.price) * i.quantity).toLocaleString()} so'm</td>
                        </tr>
                    `).join('')}
                </table>
            </td>`;
    } catch (e) {
        detail.innerHTML = `<td colspan="5">Xatolik: ${escapeHtml(e.message)}</td>`;
    }
}

// Tasdiq so'rab, buyurtmani bekor qiladi va ro'yxatni qayta yuklaydi.
// Kirish: orderId (buyurtma raqami). Chiqish: yo'q; xato bo'lsa ogohlantirish chiqadi.
async function cancelOrder(orderId) {
    if (!(await UI.confirm("Haqiqatan ham shu buyurtmani bekor qilmoqchimisiz?", { title: 'Buyurtmani bekor qilish', danger: true }))) return;
    try {
        await apiFetch(`/orders/${orderId}/cancel`, { method: 'PUT' });
        loadOrders();
    } catch (e) {
        await UI.alert(e.message);
    }
}

loadOrders();
