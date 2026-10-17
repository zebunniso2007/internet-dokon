const params = new URLSearchParams(window.location.search);
const productId = params.get('id');
const box = document.getElementById('product-detail');

async function loadProduct() {
    try {
        const p = await apiFetch(`/products/${productId}`);
        box.innerHTML = `
            <div style="display:flex; gap:30px; margin-top:20px; flex-wrap:wrap;">
                <img src="${p.image_url || 'https://via.placeholder.com/300x300?text=Rasm'}"
                     style="width:300px; height:300px; object-fit:cover; border-radius:10px;">
                <div>
                    <h1>${p.name}</h1>
                    <p style="margin:12px 0; color:#555;">${p.description || ''}</p>
                    <div class="price" style="font-size:22px;">${Number(p.price).toLocaleString()} so'm</div>
                    <p style="margin:8px 0; color:#777;">Omborda: ${p.stock_qty} dona</p>
                    <label>Miqdor: <input id="qty" type="number" value="1" min="1" style="width:70px;"></label>
                    <br><br>
                    <button onclick="addToCart()">Savatga qo'shish</button>
                    <p id="msg" style="margin-top:10px;"></p>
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
