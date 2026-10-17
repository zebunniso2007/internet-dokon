const user = getUser();
if (!user || user.role !== 'admin') {
    document.querySelector('.container').innerHTML = '<p>Bu sahifa faqat adminlar uchun.</p>';
    throw new Error('Not admin');
}

document.getElementById('category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('c-msg');
    try {
        await apiFetch('/categories', {
            method: 'POST',
            body: { name: document.getElementById('c_name').value }
        });
        msg.style.color = 'green';
        msg.textContent = "Kategoriya qo'shildi ✓";
        e.target.reset();
    } catch (err) {
        msg.style.color = 'red';
        msg.textContent = err.message;
    }
});

document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('p-msg');
    try {
        await apiFetch('/products', {
            method: 'POST',
            body: {
                name: document.getElementById('p_name').value,
                description: document.getElementById('p_description').value,
                price: Number(document.getElementById('p_price').value),
                stock_qty: Number(document.getElementById('p_stock').value) || 0,
                category_id: Number(document.getElementById('p_category').value) || null,
                image_url: document.getElementById('p_image').value
            }
        });
        msg.style.color = 'green';
        msg.textContent = "Mahsulot qo'shildi ✓";
        e.target.reset();
    } catch (err) {
        msg.style.color = 'red';
        msg.textContent = err.message;
    }
});

const statusOptions = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];

async function loadAllOrders() {
    const box = document.getElementById('orders-admin-box');
    try {
        const orders = await apiFetch('/orders');
        if (orders.length === 0) {
            box.innerHTML = '<p>Buyurtmalar yo\'q.</p>';
            return;
        }
        box.innerHTML = `
            <table>
                <tr><th>№</th><th>Mijoz</th><th>Summa</th><th>Holati</th></tr>
                ${orders.map(o => `
                    <tr>
                        <td>${o.id}</td>
                        <td>${o.full_name}<br><small>${o.email}</small></td>
                        <td>${Number(o.total_price).toLocaleString()} so'm</td>
                        <td>
                            <select onchange="changeStatus(${o.id}, this.value)">
                                ${statusOptions.map(s => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}
                            </select>
                        </td>
                    </tr>
                `).join('')}
            </table>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

async function changeStatus(orderId, status) {
    await apiFetch(`/orders/${orderId}/status`, { method: 'PUT', body: { status } });
}

loadAllOrders();
