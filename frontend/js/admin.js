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
                        <td>${escapeHtml(o.full_name)}<br><small>${escapeHtml(o.email)}</small></td>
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

// ---- Sotuvchi arizalari ----
async function loadSellerRequests() {
    const box = document.getElementById('seller-requests-box');
    try {
        const list = await apiFetch('/auth/seller-requests');
        if (list.length === 0) {
            box.innerHTML = "<p>Yangi arizalar yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <table>
                <tr><th>Ism</th><th>Email</th><th>Sana</th><th></th></tr>
                ${list.map(r => `
                    <tr>
                        <td>${escapeHtml(r.full_name)}</td>
                        <td>${escapeHtml(r.email)}</td>
                        <td>${new Date(r.created_at).toLocaleDateString()}</td>
                        <td>
                            <button onclick="decideSeller(${r.id}, 'approve')">Tasdiqlash</button>
                            <button class="btn-danger" onclick="decideSeller(${r.id}, 'reject')">Rad etish</button>
                        </td>
                    </tr>
                `).join('')}
            </table>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

async function decideSeller(id, action) {
    const text = action === 'approve' ? "Bu foydalanuvchini sotuvchi sifatida tasdiqlaysizmi?" : "Arizani rad etasizmi?";
    if (!confirm(text)) return;
    try {
        await apiFetch(`/auth/seller-requests/${id}/${action}`, { method: 'PUT' });
        loadSellerRequests();
    } catch (e) {
        alert(e.message);
    }
}

loadAllOrders();
loadSellerRequests();