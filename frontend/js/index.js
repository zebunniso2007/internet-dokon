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
                <img src="${p.image_url || 'https://via.placeholder.com/220x220?text=Rasm'}" alt="${p.name}" loading="lazy">
            </div>
            <div class="card-content">
                <h3 class="card-title">${p.name}</h3>
                <div class="card-price">${Number(p.price).toLocaleString()} so'm</div>
                <a class="btn" href="product.html?id=${p.id}" style="display: block; margin-top: 10px; text-align: center; text-decoration: none;">Ko'rish</a>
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
            circle.onclick = (e) => {
                const select = document.getElementById('category-filter');
                select.value = c.id;
                select.dispatchEvent(new Event('change'));

                document.querySelectorAll('.category-circle .category-img').forEach(img => img.style.borderColor = 'transparent');
                circle.querySelector('.category-img').style.borderColor = 'var(--gold)';
            };

            circle.innerHTML = `
                <div class="category-img">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                </div>
                <span class="category-name">${c.name}</span>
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