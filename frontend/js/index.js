let currentProducts = [];

function renderGrid(products) {
    const grid = document.getElementById('product-grid');
    if (products.length === 0) {
        grid.innerHTML = '<p>Mahsulot topilmadi.</p>';
        return;
    }
    grid.innerHTML = products.map(p => `
        <div class="card">
            <img src="${p.image_url || 'https://via.placeholder.com/220x160?text=Rasm'}" alt="${p.name}">
            <div class="card-body">
                <h3>${p.name}</h3>
                <div class="price">${Number(p.price).toLocaleString()} so'm</div>
                <a class="btn" href="product.html?id=${p.id}">Ko'rish</a>
            </div>
        </div>
    `).join('');
}

async function loadCategories() {
    const select = document.getElementById('category-filter');
    try {
        const categories = await apiFetch('/categories');
        categories.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            select.appendChild(opt);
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