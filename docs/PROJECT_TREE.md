# PROJECT_TREE.md: loyiha daraxti va fayllar vazifasi

Yangi suhbat yoki yangi agent loyihani tez tushunishi uchun. Qoidalar: `CLAUDE.md`, qolgan ishlar: `docs/TASKS.md`, muhitni sozlash: `docs/AGENT_SETUP.md`.
Fayl qo'shilsa yoki o'chirilsa, shu faylni ham yangilang.

```
internet-dokon/
├── CLAUDE.md                  Loyiha qoidalari (git, testlar, dizayn tizimi), agentlar birinchi o'qiydi
├── TASKS.md                   Vazifalar ro'yxati (T1..T10) va bajarilganlik belgilari
├── AGENT_SETUP.md             Yangi kompyuterda muhitni sozlash qo'llanmasi (MySQL, .env, npm)
├── PROJECT_TREE.md            Shu fayl
├── deploy.sh                  Serverga o'rnatish skripti (birinchi deployda .env ni yaratadi)
├── DEPLOY.md                  Internetga chiqarish qadamlari
├── OPS.md                     Server xavfsizligi va ishonchliligi: SSH, ufw, fail2ban, nginx, MySQL, backup, tiklash mashqi (qadamma-qadam)
├── deploy/nginx/              nginx fayllari (serverga qo'lda o'rnatiladi)
│   ├── sakuramori.uz.conf         Sayt bloki shabloni (deploy.sh --nginx render qiladi)
│   ├── hardening.conf.snippet     Mavjud sayt blokiga: server_tokens, xavfsizlik sarlavhalari, gzip, HTML keshi
│   ├── error-pages.conf.snippet   404/50x sahifalarini ulaydi
│   └── 404.html, 50x.html         Maxsus xato sahifalari (tashqi resurssiz, o'zbekcha)
├── scripts/                   Server va dev skriptlari
│   ├── backup-db.sh               Kunlik mysqldump + gzip (cron, 14 kun)
│   ├── backup-offsite.sh          Eng so'nggi backup'ni age bilan shifrlab boshqa joyga rsync qiladi
│   ├── bump-version.sh            frontend/*.html dagi ?v=N ni yangilaydi (joyida; faqat nusxada ishlating)
│   ├── publish-frontend.sh        Release: nusxada ?v= ni bumplab /var/www/sakuramori ga rsync (git tozaligicha qoladi)
│   └── test-deploy-local.sh       deploy.sh ni lokal to'liq sinash
├── README.md                  Foydalanuvchi uchun: o'rnatish, ishga tushirish, rollar, API jadvali, testlar
├── .gitignore                 .env, node_modules/, *.zip commitga tushmaydi
│
├── backend/                   Node.js + Express + MySQL (port 5000)
│   ├── server.js              Kirish nuqtasi: DB ulanishi, JWT_SECRET ogohlantirishi, app.listen
│   ├── package.json           Skriptlar: `npm run dev` (nodemon), `npm test` (node:test)
│   ├── .env.example           Muhit o'zgaruvchilari namunasi (haqiqiy .env gitda YO'Q)
│   ├── README.md              Backend bo'yicha qisqa izoh
│   ├── sql/
│   │   ├── schema.sql         Yangi baza uchun to'liq sxema (users, categories, products, cart_items, orders, order_items)
│   │   ├── seed.sql           Boshlang'ich kategoriyalar (Kiyim, Oziq-ovqat, Elektronika), takroran ishga tushirsa bo'ladi
│   │   └── migration_*.sql    Eski bazani yangilash (sotuvchi roli va arizasi)
│   ├── src/
│   │   ├── app.js             Express ilovasi: CORS (CORS_ORIGINS), JSON limit 100kb, marshrutlar /api/*, errorHandler
│   │   ├── config/db.js       MySQL pool: initDB, execute(sql, params), withTransaction(fn)
│   │   ├── middleware/
│   │   │   ├── auth.js            requireAuth (rol va parol "izi" bazadan), requireAdmin, requireSellerOrAdmin
│   │   │   ├── rateLimit.js       Umumiy limit: register (IP), parol almashtirish (foydalanuvchi)
│   │   │   ├── loginRateLimit.js  Login urinishlarini cheklash (IP+email: 15 daqiqada 10 xato; IP umumiy: 50; IPv6 /64 bo'yicha; keyin 429)
│   │   │   └── errorHandler.js    Xatolarni JSON ga o'giradi, 500 da ichki xabarni yashiradi
│   │   ├── routes/            Yo'l -> controller bog'lanishi
│   │   │   ├── authRoutes.js      /api/auth: register, login, me, profile, password, become-seller, seller-requests, sellers
│   │   │   ├── productRoutes.js   /api/products: ro'yxat (sahifalash, saralash, q), mine, admin/list, CRUD
│   │   │   ├── categoryRoutes.js  /api/categories: GET, POST (admin)
│   │   │   ├── cartRoutes.js      /api/cart: GET, POST, DELETE
│   │   │   └── orderRoutes.js     /api/orders: yaratish, my, seller, :id, cancel, admin ro'yxat va status
│   │   └── controllers/       Biznes mantiq
│   │       ├── authController.js      Ro'yxatdan o'tish, kirish, JWT (pv da'vosi), profil, parol, sotuvchi arizasi
│   │       ├── adminController.js     Sotuvchilar ro'yxati, revoke, reconsider, admin mahsulotlar ro'yxati
│   │       ├── productController.js   Mahsulotlar: sahifalash/qidiruv, CRUD, validatsiya, o'chirish (tranzaksiya)
│   │       ├── categoryController.js  Kategoriyalar (takroriy nom 409)
│   │       ├── cartController.js      Savat: ombor tekshiruvi bilan qo'shish
│   │       └── orderController.js     Buyurtma: tranzaksiya, ombor kamayishi/tiklanishi, status, sotuvchi buyurtmalari
│   └── tests/                 Avtomatik testlar (node:test, haqiqiy HTTP va haqiqiy baza, `wave_test_` prefiksli ma'lumot)
│       ├── helpers/index.js           Server ishga tushirish, foydalanuvchi/mahsulot/buyurtma yaratish, tozalash
│       ├── auth.test.js               Kirish, ro'yxatdan o'tish, profil, parol, sotuvchi arizasi
│       ├── security.test.js           Rate limit, requireAuth, parol almashgach token, validatsiya, JSON limit, errorHandler
│       ├── products.test.js           Mahsulot CRUD, ruxsatlar, o'chirish qoidalari
│       ├── products-pagination.test.js Sahifalash, saralash, qidiruv, noto'g'ri parametrlar
│       ├── categories-cart.test.js    Kategoriyalar va savat
│       ├── orders.test.js             Buyurtmalar, bekor qilish, status
│       ├── inventory.test.js          Ombor, tranzaksiya, parallel buyurtmalar
│       ├── seller-orders.test.js      Sotuvchi buyurtmalari, shaxsiy ma'lumot sizmasligi
│       ├── limits.test.js             Savat UNIQUE, register/parol limiti, /me sessiya muddati
│       └── admin.test.js              Sotuvchilarni boshqarish, admin mahsulotlar ro'yxati
│
└── frontend/                  Oddiy HTML + CSS + vanilla JS (framework yo'q), backend bilan fetch() orqali
    ├── index.html             Bosh sahifa: mahsulotlar, qidiruv, kategoriya, saralash, "Yana yuklash"
    ├── product.html           Mahsulot sahifasi, savatga qo'shish, ombor holati
    ├── cart.html              Savat va buyurtma berish
    ├── orders.html            Mening buyurtmalarim (qatorni bosganda tarkibi)
    ├── profile.html           Profil: ism, parol, rol, sotuvchi holati
    ├── login.html / register.html   Kirish va ro'yxatdan o'tish
    ├── seller.html            Sotuvchi paneli: mahsulotlarni qo'shish/tahrirlash/o'chirish, o'z buyurtmalari
    ├── admin.html             Admin paneli (tablar): arizalar, sotuvchilar, kategoriyalar, mahsulotlar, buyurtmalar
    ├── README.md              Frontend bo'yicha qisqa izoh
    ├── css/style.css          Butun dizayn tizimi (:root o'zgaruvchilari, 4 fasl, mobil birinchi); har vazifa bloki "===== Tn: ... =====" bilan
    └── js/
        ├── config.js          Production uchun backend manzili (DOKON_API_BASE)
        ├── api.js             Markaziy: API_BASE, apiFetch (401 da login), sessiya, escapeHtml, navbar va pastki navigatsiya
        ├── season.js          Fasl tanlash (data-season)
        ├── index.js / product.js / cart.js / orders.js / profile.js / seller.js / admin.js   Mos sahifa skriptlari
```

## Kuzatilmaydigan (gitga tushmaydigan) narsalar
| Narsa | Nima |
|---|---|
| `backend/.env` | Maxfiy sozlamalar (DB paroli, JWT_SECRET). Hech qachon o'qilmaydi va commit qilinmaydi |
| `backend/node_modules/` | `npm install` bilan o'rnatiladi |
| `.claude/` | Shaxsiy Claude Code sozlamalari va agent worktree'lari |

## Ma'lumotlar oqimi (qisqa)
1. Brauzer `frontend/js/api.js` dagi `apiFetch` orqali `http://<host>:5000/api/...` ga so'rov yuboradi (token `Authorization: Bearer`).
2. `app.js` -> `routes/*` -> `requireAuth` (token + bazadan rol) -> `controllers/*` -> `config/db.js` (parametrli SQL).
3. Ko'p bosqichli yozuvlar (buyurtma, bekor qilish, mahsulot o'chirish) `withTransaction` ichida bajariladi.
4. Xatolar `errorHandler` orqali JSON qaytadi: 4xx xabari ko'rinadi, 500 da umumiy xabar.
