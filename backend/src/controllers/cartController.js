const { execute } = require('../config/db');

// GET /api/cart
async function getCart(req, res, next) {
    try {
        const rows = await execute(
            `SELECT c.id, c.product_id, p.name, p.price, c.quantity, p.stock_qty,
                    (p.price * c.quantity) AS subtotal
             FROM cart_items c
             JOIN products p ON p.id = c.product_id
             WHERE c.user_id = ?`,
            [req.user.id]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// POST /api/cart { product_id, quantity }
async function addItem(req, res, next) {
    try {
        const productId = Number(req.body.product_id);
        // quantity berilmasa 1; berilsa butun son >= 1 bo'lishi shart
        const quantity = req.body.quantity === undefined || req.body.quantity === null
            ? 1
            : Number(req.body.quantity);
        if (!Number.isInteger(productId) || productId < 1) {
            return res.status(400).json({ message: 'product_id noto\'g\'ri' });
        }
        if (!Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({ message: 'Miqdor 1 yoki undan katta butun son bo\'lishi kerak' });
        }

        // Izoh: bu yerda qulf (FOR UPDATE) ishlatilmaydi. Savat ombordan narsa olmaydi;
        // haqiqiy himoya createOrder dagi tranzaksiyada (u yerda ombor qayta tekshiriladi).
        const products = await execute('SELECT stock_qty FROM products WHERE id = ?', [productId]);
        if (products.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        const stock = Number(products[0].stock_qty) || 0;
        if (stock <= 0) {
            return res.status(400).json({ message: 'Bu mahsulot omborda tugagan' });
        }

        const existing = await execute(
            'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ?',
            [req.user.id, productId]
        );
        const inCart = existing.length > 0 ? existing[0].quantity : 0;
        if (inCart + quantity > stock) {
            return res.status(400).json({ message: `Omborda faqat ${stock} dona bor, savatingizda ${inCart} dona` });
        }

        if (existing.length > 0) {
            await execute('UPDATE cart_items SET quantity = ? WHERE id = ?', [inCart + quantity, existing[0].id]);
        } else {
            await execute(
                'INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)',
                [req.user.id, productId, quantity]
            );
        }
        res.status(201).json({ message: 'Savatga qo\'shildi' });
    } catch (err) {
        next(err);
    }
}

// DELETE /api/cart/:id
async function removeItem(req, res, next) {
    try {
        await execute('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        res.json({ message: 'Savatdan o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getCart, addItem, removeItem };
