const box = document.getElementById('orders-box');

const statusLabels = {
    pending: 'Kutilmoqda',
    paid: "To'langan",
    shipped: 'Yuborilgan',
    completed: 'Yakunlangan',
    cancelled: "Bekor qilingan"
};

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
            <table>
                <tr><th>№</th><th>Sana</th><th>Summa</th><th>Holati</th><th>Amal</th></tr>
                ${orders.map(o => `
                    <tr>
                        <td>${o.id}</td>
                        <td>${new Date(o.created_at).toLocaleString()}</td>
                        <td>${Number(o.total_price).toLocaleString()} so'm</td>
                        <td>${statusLabels[o.status] || o.status}</td>
                        <td>${o.status === 'pending' ? `<button class="btn-danger" onclick="cancelOrder(${o.id})">Bekor qilish</button>` : ''}</td>
                    </tr>
                `).join('')}
            </table>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

async function cancelOrder(orderId) {
    if (!confirm("Haqiqatan ham shu buyurtmani bekor qilmoqchimisiz?")) return;
    try {
        await apiFetch(`/orders/${orderId}/cancel`, { method: 'PUT' });
        loadOrders();
    } catch (e) {
        alert(e.message);
    }
}

loadOrders();
