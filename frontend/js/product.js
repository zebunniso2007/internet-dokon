const params = new URLSearchParams(window.location.search);
const productId = params.get('id');
const box = document.getElementById('product-detail');

// Sahifa sarlavhasi va tavsifini yuklangan mahsulotdan qo'yadi (faqat matn sifatida, HTML emas)
function updateSeo(p) {
    const name = String(p.name || '').trim();
    document.title = `${name} — Sakura`;
    const raw = String(p.description || '').replace(/\s+/g, ' ').trim();
    const price = `${Number(p.price).toLocaleString()} so'm`;
    let desc = raw ? `${raw} Narxi: ${price}.` : `${name}. Narxi: ${price}. Sakura onlayn do'konida.`;
    if (desc.length > 160) desc = desc.slice(0, 157).trimEnd() + '...';
    const setMeta = (sel, value) => { const el = document.querySelector(sel); if (el) el.setAttribute('content', value); };
    setMeta('meta[name="description"]', desc);
    setMeta('meta[property="og:title"]', document.title);
    setMeta('meta[name="twitter:title"]', document.title);
    setMeta('meta[property="og:description"]', desc);
    setMeta('meta[name="twitter:description"]', desc);
    const url = `https://sakuramori.uz/product.html?id=${encodeURIComponent(productId)}`;
    setMeta('meta[property="og:url"]', url);
    const canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.setAttribute('href', url);
    if (/^https?:\/\//.test(p.image_url || '')) {
        setMeta('meta[property="og:image"]', p.image_url);
        setMeta('meta[name="twitter:image"]', p.image_url);
    }
}

// URL dagi ?id= bo'yicha mahsulotni API dan oladi va tafsilot kartasini chizadi.
// Kirish: yo'q (productId URL dan). Chiqish: yo'q; #product-detail to'ldiriladi.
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
        updateSeo(p);
        box.innerHTML = `
            <div class="product-detail">
                <img class="product-detail-img" src="${escapeHtml(imgSrc(p.image_url) || placeholderImg(400))}" alt="${escapeHtml(p.name)}" width="600" height="600" decoding="async">
                <div class="product-detail-info">
                    <h1>${escapeHtml(p.name)}</h1>
                    <p class="product-seller">Sotuvchi: <strong>${escapeHtml(p.seller_name || 'Sakura')}</strong></p>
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

// Tanlangan miqdorni tekshirib, mahsulotni savatga qo'shadi; kirilmagan bo'lsa login sahifasiga o'tkazadi.
// Kirish: yo'q (#qty maydoni). Chiqish: yo'q; #msg da natija xabari chiqadi.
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
