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
        loadCategories();
    } catch (err) {
        msg.style.color = 'red';
        msg.textContent = err.message;
    }
});

setupImageUpload({ file: 'p_image_file', url: 'p_image', preview: 'p_image_preview' });

// Mahsulot formasidagi kategoriya ro'yxatini (#p_category) berilgan kategoriyalar bilan to'ldiradi.
// Kirish: list (kategoriyalar massivi). Tanlangan qiymat saqlanadi. Chiqish: yo'q.
function fillProductCategorySelect(list) {
    const select = document.getElementById('p_category');
    const selected = select.value;
    select.length = 1; // faqat "Kategoriyani tanlang" varianti qoladi
    list.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.name; // textContent: foydalanuvchi matni xavfsiz
        select.appendChild(opt);
    });
    select.value = [...select.options].some(o => o.value === selected) ? selected : '';
}

// Sahifa ochilganda kategoriyalarni olib mahsulot formasiga qo'yadi (kategoriyalar tabi ochilishini kutmaydi).
async function loadProductCategoryOptions() {
    try {
        fillProductCategorySelect(await apiFetch('/categories'));
    } catch (e) { console.error(e); }
}

// Mahsulot formasini backend qoidalariga (validateProduct) mos mijoz tomonida tekshiradi.
// Chiqish: xato bo'lsa { id, text } (id - xato maydoni), aks holda null.
function validateAdminProductForm() {
    const name = document.getElementById('p_name').value.trim();
    const description = document.getElementById('p_description').value.trim();
    const priceRaw = document.getElementById('p_price').value.trim();
    const price = Number(priceRaw);
    const stockRaw = document.getElementById('p_stock').value.trim();
    const category = document.getElementById('p_category').value;
    const image = document.getElementById('p_image').value.trim();
    if (name.length < 3) return { id: 'p_name', text: "Mahsulot nomi kamida 3 belgidan iborat bo'lishi kerak" };
    if (description.length < 10) return { id: 'p_description', text: "Tavsif kamida 10 belgidan iborat bo'lishi kerak" };
    if (!priceRaw || !Number.isFinite(price)) return { id: 'p_price', text: 'Narxni kiriting' };
    if (!Number.isInteger(price)) return { id: 'p_price', text: "Narx butun son bo'lishi kerak (tiyin kiritilmaydi)" };
    if (price < 1000) return { id: 'p_price', text: "Narx kamida 1000 so'm bo'lishi kerak" };
    if (stockRaw && (!Number.isInteger(Number(stockRaw)) || Number(stockRaw) < 0)) {
        return { id: 'p_stock', text: "Ombordagi soni 0 yoki undan katta butun son bo'lishi kerak" };
    }
    if (!category) return { id: 'p_category', text: 'Kategoriyani tanlang' };
    if (!image) return { id: 'p_image', text: 'Mahsulot rasmi majburiy (rasm yuklang yoki https:// havola kiriting)' };
    if (!/^https:\/\//i.test(image) && !/^\/uploads\/[0-9a-f]{32}\.(jpg|png|webp)$/.test(image) && !/^\/assets\/demo\/[a-z0-9][a-z0-9-]*\.(jpg|png|webp)$/.test(image)) {
        return { id: 'p_image', text: "Rasm manzili https:// bilan boshlanishi yoki yuklangan rasm bo'lishi kerak" };
    }
    return null;
}

document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('p-msg');
    const problem = validateAdminProductForm();
    if (problem) {
        msg.style.color = 'red';
        msg.textContent = problem.text;
        document.getElementById(problem.id).focus();
        return;
    }
    try {
        await apiFetch('/products', {
            method: 'POST',
            body: {
                name: document.getElementById('p_name').value.trim(),
                description: document.getElementById('p_description').value.trim(),
                price: Number(document.getElementById('p_price').value),
                stock_qty: Number(document.getElementById('p_stock').value) || 0,
                category_id: Number(document.getElementById('p_category').value) || null,
                image_url: document.getElementById('p_image').value.trim()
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

// Buyurtma mahsulotlari: "Nomi × soni". items yo'q yoki bo'sh bo'lsa xatosiz o'tkaziladi
function orderItemsHtml(items) {
    if (!Array.isArray(items) || items.length === 0) return '<small>—</small>';
    return '<ul class="order-items-list">' + items.map(i =>
        `<li>${escapeHtml((i && i.name) || 'Mahsulot')} × ${Number(i && i.quantity) || 0}</li>`
    ).join('') + '</ul>';
}

// Barcha buyurtmalarni API dan olib admin jadvalida chizadi.
// Kirish: yo'q (/orders). Chiqish: yo'q; buyurtmalar bloki yangilanadi.
async function loadAllOrders() {
    const box = document.getElementById('orders-admin-box');
    try {
        const orders = await apiFetch('/orders');
        if (orders.length === 0) {
            box.innerHTML = '<p>Buyurtmalar yo\'q.</p>';
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>№</th><th>Mijoz</th><th>Telefon</th><th>Manzil</th><th>Mahsulotlar</th><th>Summa</th><th>Holati</th></tr>
                ${orders.map(o => `
                    <tr>
                        <td>${o.id}</td>
                        <td>${escapeHtml(o.full_name)}<br><small>${escapeHtml(o.email)}</small></td>
                        <td>${escapeHtml(o.phone || '—')}</td>
                        <td>${escapeHtml(o.address || '—')}</td>
                        <td>${orderItemsHtml(o.items)}</td>
                        <td>${Number(o.total_price).toLocaleString()} so'm</td>
                        <td>
                            <select aria-label="Buyurtma holati" onchange="changeStatus(${o.id}, this.value)">
                                ${statusOptions.map(s => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${escapeHtml(orderStatusLabel(s))}</option>`).join('')}
                            </select>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Buyurtma holatini o'zgartiradi (PUT /orders/:id/status); xatoda ogohlantirish chiqadi.
// Kirish: orderId (buyurtma raqami), status (yangi holat). Chiqish: yo'q.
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
            <div class="table-scroll"><table>
                <tr><th>Ism</th><th>Email</th><th>Sana</th><th></th></tr>
                ${list.map(r => `
                    <tr>
                        <td>${escapeHtml(r.full_name)}</td>
                        <td>${escapeHtml(r.email)}</td>
                        <td>${new Date(r.created_at).toLocaleDateString()}</td>
                        <td>
                            <button onclick="decideSeller(${r.id}, 'approve')">Tasdiqlash</button>
                            <button class="btn-danger" onclick="decideSeller(${r.id}, 'reject')">Rad etish</button>
                            <button type="button" class="btn-temp-pass" data-id="${Number(r.id)}">Vaqtinchalik parol</button>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Sotuvchi arizasini tasdiqlaydi yoki rad etadi (avval tasdiq so'raydi).
// Kirish: id (foydalanuvchi raqami), action ('approve' yoki 'reject'). Chiqish: yo'q; ro'yxat yangilanadi.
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

// Sotuvchilar ro'yxatini (rad etilganlar ham, /auth/sellers hammasini qaytaradi) API dan olib chizadi.
// Kirish: yo'q (/auth/sellers). Chiqish: yo'q; ro'yxat yangilanadi.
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
                            <button type="button" class="btn-temp-pass" data-id="${Number(s.id)}">Vaqtinchalik parol</button>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Sotuvchilik huquqini bekor qiladi (mahsulotlari saqlanib qoladi), avval tasdiq so'raydi.
// Kirish: id (foydalanuvchi raqami). Chiqish: yo'q; ro'yxat yangilanadi.
async function revokeSeller(id) {
    if (!(await UI.confirm("Sotuvchilikni bekor qilasizmi? Mahsulotlari saqlanadi.", { danger: true }))) return;
    try {
        await apiFetch(`/auth/sellers/${id}/revoke`, { method: 'PUT' });
        loadSellers();
    } catch (e) {
        await UI.alert(e.message);
    }
}

// Sotuvchi arizasini qayta ko'rib chiqishga qaytaradi.
// Kirish: id (foydalanuvchi raqami). Chiqish: yo'q; ro'yxat yangilanadi.
async function reconsiderSeller(id) {
    try {
        await apiFetch(`/auth/sellers/${id}/reconsider`, { method: 'PUT' });
        loadSellers();
        loadSellerRequests();
    } catch (e) {
        await UI.alert(e.message);
    }
}

// ---- Vaqtinchalik parol (WP-5f) ----
// Parol faqat bir marta ko'rsatiladi (serverda faqat hash saqlanadi).
// UI.confirm: "Nusxalash" = OK tugmasi, "Yopish" = bekor qilish.
async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // Eski brauzer yoki HTTP: vaqtincha textarea orqali nusxalash
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        ta.remove();
        return ok;
    }
}

// Yangi vaqtinchalik parolni bir marta ko'rsatadi va nusxalashni taklif qiladi (qayta ko'rsatilmaydi).
// Kirish: password (matn). Chiqish: yo'q; nusxalanmasa ogohlantirish chiqadi.
async function showTempPassword(password) {
    let copied = false;
    for (;;) {
        const text = `Vaqtinchalik parol:\n\n${password}\n\nParol 24 soat amal qiladi. Uni foydalanuvchiga faqat shaxsan (yopiq kanal orqali) bering. Bu parol qayta ko'rsatilmaydi.`;
        const copyNow = await UI.confirm(text, { title: 'Vaqtinchalik parol', okText: 'Nusxalash', cancelText: 'Yopish' });
        if (copyNow) {
            copied = await copyText(password);
            UI.toast(copied ? 'Parol nusxalandi' : "Nusxalab bo'lmadi, parolni qo'lda ko'chiring", { type: copied ? 'success' : 'error' });
            continue;
        }
        if (copied) return;
        // Nusxalanmagan holda yopilsa, parol yo'qolishi mumkin: bir marta so'raymiz
        const really = await UI.confirm("Parol nusxalanmadi va qayta ko'rsatilmaydi. Baribir yopasizmi?", { title: 'Parolni yo\'qotmang', okText: 'Yopish', cancelText: 'Parolga qaytish', danger: true });
        if (really) return;
    }
}

// Foydalanuvchiga yangi vaqtinchalik parol beradi (avval tasdiq so'raydi) va uni ko'rsatadi.
// Kirish: id (foydalanuvchi raqami), btn (tugma, vaqtincha o'chiriladi). Chiqish: yo'q.
async function issueTempPassword(id, btn) {
    if (!(await UI.confirm("Bu foydalanuvchining eski paroli o'chiriladi va yangi vaqtinchalik parol beriladi. Davom etasizmi?", { title: 'Vaqtinchalik parol', danger: true }))) return;
    if (btn) btn.disabled = true;
    try {
        const data = await apiFetch(`/auth/users/${id}/temp-password`, { method: 'POST' });
        if (data && data.temp_password) await showTempPassword(data.temp_password);
    } catch (e) {
        await UI.alert(e.message);
    } finally {
        if (btn && document.contains(btn)) btn.disabled = false;
    }
}

// Ikkala jadvaldagi tugmalar uchun bitta tinglovchi
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-temp-pass');
    if (btn) issueTempPassword(Number(btn.dataset.id), btn);
});

// ---- Parol so'rovlari ----
async function loadResetRequests() {
    const box = document.getElementById('reset-requests-box');
    try {
        const list = await apiFetch('/auth/reset-requests');
        if (!Array.isArray(list) || list.length === 0) {
            box.innerHTML = "<p>Yangi parol so'rovlari yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Email</th><th>Ism</th><th>Sana</th><th></th></tr>
                ${list.map(r => `
                    <tr>
                        <td>${escapeHtml(r.email)}</td>
                        <td>${escapeHtml(r.full_name || '—')}</td>
                        <td>${escapeHtml(r.created_at ? new Date(r.created_at).toLocaleString() : '—')}</td>
                        <td class="row-actions">
                            ${r.user_id
                                ? `<button type="button" class="btn-temp-pass" data-id="${Number(r.user_id)}">Vaqtinchalik parol</button>`
                                : '<small>Foydalanuvchi topilmadi</small>'}
                            <button type="button" class="btn-reset-done" data-id="${Number(r.id)}">Yopish</button>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Parol tiklash so'rovini bajarilgan deb belgilaydi va ro'yxatni yangilaydi.
// Kirish: id (so'rov raqami), btn (tugma). Chiqish: yo'q.
async function closeResetRequest(id, btn) {
    if (btn) btn.disabled = true;
    try {
        await apiFetch(`/auth/reset-requests/${id}/done`, { method: 'PUT' });
        loadResetRequests();
    } catch (e) {
        if (btn) btn.disabled = false;
        await UI.alert(e.message);
    }
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-reset-done');
    if (btn) closeResetRequest(Number(btn.dataset.id), btn);
});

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

// Mahsulotni admin paneldan o'chiradi (avval tasdiq so'raydi) va ro'yxatni yangilaydi.
// Kirish: id (mahsulot raqami). Chiqish: yo'q.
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

// ---- Kategoriyalar: ro'yxat, tahrirlash, o'chirish (WP-8) ----
async function loadCategories() {
    const box = document.getElementById('categories-box');
    try {
        const list = await apiFetch('/categories');
        fillProductCategorySelect(list); // mahsulot formasi ham yangilansin
        if (list.length === 0) {
            box.innerHTML = "<p>Kategoriyalar yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Nomi</th><th></th></tr>
                ${list.map(c => `
                    <tr data-cat-id="${Number(c.id)}">
                        <td class="cat-name">${escapeHtml(c.name)}</td>
                        <td class="row-actions">
                            <button type="button" class="btn-edit" onclick="startEditCategory(${Number(c.id)})">Tahrirlash</button>
                            <button type="button" class="btn-danger" onclick="deleteCategory(${Number(c.id)})">O'chirish</button>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Kategoriya qatorini tahrirlash rejimiga o'tkazadi: nom o'rniga matn maydoni va tugmalar chiqadi.
// Kirish: id (kategoriya raqami). Chiqish: yo'q; qator DOM da yangilanadi.
function startEditCategory(id) {
    const row = document.querySelector(`#categories-box tr[data-cat-id="${id}"]`);
    if (!row) return;
    const cell = row.querySelector('.cat-name');
    const current = cell.textContent;
    cell.textContent = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 100;
    input.value = current;
    input.className = 'cat-edit-input';
    input.setAttribute('aria-label', 'Kategoriya nomi');
    cell.appendChild(input);
    const actions = row.querySelector('.row-actions');
    actions.innerHTML = '';
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = 'Saqlash';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn-cancel';
    cancel.textContent = 'Bekor qilish';
    actions.append(save, cancel);
    save.addEventListener('click', () => saveCategory(id, input.value));
    cancel.addEventListener('click', loadCategories);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveCategory(id, input.value);
        if (e.key === 'Escape') loadCategories();
    });
    input.focus();
    input.select();
}

// Kategoriya nomini API orqali yangilaydi va natijani toast bilan xabar qiladi.
// Kirish: id (kategoriya raqami), name (yangi nom). Chiqish: yo'q.
async function saveCategory(id, name) {
    name = name.trim();
    if (!name) { UI.toast("Nom bo'sh bo'lmasligi kerak", { type: 'error' }); return; }
    try {
        await apiFetch(`/categories/${id}`, { method: 'PUT', body: { name } });
        UI.toast('Kategoriya yangilandi', { type: 'success' });
        loadCategories();
    } catch (e) {
        UI.toast(e.message, { type: 'error' });
    }
}

// Kategoriyani o'chiradi (avval tasdiq so'raydi) va natijani toast bilan xabar qiladi.
// Kirish: id (kategoriya raqami). Chiqish: yo'q.
async function deleteCategory(id) {
    if (!(await UI.confirm("Kategoriyani o'chirasizmi?", { danger: true }))) return;
    try {
        await apiFetch(`/categories/${id}`, { method: 'DELETE' });
        UI.toast("Kategoriya o'chirildi", { type: 'success' });
        loadCategories();
    } catch (e) {
        // 409: kategoriyada mahsulotlar bor
        UI.toast(e.message, { type: 'error' });
    }
}

// ---- Telefonda jadval kartochka bo'lib chiqishi uchun katakchalarga sarlavha yozuvini qo'yadi ----
// Kirish: root (qidiriladigan element). Chiqish: yo'q; har bir td ga data-label (mos th matni) qo'yiladi.
function addTableLabels(root) {
    root.querySelectorAll('.table-scroll > table').forEach(table => {
        const headRow = Array.from(table.rows).find(r => r.querySelector('th'));
        if (!headRow) return;
        const labels = Array.from(headRow.cells).map(th => th.textContent.trim());
        Array.from(table.rows).forEach(row => {
            if (row === headRow) return;
            Array.from(row.cells).forEach((td, i) => {
                if (labels[i] && td.getAttribute('data-label') !== labels[i]) td.setAttribute('data-label', labels[i]);
            });
        });
    });
}
// Jadvallar innerHTML bilan qayta chizilgani uchun o'zgarishni kuzatamiz (bitta joyda, har bir chizish funksiyasiga tegmasdan)
const adminMain = document.getElementById('main-content');
if (adminMain && 'MutationObserver' in window) {
    new MutationObserver(() => addTableLabels(adminMain)).observe(adminMain, { childList: true, subtree: true });
}

// ---- Tablar (T3) ----
const tabLoaders = {
    categories: loadCategories,
    requests: loadSellerRequests,
    resets: loadResetRequests,
    sellers: loadSellers,
    products: loadAdminProducts,
    orders: loadAllOrders
};
loadProductCategoryOptions();
const tabButtons = Array.from(document.querySelectorAll('.admin-tab'));

// Admin panelidagi tabni tanlaydi: panelni ko'rsatadi, aria holatini yangilaydi va shu tabning ma'lumotini yuklaydi.
// Kirish: name (tab nomi), focus (true bo'lsa tabga fokus beriladi). Chiqish: yo'q.
function selectTab(name, focus) {
    tabButtons.forEach(btn => {
        const active = btn.dataset.tab === name;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
        document.getElementById('panel-' + btn.dataset.tab).hidden = !active;
        if (active) {
            btn.scrollIntoView({ block: 'nearest', inline: 'center' });
            if (focus) btn.focus();
        }
    });
    if (tabLoaders[name]) tabLoaders[name]();
}

// Tablar qatorining chetlarida xira (fade) ko'rsatadi: qaysi tomonga aylantirish mumkin bo'lsa, o'sha tomonda.
// Kirish: yo'q. Chiqish: yo'q; .admin-tabs ga fade-l / fade-r klasslari qo'yiladi yoki olinadi.
const tabsBar = document.querySelector('.admin-tabs');
function updateTabFades() {
    if (!tabsBar) return;
    const max = tabsBar.scrollWidth - tabsBar.clientWidth;
    tabsBar.classList.toggle('fade-l', tabsBar.scrollLeft > 4);
    tabsBar.classList.toggle('fade-r', max - tabsBar.scrollLeft > 4);
}
if (tabsBar) {
    tabsBar.addEventListener('scroll', updateTabFades, { passive: true });
    window.addEventListener('resize', updateTabFades);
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
updateTabFades();
// ---- Foydalanuvchi qidirish: oddiy mijozlarga ham vaqtinchalik parol berish uchun ----
document.getElementById('user-search-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = document.getElementById('user-search-box');
    const q = document.getElementById('user-search-q').value.trim();
    box.innerHTML = '<p>Qidirilmoqda...</p>';
    try {
        const list = await apiFetch('/auth/users?q=' + encodeURIComponent(q));
        if (!list || list.length === 0) { box.innerHTML = '<p>Hech kim topilmadi.</p>'; return; }
        const roles = { customer: 'Mijoz', seller: 'Sotuvchi' };
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Ism</th><th>Email</th><th>Roli</th><th></th></tr>
                ${list.map(u => `
                    <tr>
                        <td>${escapeHtml(u.full_name)}</td>
                        <td>${escapeHtml(u.email)}</td>
                        <td>${escapeHtml(roles[u.role] || u.role)}</td>
                        <td class="row-actions"><button type="button" class="btn-temp-pass" data-id="${Number(u.id)}">Vaqtinchalik parol</button></td>
                    </tr>
                `).join('')}
            </table></div>`;
    } catch (err) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(err.message)}</p>`;
    }
});
