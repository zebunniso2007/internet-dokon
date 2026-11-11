const params = new URLSearchParams(window.location.search);
const productId = params.get('id');
const box = document.getElementById('product-detail');

async function loadProduct() {
    try {
        const p = await apiFetch(`/products/${productId}`);
        box.innerHTML = `
            <div class="product-detail">
                <img class="product-detail-img" src="${escapeHtml(p.image_url || 'https://via.placeholder.com/400x400?text=Rasm')}" alt="${escapeHtml(p.name)}">
                <div class="product-detail-info">
                    <h1>${escapeHtml(p.name)}</h1>
                    <p class="product-desc">${escapeHtml(p.description)}</p>
                    <div class="product-price">${Number(p.price).toLocaleString()} so'm</div>
                    <p class="product-stock">Omborda: ${p.stock_qty} dona</p>
                    <div class="qty-row">
                        <label for="qty">Miqdor</label>
                        <input id="qty" type="number" value="1" min="1">
                    </div>
                    <button onclick="addToCart()">Savatga qo'shish</button>
                    <p id="msg"></p>
                </div>
            </div>
        `;
    } catch (e) {
        box.innerHTML = `<p>Xatolik: ${e.message}</p>`;
    }
}

async function addToCart() {
    const msg = document.getElementById('msg');
    if (!getToken()) {
        window.location.href = 'login.html';
        return;
    }
    const quantity = Number(document.getElementById('qty').value) || 1;
    try {
        await apiFetch('/cart', { method: 'POST', body: { product_id: Number(productId), quantity } });
        msg.textContent = 'Savatga qo\'shildi ✓';
        msg.style.color = 'green';
        updateCartCount();
    } catch (e) {
        msg.textContent = e.message;
        msg.style.color = 'red';
    }
}

loadProduct();
