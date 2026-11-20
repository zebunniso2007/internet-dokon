let currentProducts = [];

function renderGrid(products) {
    const grid = document.getElementById('product-grid');
    if (products.length === 0) {
        grid.innerHTML = '<p>Mahsulot topilmadi.</p>';
        return;
    }
    grid.innerHTML = products.map(p => `
        <div class="card">
            <div class="card-img-wrapper">
                <img src="${escapeHtml(p.image_url || 'https://via.placeholder.com/220x220?text=Rasm')}" alt="${escapeHtml(p.name)}" loading="lazy">
            </div>
            <div class="card-content">
                <h3 class="card-title">${escapeHtml(p.name)}</h3>
                <div class="card-price">${Number(p.price).toLocaleString()} so'm</div>
                <a class="btn" href="product.html?id=${p.id}" style="display: block; margin-top: 10px;">Ko'rish</a>
            </div>
        </div>
    `).join('');
}

async function loadCategories() {
    const select = document.getElementById('category-filter');
    const container = document.getElementById('category-filter-container');
    try {
        const categories = await apiFetch('/categories');
        categories.forEach(c => {
            // Select ga qo'shish (mavjud mantiq uchun)
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            select.appendChild(opt);

            // Vizual doiralarga qo'shish
            const circle = document.createElement('div');
            circle.className = 'category-circle';
            circle.onclick = () => {
                const select = document.getElementById('category-filter');
                select.value = c.id;
                select.dispatchEvent(new Event('change'));
                document.querySelectorAll('.category-circle').forEach(el => el.classList.remove('active'));
                circle.classList.add('active');
            };

            circle.innerHTML = `
                <div class="category-img">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                </div>
                <span class="category-name">${escapeHtml(c.name)}</span>
            `;
            container.appendChild(circle);
        });
    } catch (e) { console.error(e); }

    select.addEventListener('change', () => {
        document.getElementById('search-input').value = '';
        loadProducts(select.value);
    });
}

async function loadProducts(categoryId = '') {
    const grid = document.getElementById('product-grid');
    grid.innerHTML = '<p>Yuklanmoqda...</p>';
    try {
        const url = categoryId ? `/products?category_id=${categoryId}` : '/products';
        currentProducts = await apiFetch(url);
        renderGrid(currentProducts);
    } catch (e) {
        grid.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

document.getElementById('search-input').addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase().trim();
    const filtered = currentProducts.filter(p => p.name.toLowerCase().includes(term));
    renderGrid(filtered);
});

loadCategories();
loadProducts();

// ---- "Sotuvchi bo'ling" bloki: foydalanuvchi holatiga qarab o'zgaradi ----
// Tugma faqat ARIZA yuboradi. Rolni faqat admin o'zgartira oladi (server tekshiradi).
function renderSellerCta() {
    const box = document.getElementById('seller-cta');
    const desc = document.getElementById('seller-cta-desc');
    const action = document.getElementById('seller-cta-action');
    if (!box) return;
    const user = getUser();
    box.hidden = false;

    if (!user) {
        desc.textContent = "Mahsulotlaringizni shu sayt orqali soting. Avval ro'yxatdan o'ting, so'ng ariza yuborasiz.";
        action.innerHTML = '<a class="btn" href="register.html">Ro\'yxatdan o\'tish</a>';
    } else if (user.role === 'admin') {
        box.hidden = true;
    } else if (user.role === 'seller') {
        desc.textContent = "Siz sotuvchisiz. Mahsulotlaringizni boshqaring.";
        action.innerHTML = '<a class="btn" href="seller.html">Mahsulotlarim</a>';
    } else if (user.seller_status === 'pending') {
        desc.textContent = "Arizangiz yuborilgan, admin ko'rib chiqmoqda.";
        action.innerHTML = '<span class="cta-status">Ko\'rib chiqilmoqda</span>';
    } else if (user.seller_status === 'rejected') {
        desc.textContent = "Arizangiz rad etilgan. Savol bo'lsa, admin bilan bog'laning.";
        action.innerHTML = '<span class="cta-status">Ariza rad etilgan</span>';
    } else {
        desc.textContent = "Ariza yuboring. Admin tasdiqlagach mahsulot qo'sha olasiz.";
        action.innerHTML = '<button type="button" onclick="becomeSeller()">Ariza yuborish</button>';
    }
}
document.addEventListener('sessionchange', renderSellerCta);
renderSellerCta();
