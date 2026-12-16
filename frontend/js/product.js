const params = new URLSearchParams(window.location.search);
const productId = params.get('id');
const box = document.getElementById('product-detail');

async function loadProduct() {
    // ?id= faqat raqam bo'lishi kerak (boshqa yo'llarga murojaat qilinmasin)
    if (!/^\d+$/.test(productId || '')) {
        box.innerHTML = '<p>Mahsulot topilmadi</p>';
        return;
    }
    box.innerHTML = '<p class="state-msg">Yuklanmoqda...</p>';
    try {
        const p = await apiFetch(`/products/${productId}`);
        // Ombor: 0 bo'lsa "Omborda yo'q", tugma o'chiriladi; miqdor ombordan oshmasin
        const stock = Math.max(0, Number(p.stock_qty) || 0);
        const soldOut = stock === 0;
        box.innerHTML = `
            <div class="product-detail">
                <img class="product-detail-img" src="${escapeHtml(imgSrc(p.image_url) || placeholderImg(400))}" alt="${escapeHtml(p.name)}">
                <div class="product-detail-info">
                    <h1>${escapeHtml(p.name)}</h1>
                    <p class="product-seller">Sotuvchi: <strong>${escapeHtml(p.seller_name || 'Sakuramori')}</strong></p>
                    <p class="product-desc">${escapeHtml(p.description)}</p>
                    <div class="product-price">${Number(p.price).toLocaleString()} so'm</div>
                    ${soldOut
                        ? '<p class="product-stock sold-out">Omborda yo\'q</p>'
                        : `<p class="product-stock">Omborda: ${stock} dona</p>`}
                    <div class="qty-row">
                        <label for="qty">Miqdor</label>
                        <input id="qty" type="number" value="1" min="1" max="${stock}" step="1"${soldOut ? ' disabled' : ''}>
                    </div>
                    <button id="add-to-cart-btn" onclick="addToCart()"${soldOut ? ' disabled' : ''}>Savatga qo'shish</button>
                    <p id="msg"></p>
                </div>
            </div>
        `;
    } catch (e) {
        box.innerHTML = `<p class="state-msg error">Xatolik: ${escapeHtml(e.message)}</p>`;
    }
}

async function addToCart() {
    const msg = document.getElementById('msg');
    if (!getToken()) {
        window.location.href = 'login.html';
        return;
    }
    const qtyInput = document.getElementById('qty');
    const quantity = Number(qtyInput.value);
    const max = Number(qtyInput.max) || 0;
    if (!Number.isInteger(quantity) || quantity < 1) {
        msg.textContent = 'Miqdor 1 yoki undan katta butun son bo\'lishi kerak';
        msg.style.color = 'red';
        return;
    }
    if (quantity > max) {
        msg.textContent = `Omborda faqat ${max} dona bor`;
        msg.style.color = 'red';
        return;
    }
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
