const user = getUser();
if (!user || (user.role !== 'seller' && user.role !== 'admin')) {
    document.querySelector('.container').innerHTML = '<p>Bu sahifa faqat sotuvchilar uchun.</p>';
    throw new Error('Not seller');
}

// Mahsulot formasidagi kategoriya ro'yxatini API dan to'ldiradi.
// Kirish: yo'q (/categories). Chiqish: yo'q; #s_category ga variantlar qo'shiladi.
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

// Tahrirlash rejimi: null bo'lsa yangi mahsulot, aks holda tahrirlanayotgan mahsulot id si
let editingId = null;
let myProducts = [];

// Mahsulot formasini yangi qo'shish yoki tahrirlash rejimiga o'tkazadi va maydonlarni to'ldiradi.
// Kirish: product (mahsulot obyekti) yoki null (yangi mahsulot). Chiqish: yo'q.
function setEditMode(product) {
    document.getElementById('s-msg').textContent = '';
    if (!product) {
        editingId = null;
        document.getElementById('seller-form').reset();
        document.getElementById('form-title').textContent = "Yangi mahsulot qo'shish";
        document.getElementById('s-submit').textContent = "Qo'shish";
        document.getElementById('s-cancel').hidden = true;
        return;
    }
    editingId = product.id;
    // Qiymatlar .value orqali qo'yiladi (HTML ga emas)
    document.getElementById('s_name').value = product.name || '';
    document.getElementById('s_description').value = product.description || '';
    document.getElementById('s_price').value = product.price;
    document.getElementById('s_stock').value = product.stock_qty;
    // Kategoriyalar hali yuklanmagan bo'lsa ham qiymat yo'qolmasligi uchun vaqtincha option qo'shiladi
    const catSelect = document.getElementById('s_category');
    if (product.category_id && ![...catSelect.options].some(o => o.value === String(product.category_id))) {
        const opt = document.createElement('option');
        opt.value = product.category_id;
        opt.textContent = `Kategoriya #${product.category_id}`;
        catSelect.appendChild(opt);
    }
    catSelect.value = product.category_id || '';
    document.getElementById('s_image').value = product.image_url || '';
    document.getElementById('s_image').dispatchEvent(new Event('input')); // oldindan ko'rishni yangilaydi
    document.getElementById('form-title').textContent = 'Mahsulotni tahrirlash';
    document.getElementById('s-submit').textContent = 'Saqlash';
    document.getElementById('s-cancel').hidden = false;
    document.getElementById('seller-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

setupImageUpload({ file: 's_image_file', url: 's_image', preview: 's_image_preview' });
document.getElementById('s-cancel').addEventListener('click', () => setEditMode(null));

// Forma qoidalari (backend validateProduct bilan bir xil).
// Birinchi topilgan xatoni { id, text } ko'rinishida qaytaradi, xato bo'lmasa null.
function validateSellerForm() {
    const name = document.getElementById('s_name').value.trim();
    const description = document.getElementById('s_description').value.trim();
    const priceRaw = document.getElementById('s_price').value.trim();
    const price = Number(priceRaw);
    const category = document.getElementById('s_category').value;
    const image = document.getElementById('s_image').value.trim();
    if (name.length < 3) return { id: 's_name', text: 'Mahsulot nomi kamida 3 belgidan iborat bo\'lishi kerak' };
    if (description.length < 10) return { id: 's_description', text: 'Tavsif kamida 10 belgidan iborat bo\'lishi kerak' };
    if (!priceRaw || !Number.isFinite(price)) return { id: 's_price', text: 'Narxni kiriting' };
    if (!Number.isInteger(price)) return { id: 's_price', text: 'Narx butun son bo\'lishi kerak (tiyin kiritilmaydi)' };
    if (price < 1000) return { id: 's_price', text: 'Narx kamida 1000 so\'m bo\'lishi kerak' };
    if (!category) return { id: 's_category', text: 'Kategoriyani tanlang' };
    // Rasm majburiyligi faqat yangi mahsulotga tegadi; tahrirlashda bo'sh qoldirilsa eski rasm saqlanadi (backend)
    if (!image && editingId === null) return { id: 's_image', text: 'Mahsulot rasmi majburiy (rasm yuklang yoki https:// havola kiriting)' };
    if (image && !/^https:\/\//i.test(image) && !/^\/uploads\/[0-9a-f]{32}\.(jpg|png|webp)$/.test(image) && !/^\/assets\/demo\/[a-z0-9][a-z0-9-]*\.(jpg|png|webp)$/.test(image)) {
        return { id: 's_image', text: 'Rasm manzili https:// bilan boshlanishi yoki yuklangan rasm bo\'lishi kerak' };
    }
    return null;
}

document.getElementById('seller-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('s-msg');
    const problem = validateSellerForm();
    if (problem) {
        msg.style.color = 'red';
        msg.textContent = problem.text;
        document.getElementById(problem.id).focus();
        return;
    }
    const wasEditing = editingId !== null;
    try {
        await apiFetch(wasEditing ? `/products/${editingId}` : '/products', {
            method: wasEditing ? 'PUT' : 'POST',
            body: {
                name: document.getElementById('s_name').value.trim(),
                description: document.getElementById('s_description').value.trim(),
                price: Number(document.getElementById('s_price').value),
                stock_qty: Number(document.getElementById('s_stock').value) || 0,
                category_id: Number(document.getElementById('s_category').value) || null,
                image_url: document.getElementById('s_image').value.trim()
            }
        });
        setEditMode(null); // formani tozalaydi, yangi-mahsulot rejimiga qaytaradi
        msg.style.color = 'green';
        msg.textContent = wasEditing ? 'Mahsulot yangilandi ✓' : "Mahsulot qo'shildi ✓";
        loadMyProducts();
    } catch (err) {
        msg.style.color = 'red';
        msg.textContent = err.message;
    }
});

// Sotuvchining o'z mahsulotlarini API dan olib jadvalda chizadi.
// Kirish: yo'q (/products/mine). Chiqish: yo'q; myProducts va jadval yangilanadi.
async function loadMyProducts() {
    const box = document.getElementById('my-products-box');
    try {
        const products = await apiFetch('/products/mine');
        myProducts = products;
        if (products.length === 0) {
            box.innerHTML = "<p>Hali mahsulot qo'shmagansiz.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Nomi</th><th>Narxi</th><th>Omborda</th><th></th></tr>
                ${products.map(p => `
                    <tr>
                        <td>${escapeHtml(p.name)}</td>
                        <td>${Number(p.price).toLocaleString()} so'm</td>
                        <td>${p.stock_qty}</td>
                        <td class="row-actions">
                            <button type="button" class="btn-edit" data-id="${Number(p.id)}">Tahrirlash</button>
                            <button class="btn-danger" onclick="deleteProduct(${Number(p.id)})">O'chirish</button>
                        </td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

// Tahrirlash tugmasi: id data-atribut orqali olinadi, ma'lumot keshdan topiladi
document.getElementById('my-products-box').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-edit');
    if (!btn) return;
    const product = myProducts.find(p => p.id === Number(btn.dataset.id));
    if (product) setEditMode(product);
});

// Mahsulotni o'chiradi (avval tasdiq so'raydi); tahrirlanayotgan bo'lsa formani tozalaydi.
// Kirish: id (mahsulot raqami). Chiqish: yo'q; xatoda ogohlantirish chiqadi.
async function deleteProduct(id) {
    if (!(await UI.confirm("Haqiqatan ham shu mahsulotni o'chirmoqchimisiz?", { title: "Mahsulotni o'chirish", danger: true }))) return;
    try {
        await apiFetch(`/products/${id}`, { method: 'DELETE' });
        if (editingId === id) setEditMode(null);
        loadMyProducts();
    } catch (e) {
        // Masalan 409: "Bu mahsulot buyurtmalarda mavjud, o'chirib bo'lmaydi..."
        await UI.alert(e.message);
    }
}

// ===== T2: sotuvchi mahsulotlari bo'yicha buyurtmalar =====
async function loadSellerOrders() {
    const box = document.getElementById('seller-orders-box');
    try {
        const rows = await apiFetch('/orders/seller');
        if (rows.length === 0) {
            box.innerHTML = "<p>Hali mahsulotlaringiz bo'yicha buyurtma yo'q.</p>";
            return;
        }
        box.innerHTML = `
            <div class="table-scroll"><table>
                <tr><th>Buyurtma №</th><th>Sana</th><th>Mahsulot</th><th>Mijoz</th><th>Telefon</th><th>Manzil</th><th>Soni</th><th>Narxi</th><th>Holati</th></tr>
                ${rows.map(r => `
                    <tr>
                        <td>${r.order_id}</td>
                        <td>${new Date(r.created_at).toLocaleString()}</td>
                        <td>${escapeHtml(r.product_name)}</td>
                        <td>${escapeHtml(r.customer_name)}</td>
                        <td>${escapeHtml(r.phone || '—')}</td>
                        <td>${escapeHtml(r.address || '—')}</td>
                        <td>${r.quantity}</td>
                        <td>${Number(r.price).toLocaleString()} so'm</td>
                        <td>${escapeHtml(orderStatusLabel(r.status))}</td>
                    </tr>
                `).join('')}
            </table></div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

loadCategories();
loadMyProducts();
loadSellerOrders();