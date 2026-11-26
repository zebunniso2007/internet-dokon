const user = getUser();
if (!user || (user.role !== 'seller' && user.role !== 'admin')) {
    document.querySelector('.container').innerHTML = '<p>Bu sahifa faqat sotuvchilar uchun.</p>';
    throw new Error('Not seller');
}

async function loadCategories() {
    const select = document.getElementById('s_category');
    try {
        const categories = await apiFetch('/categories');
        categories.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            select.appendChild(opt);
        });
    } catch (e) { console.error(e); }
}

document.getElementById('seller-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('s-msg');
    try {
        await apiFetch('/products', {
            method: 'POST',
            body: {
                name: document.getElementById('s_name').value,
                description: document.getElementById('s_description').value,
                price: Number(document.getElementById('s_price').value),
                stock_qty: Number(document.getElementById('s_stock').value) || 0,
                category_id: Number(document.getElementById('s_category').value) || null,
                image_url: document.getElementById('s_image').value
            }
        });
        msg.style.color = 'green';
        msg.textContent = "Mahsulot qo'shildi ✓";
        e.target.reset();
        loadMyProducts();
    } catch (err) {
        msg.style.color = 'red';
        msg.textContent = err.message;
    }
});

async function loadMyProducts() {
    const box = document.getElementById('my-products-box');
    try {
        const products = await apiFetch('/products/mine');
        if (products.length === 0) {
            box.innerHTML = "<p>Hali mahsulot qo'shmagansiz.</p>";
            return;
        }
        box.innerHTML = `
            <table>
                <tr><th>Nomi</th><th>Narxi</th><th>Omborda</th><th></th></tr>
                ${products.map(p => `
                    <tr>
                        <td>${escapeHtml(p.name)}</td>
                        <td>${Number(p.price).toLocaleString()} so'm</td>
                        <td>${p.stock_qty}</td>
                        <td><button class="btn-danger" onclick="deleteProduct(${p.id})">O'chirish</button></td>
                    </tr>
                `).join('')}
            </table>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

async function deleteProduct(id) {
    if (!confirm("Haqiqatan ham shu mahsulotni o'chirmoqchimisiz?")) return;
    try {
        await apiFetch(`/products/${id}`, { method: 'DELETE' });
        loadMyProducts();
    } catch (e) {
        alert(e.message);
    }
}

// ===== T2: sotuvchi mahsulotlari bo'yicha buyurtmalar =====
const orderStatusLabels = {
    pending: 'Kutilmoqda',
    paid: "To'langan",
    shipped: 'Yuborilgan',
    completed: 'Yakunlangan',
    cancelled: 'Bekor qilingan'
};

async function loadSellerOrders() {
    const box = document.getElementById('seller-orders-box');
    try {
        const rows = await apiFetch('/orders/seller');
        if (rows.length === 0) {
            box.innerHTML = "<p>Hali mahsulotlaringiz bo'yicha buyurtma yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <table>
                <tr><th>Buyurtma №</th><th>Sana</th><th>Mahsulot</th><th>Mijoz</th><th>Soni</th><th>Narxi</th><th>Holati</th></tr>
                ${rows.map(r => `
                    <tr>
                        <td>${r.order_id}</td>
                        <td>${new Date(r.created_at).toLocaleString()}</td>
                        <td>${escapeHtml(r.product_name)}</td>
                        <td>${escapeHtml(r.customer_name)}</td>
                        <td>${r.quantity}</td>
                        <td>${Number(r.price).toLocaleString()} so'm</td>
                        <td>${escapeHtml(orderStatusLabels[r.status] || r.status)}</td>
                    </tr>
                `).join('')}
            </table>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

loadCategories();
loadMyProducts();
loadSellerOrders();