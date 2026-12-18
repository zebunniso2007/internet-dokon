const { execute, withTransaction } = require('../config/db');
const { isLocalImageUrl, deleteLocalImage } = require('../config/uploads');
const { MAX_LIST_ROWS } = require('../config/limits');

// Saralash: ORDER BY ga faqat oq ro'yxatdagi literal qo'yiladi (foydalanuvchi qiymati emas)
const SORTS = {
    yangi: 'created_at DESC, id DESC',
    arzon: 'price ASC, id DESC',
    qimmat: 'price DESC, id DESC'
};
// Sotuvchi nomi: do'kon nomi, yo'q bo'lsa 'Sakura' (email yoki to'liq ism HECH QACHON chiqmaydi)
const SELLER_NAME_SQL = "COALESCE((SELECT NULLIF(u.shop_name, '') FROM users u WHERE u.id = products.seller_id), 'Sakura') AS seller_name";
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const MAX_PAGE = 1000; // offset ilmiy yozuvga (1e+24) aylanib ketmasligi va katta OFFSET sekinlashmasligi uchun
const MAX_Q_LENGTH = 100; // qidiruv matni uzunligi chegarasi

// Musbat butun son bo'lmasa standart qiymatga qaytadi
function toPositiveInt(value, fallback) {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) && n >= 1 ? n : fallback;
}

// Sahifalashsiz so'rovda qaytariladigan mahsulotlarning eng ko'p soni (eski sahifalar uchun)
const LEGACY_MAX_ROWS = 500;

// GET /api/products?category_id=1&q=olma&sort=arzon&page=1&limit=12
// page va limit YO'Q bo'lsa - to'liq massiv (eski sahifalar uchun);
// page yoki limit bo'lsa - { items, total, page, limit, has_more }
// Kirish: req.query (category_id, q, sort, page, limit). Chiqish: mahsulotlar massivi yoki { items, total, page, limit, has_more } obyekti.
async function getAll(req, res, next) {
    try {
        const { category_id, q } = req.query;
        const sortKey = typeof req.query.sort === 'string' && Object.hasOwn(SORTS, req.query.sort)
            ? req.query.sort : 'yangi';
        const orderBy = SORTS[sortKey];

        const params = [];
        const conds = [];
        if (category_id !== undefined && category_id !== '') {
            // ?category_id[a]=1 yoki ?category_id=1&category_id=2 kabi massiv/obyekt qiymatlar rad etiladi
            if (typeof category_id !== 'string' || !/^\d{1,10}$/.test(category_id)) {
                return res.status(400).json({ message: 'category_id musbat butun son bo\'lishi kerak' });
            }
            conds.push('category_id = ?');
            params.push(Number(category_id));
        }
        if (typeof q === 'string' && q.trim()) {
            // LIKE belgilarini (% _ \) oddiy matn sifatida qidiramiz
            const safe = q.trim().slice(0, MAX_Q_LENGTH).replace(/[\\%_]/g, ch => '\\' + ch);
            conds.push('name LIKE ?');
            params.push(`%${safe}%`);
        }
        const where = conds.length ? ' WHERE ' + conds.join(' AND ') : '';
        const base = `SELECT id, name, description, price, stock_qty, category_id, image_url, ${SELLER_NAME_SQL} FROM products` + where;

        if (req.query.page === undefined && req.query.limit === undefined) {
            // Eski format (massiv): butun jadvalni qaytarmaslik uchun yuqori chegara
            const rows = await execute(`${base} ORDER BY ${orderBy} LIMIT ${LEGACY_MAX_ROWS}`, params);
            return res.json(rows);
        }

        const page = Math.min(toPositiveInt(req.query.page, 1), MAX_PAGE);
        const limit = Math.min(toPositiveInt(req.query.limit, DEFAULT_LIMIT), MAX_LIMIT);
        const offset = (page - 1) * limit;

        const countRows = await execute('SELECT COUNT(*) AS total FROM products' + where, params);
        const total = Number(countRows[0].total);
        // limit va offset tekshirilgan butun sonlar, shuning uchun qator ichiga qo'yish xavfsiz
        const items = await execute(
            `${base} ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
            params
        );
        res.json({ items, total, page, limit, has_more: offset + items.length < total });
    } catch (err) {
        next(err);
    }
}

// GET /api/products/mine - faqat o'zining (yoki admin bo'lsa - hammasi) mahsulotlari
async function getMine(req, res, next) {
    try {
        // Eng yangi MAX_LIST_ROWS tasi olinadi, javob avvalgidek id bo'yicha o'sish tartibida qoladi
        let inner = 'SELECT id, name, description, price, stock_qty, category_id, image_url, seller_id FROM products';
        const params = [];
        if (req.user.role !== 'admin') {
            inner += ' WHERE seller_id = ?';
            params.push(req.user.id);
        }
        const rows = await execute(`SELECT * FROM (${inner} ORDER BY id DESC LIMIT ${MAX_LIST_ROWS}) AS t ORDER BY id`, params);
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/products/:id
async function getById(req, res, next) {
    try {
        const rows = await execute(
            `SELECT id, name, description, price, stock_qty, category_id, image_url, ${SELLER_NAME_SQL} FROM products WHERE id = ?`,
            [req.params.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        res.json(rows[0]);
    } catch (err) {
        next(err);
    }
}

// --- Mahsulot validatsiyasi (create va update uchun) ---
const MIN_NAME_LENGTH = 3;
const MIN_DESCRIPTION_LENGTH = 10;
const MAX_NAME_LENGTH = 200;
const MIN_PRICE = 1000; // eng arzon narx: 1000 so'm
const MAX_PRICE = 99999999.99; // DECIMAL(10,2) chegarasi (narx butun son bo'lgani uchun amalda 99 999 999)
const MAX_STOCK = 2147483647; // INT
const MAX_IMAGE_URL_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 1000;
const ER_NO_REFERENCED_ROW = 1452; // category_id mavjud emas (FK)

// Loyiha ichidagi demo rasmlar: faqat /assets/demo/<kichik-lotin-nom>.(jpg|png|webp). Boshqa /assets/ yo'llariga ruxsat yo'q;
// "/", "..", katta harf va ichki papka (a/b.jpg) rad etiladi.
const DEMO_IMAGE_RE = /^\/assets\/demo\/[a-z0-9][a-z0-9-]*\.(jpg|png|webp)$/;

// Kirish: istalgan qiymat. Chiqish: demo rasm yo'li (DEMO_IMAGE_RE) bo'lsa true, aks holda false.
function isDemoImageUrl(url) {
    return typeof url === 'string' && DEMO_IMAGE_RE.test(url);
}

// Kirish: istalgan qiymat. Chiqish: undefined, null yoki bo'sh satr bo'lmasa true, aks holda false.
const isGiven = (v) => v !== undefined && v !== null && v !== '';

// Faqat son yoki bo'sh bo'lmagan matnni songa aylantiradi, boshqasi NaN
function toNumber(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim()) return Number(v);
    return NaN;
}

// Xato bo'lsa { error }, aks holda { value } qaytaradi.
// current - update da berilmagan ixtiyoriy maydonlar uchun eski qiymatlar.
// requireImage - rasm majburiymi: yangi mahsulotda (POST) true, tahrirlashda (PUT) false
function validateProduct(body, current = {}, { requireImage = true } = {}) {
    const { name, description, price, stock_qty, category_id, image_url } = body || {};

    if (typeof name !== 'string' || name.trim().length < MIN_NAME_LENGTH) {
        return { error: `Mahsulot nomi kamida ${MIN_NAME_LENGTH} belgidan iborat bo'lishi kerak` };
    }
    if (name.trim().length > MAX_NAME_LENGTH) {
        return { error: `Mahsulot nomi ${MAX_NAME_LENGTH} belgidan oshmasligi kerak` };
    }
    const priceNum = toNumber(price);
    // Narx butun son (tiyinsiz) va kamida 1000 so'm
    if (!Number.isInteger(priceNum)) {
        return { error: 'Narx butun son bo\'lishi kerak (tiyin kiritilmaydi)' };
    }
    if (priceNum < MIN_PRICE) {
        return { error: `Narx kamida ${MIN_PRICE} so'm bo'lishi kerak` };
    }
    if (priceNum > MAX_PRICE) {
        return { error: 'Narx juda katta' };
    }

    let stock = current.stock_qty ?? 0;
    if (isGiven(stock_qty)) {
        const n = toNumber(stock_qty);
        if (!Number.isInteger(n) || n < 0 || n > MAX_STOCK) {
            return { error: 'Ombordagi soni 0 yoki undan katta butun son bo\'lishi kerak' };
        }
        stock = n;
    }

    // Rasm berilmasa (yoki bo'sh bo'lsa) eski qiymat saqlanadi; yangi mahsulotda eski qiymat yo'q
    let image = current.image_url ?? null;
    // Faqat bo'sh joydan iborat matn ham "berilmagan" hisoblanadi
    const imageGiven = typeof image_url === 'string' ? image_url.trim() !== '' : isGiven(image_url);
    if (imageGiven) {
        // Ruxsat: faqat https:// manzil (http:// rad etiladi) YOKI o'zimiz yuklagan aniq shakldagi /uploads/<32 hex>.<jpg|png|webp>
        // YOKI loyiha ichidagi demo rasm /assets/demo/<nom>.<jpg|png|webp>
        if (typeof image_url !== 'string'
            || !(/^https:\/\//i.test(image_url.trim()) || isLocalImageUrl(image_url.trim()) || isDemoImageUrl(image_url.trim()))) {
            return { error: 'Rasm manzili https:// bilan boshlanishi yoki yuklangan rasm bo\'lishi kerak' };
        }
        if (image_url.trim().length > MAX_IMAGE_URL_LENGTH) {
            return { error: `Rasm manzili ${MAX_IMAGE_URL_LENGTH} belgidan oshmasligi kerak` };
        }
        image = image_url.trim();
    }
    // Rasm majburiyligi FAQAT yangi mahsulotga tegishli (tahrirlashda eski rasm saqlanadi)
    if (requireImage && !image) {
        return { error: 'Mahsulot rasmi majburiy (rasm yuklang yoki https:// havola kiriting)' };
    }

    let desc = current.description ?? null;
    if (description !== undefined) {
        if (description !== null && typeof description !== 'string') {
            return { error: 'Tavsif matn bo\'lishi kerak' };
        }
        if (description && description.trim().length > MAX_DESCRIPTION_LENGTH) {
            return { error: `Tavsif ${MAX_DESCRIPTION_LENGTH} belgidan oshmasligi kerak` };
        }
        desc = description ? description.trim() : null;
    }
    // Tavsif majburiy: kamida 10 belgi (tahrirlashda berilmasa eski qiymat tekshiriladi)
    if (!desc || desc.trim().length < MIN_DESCRIPTION_LENGTH) {
        return { error: `Tavsif kamida ${MIN_DESCRIPTION_LENGTH} belgidan iborat bo'lishi kerak` };
    }

    let category = current.category_id ?? null;
    if (category_id !== undefined) {
        category = null;
        if (isGiven(category_id)) {
            const n = toNumber(category_id);
            if (!Number.isInteger(n) || n < 1) {
                return { error: 'category_id musbat butun son bo\'lishi kerak' };
            }
            category = n;
        }
    }
    // Kategoriya majburiy
    if (!category) {
        return { error: 'Kategoriyani tanlang' };
    }

    return {
        value: {
            name: name.trim(), description: desc, price: priceNum,
            stock_qty: stock, stock_given: isGiven(stock_qty), category_id: category, image_url: image
        }
    };
}

// Mahalliy rasm faylini o'chiradi, lekin boshqa mahsulot hamon shu manzilni ishlatsa - tegmaydi.
// Faqat tranzaksiya/UPDATE TUGAGANDAN KEYIN chaqiriladi; xatosi javobni buzmaydi.
async function cleanupLocalImage(url) {
    try {
        if (!isLocalImageUrl(url)) return;
        const used = await execute('SELECT 1 FROM products WHERE image_url = ? LIMIT 1', [url]);
        if (used.length === 0) await deleteLocalImage(url);
    } catch (err) {
        console.error('Eski rasmni tozalashda xato:', err.message);
    }
}

// POST /api/products (sotuvchi yoki admin)
async function create(req, res, next) {
    try {
        const { error, value: p } = validateProduct(req.body);
        if (error) {
            return res.status(400).json({ message: error });
        }
        await execute(
            `INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [p.name, p.description, p.price, p.stock_qty, p.category_id, p.image_url, req.user.id]
        );
        res.status(201).json({ message: 'Mahsulot qo\'shildi' });
    } catch (err) {
        if (err.errno === ER_NO_REFERENCED_ROW) {
            return res.status(400).json({ message: 'Kategoriya topilmadi' });
        }
        next(err);
    }
}

// PUT /api/products/:id (faqat o'z mahsuloti yoki admin)
// Nom, tavsif, narx va kategoriya majburiy; berilmagan maydonlar (rasm bo'sh bo'lsa ham) eski qiymatini saqlaydi
async function update(req, res, next) {
    try {
        const existing = await execute(
            'SELECT seller_id, description, stock_qty, category_id, image_url FROM products WHERE id = ?',
            [req.params.id]
        );
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        if (req.user.role !== 'admin' && existing[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Bu mahsulot sizga tegishli emas' });
        }
        const { error, value: p } = validateProduct(req.body, existing[0], { requireImage: false });
        if (error) {
            return res.status(400).json({ message: error });
        }
        // stock_qty berilmasa uni YOZMAYMIZ: o'qish va yozish orasida buyurtma omborni kamaytirgan bo'lsa,
        // eski qiymat qaytib yozilib ketmasin
        if (p.stock_given) {
            await execute(
                `UPDATE products SET name = ?, description = ?, price = ?, stock_qty = ?, category_id = ?, image_url = ?
                 WHERE id = ?`,
                [p.name, p.description, p.price, p.stock_qty, p.category_id, p.image_url, req.params.id]
            );
        } else {
            await execute(
                `UPDATE products SET name = ?, description = ?, price = ?, category_id = ?, image_url = ?
                 WHERE id = ?`,
                [p.name, p.description, p.price, p.category_id, p.image_url, req.params.id]
            );
        }
        // Rasm almashgan bo'lsa, eski mahalliy fayl o'chiriladi (UPDATE dan keyin)
        if (existing[0].image_url && existing[0].image_url !== p.image_url) {
            await cleanupLocalImage(existing[0].image_url);
        }
        res.json({ message: 'Mahsulot yangilandi' });
    } catch (err) {
        if (err.errno === ER_NO_REFERENCED_ROW) {
            return res.status(400).json({ message: 'Kategoriya topilmadi' });
        }
        next(err);
    }
}

// DELETE /api/products/:id (faqat o'z mahsuloti yoki admin)
async function remove(req, res, next) {
    try {
        const existing = await execute('SELECT seller_id, image_url FROM products WHERE id = ?', [req.params.id]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        if (req.user.role !== 'admin' && existing[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Bu mahsulot sizga tegishli emas' });
        }
        const MSG_BUYURTMADA = 'Bu mahsulot buyurtmalarda mavjud, o\'chirib bo\'lmaydi. Omborni 0 qilib qo\'ying';
        // Oldindan tekshiruv: buyurtmada bo'lsa savatni ham tegmasdan 409 qaytaramiz
        const inOrders = await execute('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1', [req.params.id]);
        if (inOrders.length > 0) {
            return res.status(409).json({ message: MSG_BUYURTMADA });
        }
        // Savatdagi qatorlar (FK cart_items -> products) va mahsulot bitta tranzaksiyada o'chiriladi:
        // mahsulot o'chmasa, savat qatorlari ham joyida qoladi (rollback)
        try {
            await withTransaction(async (conn) => {
                await conn.execute('DELETE FROM cart_items WHERE product_id = ?', [req.params.id]);
                await conn.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
            });
        } catch (err) {
            // 1451: oldindan tekshiruvdan keyin buyurtma paydo bo'lib qolgan (poyga holati)
            if (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({ message: MSG_BUYURTMADA });
            }
            throw err;
        }
        // Tranzaksiya commit bo'lgach rasm fayli o'chiriladi
        await cleanupLocalImage(existing[0].image_url);
        res.json({ message: 'Mahsulot o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getAll, getMine, getById, create, update, remove, validateProduct, isDemoImageUrl };