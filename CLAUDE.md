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
# Loyiha: internet_dokon

Internet do'kon (oziq-ovqat va kiyim-kechak), Ozon/Uzum/Yandex kabi marketplace.
Papkalar: backend/ (server, MySQL, sql/) va frontend/ (sayt interfeysi).
Rollar: oddiy xaridor, sotuvchi (faqat o'z mahsulotlarini boshqaradi), admin.

## Umumiy qoidalar
- Hozirgi ish: faqat DIZAYN. backend/ va backend/sql/ ga tegma.
- Mavjud funksiyalar (sotuvchi roli, admin, savat, buyurtma) buzilmasin.
- API manzillari va ma'lumotlar tuzilmasini o'zgartirma.
- Faqat so'ralgan fayllarni o'zgartir, boshqasiga tegma.
- Yangi paket/kutubxona o'rnatishdan oldin menga so'ra.
- git commit qilma, buni o'zim qilaman.
- Har o'zgarishdan oldin qaysi fayllarni o'zgartirishingni qisqa ayt.
- Javoblarni o'zbek tilida yoz.

## Dizayn tizimi (milliy uslub, Uzum/Yandexga o'xshamasin)
Ranglar:
- krem fon: #F3E6D3, och krem sirt: #FBF5EA
- anor (asosiy): #9B2C22, to'q matn: #5A1A12
- feruza: #2A9D8F, oltin: #E9C46A, asal-sariq: #F2C14E

Fon: sahifa foni toza OQ bo'lmasin. Krem rang ustiga 3 ta katta, xira
rangli dog' (anor, feruza, oltin) qo'yiladi:
background:
  radial-gradient(60rem 40rem at 10% -10%, #E76F5133, transparent 60%),
  radial-gradient(50rem 35rem at 100% 20%, #2A9D8F33, transparent 60%),
  radial-gradient(40rem 30rem at 50% 110%, #E9C46A44, transparent 60%),
  #F3E6D3;

Shakllar:
- Mahsulot rasmlari peshtoq (arka) shaklida: border-radius: 999px 999px 24px 24px
- Bosh sahifa bento-grid: turli o'lchamdagi bloklar, gap 10-12px
- Kartalar: yumshoq burchak (16px), ingichka chegara (1px, krem-jigarrang)
- Narxlar monospace shriftda
- Milliy naqsh (adras/islimiy) faqat bo'lim chetlarida, 5-8% shaffoflikda, butun sahifaga emas

Bo'limlar rangi: Oziq-ovqat bo'limi asal-sariq fonda (#F8E3A6),
Kiyim-kechak bo'limi anor-pushti fonda (#F2C9C1).

## Texnik talablar
- Telefonda ham yaxshi ochilsin (mobil birinchi), minimal shrift 14px.
- Ranglarni CSS o'zgaruvchilar (:root) ga chiqar, har joyga qayta yozma.
- Rasmlar og'ir bo'lmasin (lazy loading).
