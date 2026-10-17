# Loyiha: Internet do'kon tizimi

Universitetning "Individual loyiha" fani uchun yozilgan oddiy internet do'kon.
Foydalanuvchi talaba, javoblarni **o'zbek tilida** bering, kodga izohlarni ham o'zbekcha yozing.

## Texnologiyalar
- **Backend** (`backend/`): Node.js + Express + MySQL (`mysql2`), JWT (`jsonwebtoken`), `bcryptjs`, `cors`, `dotenv`. Dev rejim: `nodemon`.
- **Frontend** (`frontend/`): oddiy HTML + CSS + vanilla JavaScript (framework yo'q), backend bilan `fetch()` orqali gaplashadi.
- Baza: MySQL, baza nomi `internet_dokon`, sxema `backend/sql/schema.sql` da.

## Ishga tushirish
```
cd backend
npm install
npm run dev        # http://localhost:5000
```
- Avval `backend/sql/schema.sql` ni MySQL'da ishga tushiring.
- `backend/.env` kerak (namuna: `.env.example`): `PORT`, `DB_*`, `JWT_SECRET`, `JWT_EXPIRES_IN`.
- Frontend'ni VS Code **Live Server** bilan oching (`file://` da fetch ishlamasligi mumkin). API manzili `frontend/js/api.js` ichidagi `API_BASE` (port 5000).

## Struktura
- `backend/server.js` kirish nuqtasi, `backend/src/app.js` marshrutlar ulanishi.
- `backend/src/routes/`, `controllers/`, `middleware/` (auth.js: `requireAuth`, `requireAdmin`, `requireSellerOrAdmin`), `config/db.js`.
- `frontend/*.html` sahifalar: index, product, cart, login, register, orders, admin, seller. `frontend/js/` da har sahifaga mos fayl, `api.js` markaziy.

## API yo'llari
- `/api/auth`: `POST /register`, `POST /login`, `PUT /become-seller`
- `/api/products`: `GET /`, `GET /mine`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` (yozish amallari sotuvchi yoki admin uchun)
- `/api/categories`: `GET /`, `POST /` (admin)
- `/api/cart`: `GET /`, `POST /`, `DELETE /:id`
- `/api/orders`: `POST /`, `GET /my`, `PUT /:id/cancel`, `GET /` (admin), `PUT /:id/status` (admin)

## Rollar
`customer` (oddiy), `seller` (sotuvchi), `admin`. Rol JWT token ichida saqlanadi.

## Ma'lum muammo (tuzatish kerak)
`schema.sql` ga kod bilan moslik yo'q:
- `users.role` ENUM da faqat `'customer','admin'` bor, lekin kod `'seller'` yozadi (`become-seller`).
- `products` jadvalida `seller_id` ustuni yo'q, lekin `productController.js` uni ishlatadi.
Sxemani shunga moslab yangilang (`ALTER TABLE` yoki `schema.sql` ni tuzating).

## Qoidalar
- `backend/.env` faylini **o'qimang, o'zgartirmang va hech qayerga chiqarmang** (maxfiy kalitlar bor).
- Mavjud uslubga rioya qiling: `async/await`, `try/catch` + `next(err)`, parametrli SQL (`?`), xabarlar o'zbek tilida.
- Fayllarni o'chirish yoki bazani o'zgartirishdan oldin foydalanuvchidan so'rang.
- Katta o'zgarishlardan oldin `git` bilan zaxira olishni eslatib qo'ying.
