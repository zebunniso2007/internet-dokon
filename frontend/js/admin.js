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

setupImageUpload({ file: 'p_image_file', url: 'p_image', preview: 'p_image_preview' });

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
        if (typeof loadAdminProducts === 'function') loadAdminProducts(); // ro'yxat darhol yangilansin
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
    try {
        await apiFetch(`/orders/${orderId}/status`, { method: 'PUT', body: { status } });
    } catch (e) {
        // Masalan: bekor qilingan buyurtma holatini o'zgartirib bo'lmaydi
        await UI.alert(e.message);
    }
    // Muvaffaqiyatda ham, xatoda ham ro'yxat serverdagi haqiqiy holat bilan yangilanadi
    await loadAllOrders();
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
    if (!(await UI.confirm(text, { danger: action === 'reject' }))) return;
    try {
        await apiFetch(`/auth/seller-requests/${id}/${action}`, { method: 'PUT' });
        loadSellerRequests();
        loadSellers();
    } catch (e) {
        await UI.alert(e.message);
    }
}

// ---- Sotuvchilar (T3) ----
const statusLabels = { approved: 'Tasdiqlangan', rejected: 'Rad etilgan', pending: 'Kutilmoqda', none: '-' };

async function loadSellers() {
    const box = document.getElementById('sellers-box');
    try {
        const list = await apiFetch('/auth/sellers');
        if (list.length === 0) {
            box.innerHTML = "<p>Sotuvchilar yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Ism</th><th>Email</th><th>Holati</th><th></th></tr>
                ${list.map(s => `
                    <tr>
                        <td>${escapeHtml(s.full_name)}</td>
                        <td>${escapeHtml(s.email)}</td>
                        <td>${escapeHtml(statusLabels[s.seller_status] || s.seller_status)}</td>
                        <td class="row-actions">
                            ${s.role === 'seller'
                                ? `<button class="btn-danger" onclick="revokeSeller(${s.id})">Bekor qilish</button>`
                                : `<button onclick="reconsiderSeller(${s.id})">Qayta ko'rib chiqish</button>`}
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

async function revokeSeller(id) {
    if (!(await UI.confirm("Sotuvchilikni bekor qilasizmi? Mahsulotlari saqlanadi.", { danger: true }))) return;
    try {
        await apiFetch(`/auth/sellers/${id}/revoke`, { method: 'PUT' });
        loadSellers();
    } catch (e) {
        await UI.alert(e.message);
    }
}

async function reconsiderSeller(id) {
    try {
        await apiFetch(`/auth/sellers/${id}/reconsider`, { method: 'PUT' });
        loadSellers();
        loadSellerRequests();
    } catch (e) {
        await UI.alert(e.message);
    }
}

// ---- Mahsulotlar (T3) ----
async function loadAdminProducts() {
    const box = document.getElementById('products-admin-box');
    try {
        const list = await apiFetch('/products/admin/list');
        if (list.length === 0) {
            box.innerHTML = "<p>Mahsulotlar yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Nomi</th><th>Egasi</th><th>Narxi</th><th>Soni</th><th></th></tr>
                ${list.map(p => `
                    <tr>
                        <td>${escapeHtml(p.name)}</td>
                        <td>${escapeHtml(p.seller_name || '-')}</td>
                        <td>${Number(p.price).toLocaleString()} so'm</td>
                        <td>${Number(p.stock_qty)}</td>
                        <td class="row-actions"><button class="btn-danger" onclick="deleteAdminProduct(${p.id})">O'chirish</button></td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

async function deleteAdminProduct(id) {
    if (!(await UI.confirm("Mahsulotni o'chirasizmi?", { danger: true }))) return;
    const msg = document.getElementById('products-msg');
    msg.textContent = '';
    try {
        await apiFetch(`/products/${id}`, { method: 'DELETE' });
        loadAdminProducts();
    } catch (e) {
        // 409: buyurtmalarda mavjud, o'chirib bo'lmaydi
        msg.style.color = 'red';
        msg.textContent = e.message;
    }
}

// ---- Tablar (T3) ----
const tabLoaders = {
    requests: loadSellerRequests,
    sellers: loadSellers,
    products: loadAdminProducts,
    orders: loadAllOrders
};
const tabButtons = Array.from(document.querySelectorAll('.admin-tab'));

function selectTab(name, focus) {
    tabButtons.forEach(btn => {
        const active = btn.dataset.tab === name;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
        document.getElementById('panel-' + btn.dataset.tab).hidden = !active;
        if (active) {
            btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            if (focus) btn.focus();
        }
    });
    if (tabLoaders[name]) tabLoaders[name]();
}

tabButtons.forEach((btn, i) => {
    btn.addEventListener('click', () => selectTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight') next = (i + 1) % tabButtons.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabButtons.length) % tabButtons.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabButtons.length - 1;
        if (next !== null) {
            e.preventDefault();
            selectTab(tabButtons[next].dataset.tab, true);
        }
    });
});

selectTab('requests');