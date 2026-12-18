// Sahifalash holati
const PAGE_LIMIT = 12;
let currentPage = 1;
let loadSeq = 0; // eski so'rov javobi yangisini bosib ketmasligi uchun
let searchTimer = null;

// Bitta mahsulot kartasining HTML matnini yasaydi (rasm, nom, narx; ombor 0 bo'lsa 'Tugagan' belgisi bilan).
// Kirish: p (mahsulot obyekti). Chiqish: kartaning HTML matni (matn).
function cardHtml(p) {
    // Ombor 0 bo'lsa kartada "Tugagan" belgisi
    const soldOut = (Number(p.stock_qty) || 0) <= 0;
    return `
        <div class="card reveal${soldOut ? ' is-sold-out' : ''}">
            <div class="card-img-wrapper">
                <img src="${escapeHtml(imgSrc(p.image_url) || placeholderImg(220))}" alt="${escapeHtml(p.name)}" width="400" height="400" loading="lazy" decoding="async">
                ${soldOut ? '<span class="sold-out sold-out-badge">Tugagan</span>' : ''}
            </div>
            <div class="card-content">
                <h3 class="card-title">${escapeHtml(p.name)}</h3>
                <div class="card-price">${Number(p.price).toLocaleString()} so'm</div>
                <a class="btn card-btn" href="product.html?id=${p.id}" aria-label="${escapeHtml(p.name)}: ko'rish">Ko'rish</a>
            </div>
        </div>
    `;
}

// Yuklanish paytida ko'rsatiladigan skelet kartalar (shimmer faqat transform bilan)
function skeletonHtml(n = 6) {
    const one = `
        <div class="card skeleton-card" aria-hidden="true">
            <div class="sk sk-img"></div>
            <div class="sk sk-line"></div>
            <div class="sk sk-line short"></div>
            <div class="sk sk-btn"></div>
        </div>`;
    return one.repeat(n);
}

// Kategoriya chiplari klaviatura bilan ham ishlashi uchun
function makeChipAccessible(el) {
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
    });
}

// Ro'yxatni noldan chizadi (append=false) yoki oxiriga qo'shadi (append=true)
function renderGrid(products, append = false) {
    const grid = document.getElementById('product-grid');
    if (!append && products.length === 0) {
        grid.innerHTML = '<p class="state-msg">Mahsulot topilmadi.</p>';
        return;
    }
    const html = products.map(cardHtml).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html);
    else grid.innerHTML = html;
    if (window.Brand && window.Brand.reveal) window.Brand.reveal(grid);
}

// Kategoriyalarni API dan oladi va filtr tanlovi hamda kategoriya doiralariga qo'shadi.
// Kirish: yo'q (API /categories). Chiqish: yo'q, DOM yangilanadi.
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
            makeChipAccessible(circle);
            container.appendChild(circle);
        });
    } catch (e) { console.error(e); }

    select.addEventListener('change', () => {
        document.getElementById('search-input').value = '';
        loadProducts(false);
    });
}

// Joriy filtrlardan so'rov manzilini yasaydi
function buildProductsUrl(page) {
    const params = new URLSearchParams();
    const categoryId = document.getElementById('category-filter').value;
    const term = document.getElementById('search-input').value.trim();
    const sort = document.getElementById('sort-select').value;
    if (categoryId) params.set('category_id', categoryId);
    if (term) params.set('q', term);
    params.set('sort', sort);
    params.set('page', page);
    params.set('limit', PAGE_LIMIT);
    return `/products?${params.toString()}`;
}

// append=false: 1-sahifadan boshlaydi; append=true: keyingi sahifani oxiriga qo'shadi
async function loadProducts(append = false) {
    clearTimeout(searchTimer); // kutayotgan qidiruv taymeri ortiqcha qayta yuklamasin
    const grid = document.getElementById('product-grid');
    const moreBtn = document.getElementById('load-more');
    const seq = ++loadSeq;
    const page = append ? currentPage + 1 : 1;
    if (append) {
        moreBtn.disabled = true;
        moreBtn.textContent = 'Yuklanmoqda...';
    } else {
        moreBtn.hidden = true;
        grid.setAttribute('aria-busy', 'true');
        grid.innerHTML = skeletonHtml(PAGE_LIMIT / 2);
    }
    try {
        const data = await apiFetch(buildProductsUrl(page));
        if (seq !== loadSeq) return;
        currentPage = data.page;
        renderGrid(data.items, append);
        moreBtn.hidden = !data.has_more;
    } catch (e) {
        if (seq !== loadSeq) return;
        if (append) {
            // Sahifani pastga aylantirganda chiqadi: modal emas, bloklamaydigan toast
            UI.toast('Xatolik: ' + e.message, { type: 'error' });
        } else {
            grid.innerHTML = `<p class="state-msg error">Xatolik: ${escapeHtml(e.message)}</p>`;
        }
    } finally {
        if (seq === loadSeq) {
            grid.removeAttribute('aria-busy');
            moreBtn.disabled = false;
            moreBtn.textContent = 'Yana yuklash';
        }
    }
}

// Qidiruv: yozishdan to'xtagach (300 ms) 1-sahifadan qayta yuklanadi
document.getElementById('search-input').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadProducts(false), 300);
});

document.getElementById('sort-select').addEventListener('change', () => loadProducts(false));
document.getElementById('load-more').addEventListener('click', () => loadProducts(true));

document.querySelectorAll('.category-circle').forEach(makeChipAccessible);
loadCategories();
loadProducts();

// ---- "Sotuvchi bo'ling" bloki: foydalanuvchi holatiga qarab o'zgaradi ----
// Tugma faqat ARIZA yuboradi. Rolni faqat admin o'zgartira oladi (server tekshiradi).
function renderSellerCta() {
    const box = document.getElementById('seller-cta');
    const desc = document.getElementById('seller-cta-desc');
    const action = document.getElementById('seller-cta-action');
    const user = getUser();
    // Tepadagi "Sotuvchi bo'lishni xohlaysizmi?" qatori faqat mehmon va oddiy xaridorga (ariza yubormagan) ko'rinadi.
    // Admin, sotuvchi va ariza kutayotgan/rad etilganlarga kerak emas.
    const banner = document.querySelector('.top-announcement');
    if (banner) {
        banner.hidden = !!user && !(user.role === 'customer' && (!user.seller_status || user.seller_status === 'none'));
    }
    if (!box) return;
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
