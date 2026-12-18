# PROJECT_TREE.md: loyiha daraxti va fayllar vazifasi

Yangi suhbat yoki yangi agent loyihani tez tushunishi uchun. Qoidalar: `CLAUDE.md`, qolgan ishlar: `docs/TASKS.md`, muhitni sozlash: `docs/AGENT_SETUP.md`.
Fayl qo'shilsa yoki o'chirilsa, shu faylni ham yangilang.

```
internet-dokon/
├── CLAUDE.md                  Loyiha qoidalari (git, testlar, dizayn tizimi), agentlar birinchi o'qiydi
├── README.md                  Foydalanuvchi uchun: o'rnatish, ishga tushirish, rollar, API jadvali, testlar
├── API.md                     Barcha endpointlar, autentifikatsiya, limitlar, curl namunalari
├── DEPLOY.md                  Internetga chiqarish: systemd, nginx, rasmlar, backup, rollback
├── AGENT_VPS_PROMPT.md        VPS'da ishlaydigan agent uchun yo'naltiruvchi prompt
├── deploy.sh                  Serverga o'rnatish va yangilash skripti (systemd, migratsiya, backup, --rollback)
├── .gitignore                 .env, node_modules/, *.zip, backend/uploads/ commitga tushmaydi
│
├── docs/                      Qo'shimcha hujjatlar
│   ├── TASKS.md                   Vazifalar ro'yxati va bajarilganlik belgilari
│   ├── HISTORY.md                 Bajarilgan ishlar (qisqa)
│   ├── OPS.md                     Server xavfsizligi va ishonchliligi: SSH, ufw, fail2ban, nginx, MySQL, backup, tiklash mashqi
│   ├── AGENT_SETUP.md             Yangi kompyuterda muhitni sozlash qo'llanmasi (MySQL, .env, npm, test bazasi)
│   └── PROJECT_TREE.md            Shu fayl
│
├── .github/workflows/
│   └── test.yml               CI: backend testlari (pull request va main ga push, MySQL 8, Node 22)
│
├── deploy/
│   ├── nginx/                     nginx fayllari
│   │   ├── sakuramori.uz.conf             Sayt bloki shabloni (deploy.sh --nginx render qiladi)
│   │   ├── headers.conf.snippet           Xavfsizlik sarlavhalari (bitta joyda)
│   │   ├── proxy.conf.snippet             /api uchun proxy sarlavhalari va vaqt chegaralari
│   │   ├── uploads-location.conf.snippet  Mavjud sayt blokiga: /uploads/ va /api limitlari
│   │   ├── hardening.conf.snippet         Mavjud sayt blokiga: server_tokens, sarlavhalar, gzip, HTML keshi
│   │   ├── error-pages.conf.snippet       404/50x sahifalarini ulaydi
│   │   └── 404.html, 50x.html             Maxsus xato sahifalari (tashqi resurssiz, o'zbekcha)
│   └── systemd/
│       └── 10-sandbox.conf        systemd sandbox drop-in shabloni (hozircha o'rnatilmaydi, izohini o'qing)
│
├── scripts/                   Server va dev skriptlari
│   ├── setup-demo.sh              O'z kompyuterida bitta buyruq bilan demo (.env, baza, demo ma'lumot; jonli serverda ishlamaydi)
│   ├── backup-db.sh               Kunlik mysqldump + gzip va rasmlar arxivi (cron, 14 kun)
│   ├── backup-offsite.sh          Eng so'nggi backup'ni age bilan shifrlab boshqa joyga rsync qiladi
│   ├── bump-version.sh            frontend/*.html dagi ?v=N ni yangilaydi (joyida; faqat nusxada ishlating)
│   ├── publish-frontend.sh        Release: nusxada ?v= ni bumplab /var/www/sakuramori ga rsync (git tozaligicha qoladi)
│   ├── make-demo-images.py        Demo mahsulot rasmlarini yasaydi (frontend/assets/demo/, Pillow kerak)
│   └── test-deploy-local.sh       deploy.sh ni lokal to'liq sinash
│
├── backend/                   Node.js + Express + MySQL (port 5000)
│   ├── server.js              Kirish nuqtasi: DB ulanishi, muhit tekshiruvi, app.listen, graceful shutdown
│   ├── package.json           Skriptlar: `npm start`, `npm run dev` (nodemon), `npm test` (node:test)
│   ├── package-lock.json      Paketlarning aniq versiyalari
│   ├── .env.example           Muhit o'zgaruvchilari namunasi (haqiqiy .env gitda YO'Q)
│   ├── README.md              Backend bo'yicha qisqa izoh
│   ├── scripts/
│   │   └── cleanup-orphan-uploads.js  Hech bir mahsulotga bog'lanmagan rasmlarni topadi (standart: faqat ro'yxat)
│   ├── sql/
│   │   ├── schema.sql         Yangi baza uchun to'liq sxema
│   │   ├── seed.sql           Boshlang'ich kategoriyalar, takroran ishga tushirsa bo'ladi
│   │   ├── seed_demo.sql      Demo mahsulotlar (JONLI serverda ishga tushirmang)
│   │   ├── migration_seller.sql, migration_seller_status.sql      Sotuvchi roli va arizasi
│   │   ├── migration_20261127_cart_unique.sql                     Savatda (foydalanuvchi, mahsulot) takrorlanmasin
│   │   ├── migration_20261216_must_change_password.sql            Vaqtinchalik parol ustunlari
│   │   ├── migration_20261216_order_contact.sql                   Buyurtmada telefon, manzil, izoh, to'lov usuli
│   │   ├── migration_20261216_shop_name.sql                       Sotuvchi do'kon nomi
│   │   └── migration_20261217_reset_requests.sql                  Parol tiklash so'rovlari jadvali
│   ├── src/
│   │   ├── app.js             Express ilovasi: so'rov logi, CORS (CORS_ORIGINS), JSON limit 100kb, marshrutlar /api/*, errorHandler
│   │   ├── config/
│   │   │   ├── db.js              MySQL pool: initDB, execute(sql, params), withTransaction(fn)
│   │   │   ├── host.js            Tinglash manzili (standart 127.0.0.1)
│   │   │   ├── limits.js          Sahifalanmagan ro'yxatlar chegarasi (1000) va X-Total-Truncated
│   │   │   └── uploads.js         Rasm papkasi, tur tekshiruvi, bo'sh joy tekshiruvi, faylni o'chirish
│   │   ├── middleware/
│   │   │   ├── auth.js            requireAuth (rol va parol "izi" bazadan), requireAdmin, requireSellerOrAdmin
│   │   │   ├── rateLimit.js       So'rov limitlari (register, parol, forgot-request, rasm yuklash) va yuklash kvotalari
│   │   │   ├── loginRateLimit.js  Login urinishlarini cheklash (IP+email: 15 daqiqada 10 xato; IP umumiy: 50; IPv6 /64 bo'yicha)
│   │   │   ├── requestLog.js      So'rovlar logi va X-Request-Id (shaxsiy ma'lumot yozilmaydi)
│   │   │   ├── validateId.js      :id faqat musbat butun son (aks holda 404)
│   │   │   └── errorHandler.js    Xatolarni JSON ga o'giradi, 500 da ichki xabarni yashiradi
│   │   ├── routes/            Yo'l -> controller bog'lanishi
│   │   │   ├── authRoutes.js      /api/auth: kirish, profil, parol, sotuvchilar, vaqtinchalik parol, parol so'rovlari
│   │   │   ├── productRoutes.js   /api/products: ro'yxat (sahifalash, saralash, q), mine, admin/list, CRUD
│   │   │   ├── categoryRoutes.js  /api/categories: ro'yxat, qo'shish, tahrirlash, o'chirish
│   │   │   ├── cartRoutes.js      /api/cart
│   │   │   ├── orderRoutes.js     /api/orders: yaratish, my, seller, :id, cancel, admin ro'yxat va status
│   │   │   ├── uploadRoutes.js    /api/uploads: rasm yuklash (limit va kvotalar)
│   │   │   └── healthRoutes.js    /api/health
│   │   └── controllers/       Biznes mantiq
│   │       ├── authController.js      Ro'yxatdan o'tish, kirish, JWT, profil, parol, sotuvchi arizasi
│   │       ├── adminController.js     Sotuvchilar, foydalanuvchi qidirish, vaqtinchalik parol, admin mahsulotlar ro'yxati
│   │       ├── productController.js   Mahsulotlar: sahifalash/qidiruv, CRUD, validatsiya, o'chirish (tranzaksiya)
│   │       ├── categoryController.js  Kategoriyalar
│   │       ├── cartController.js      Savat: ombor tekshiruvi bilan qo'shish
│   │       ├── orderController.js     Buyurtma: tranzaksiya, ombor, status, sotuvchi buyurtmalari
│   │       └── uploadController.js    Rasm qabul qilish va saqlash
│   └── tests/                 Avtomatik testlar (node:test, `wave_test_` prefiksli ma'lumot, faqat `_test` baza)
│       ├── helpers/index.js               Server ishga tushirish, ma'lumot yaratish, tozalash, muhit himoyasi
│       ├── guard.test.js                  Test muhiti himoyasi (baza nomi, production)
│       ├── setup-demo.test.js             scripts/setup-demo.sh himoya shartlari (bazasiz)
│       ├── auth.test.js                   Kirish, ro'yxatdan o'tish, profil, parol, sotuvchi arizasi
│       ├── temp-password.test.js          Vaqtinchalik parol va majburiy almashtirish
│       ├── reset-requests.test.js         Parol tiklash so'rovlari, parol uzunligi
│       ├── security.test.js               Rate limit, requireAuth, token, validatsiya, JSON limit
│       ├── hardening.test.js              JSON 404, login kaliti, noto'g'ri id
│       ├── limits.test.js                 Savat UNIQUE, register/parol limiti, sessiya muddati
│       ├── error-handler.test.js          errorHandler logiga parol tushmasligi
│       ├── host.test.js                   Tinglash manzili standarti
│       ├── observability.test.js          So'rov logi, /api/health, graceful shutdown
│       ├── admin.test.js                  Sotuvchilarni boshqarish, admin mahsulotlar ro'yxati
│       ├── shop-name.test.js              Do'kon nomi va seller_name
│       ├── products.test.js               Mahsulot CRUD, ruxsatlar, o'chirish qoidalari
│       ├── products-pagination.test.js    Sahifalash, saralash, qidiruv
│       ├── categories-cart.test.js        Kategoriyalar va savat
│       ├── categories-edit.test.js        Kategoriyani tahrirlash va o'chirish
│       ├── orders.test.js                 Buyurtmalar, bekor qilish, status
│       ├── checkout-contact.test.js       Telefon, manzil, izoh va ularning maxfiyligi
│       ├── inventory.test.js              Ombor, tranzaksiya, parallel buyurtmalar
│       ├── seller-orders.test.js          Sotuvchi buyurtmalari, shaxsiy ma'lumot sizmasligi
│       ├── list-caps.test.js              Ro'yxatlarning 1000 lik chegarasi
│       ├── truncated-header.test.js       X-Total-Truncated sarlavhasi
│       ├── uploads.test.js                Rasm yuklash va image_url qoidalari
│       ├── uploads-guard.test.js          Bo'sh joy tekshiruvi va limit standartlari
│       └── cleanup-orphan-uploads.test.js Yetim rasmlarni tozalash skripti
│
└── frontend/                  Oddiy HTML + CSS + vanilla JS (framework yo'q), backend bilan fetch() orqali
    ├── index.html             Bosh sahifa: mahsulotlar, qidiruv, kategoriya, saralash, "Yana yuklash"
    ├── product.html           Mahsulot sahifasi, savatga qo'shish, ombor holati
    ├── cart.html              Savat va buyurtma berish
    ├── orders.html            Mening buyurtmalarim
    ├── profile.html           Profil: ism, parol, rol, sotuvchi holati
    ├── login.html / register.html   Kirish va ro'yxatdan o'tish
    ├── change-password.html   Vaqtinchalik paroldan keyin yangi parol o'rnatish
    ├── seller.html            Sotuvchi paneli: mahsulotlar va o'z buyurtmalari
    ├── admin.html             Admin paneli (tablar)
    ├── about.html, contact.html, delivery.html, terms.html, privacy.html   Ma'lumot sahifalari
    ├── favicon.ico, robots.txt, sitemap.xml, site.webmanifest
    ├── README.md              Frontend bo'yicha qisqa izoh
    ├── css/style.css          Butun dizayn tizimi (:root o'zgaruvchilari, 4 fasl, mobil birinchi)
    ├── assets/                Logo, ikonkalar, og-image
    │   ├── fonts/                 Mahalliy shriftlar (Cormorant Garamond, Manrope) va litsenziyalari
    │   └── demo/                  Demo mahsulot rasmlari (seed_demo.sql uchun)
    └── js/
        ├── config.js          Backend manzili: o'zi tanlaydi (lokal :5000/api, serverda /api)
        ├── api.js             Markaziy: API_BASE, apiFetch, sessiya, escapeHtml, navbar va pastki navigatsiya
        ├── ui.js              alert/confirm o'rniga modal va toast
        ├── brand.js           Bezak animatsiyalar (sakura barglari, skroll bilan paydo bo'lish)
        ├── help.js            Yordam paneli (tayyor savol-javoblar)
        ├── season.js          Fasl tanlash (data-season)
        └── index.js / product.js / cart.js / orders.js / profile.js / seller.js / admin.js / change-password.js
                               Mos sahifa skriptlari
```

## Kuzatilmaydigan (gitga tushmaydigan) narsalar
| Narsa | Nima |
|---|---|
| `backend/.env` | Maxfiy sozlamalar (DB paroli, JWT_SECRET). Hech qachon o'qilmaydi va commit qilinmaydi |
| `backend/node_modules/` | `npm install` bilan o'rnatiladi |
| `backend/uploads/` | Development'da yuklangan rasmlar (production'da `/var/lib/dokon/uploads`) |
| `.claude/` | Shaxsiy Claude Code sozlamalari va agent worktree'lari |

## Ma'lumotlar oqimi (qisqa)
1. Brauzer `frontend/js/api.js` dagi `apiFetch` orqali backend'ga `/api/...` so'rov yuboradi (development'da `http://<host>:5000/api`, production'da `config.js` dagi `/api`; token `Authorization: Bearer`).
2. `app.js` -> `routes/*` -> `requireAuth` (token + bazadan rol) -> `controllers/*` -> `config/db.js` (parametrli SQL).
3. Ko'p bosqichli yozuvlar (buyurtma, bekor qilish, mahsulot o'chirish) `withTransaction` ichida bajariladi.
4. Xatolar `errorHandler` orqali JSON qaytadi: 4xx xabari ko'rinadi, 500 da umumiy xabar.
