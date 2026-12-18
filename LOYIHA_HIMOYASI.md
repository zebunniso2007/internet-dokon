# Loyiha himoyasi: "Sakura" internet do'koni

Bu hujjat loyihani universitetda himoya qilish uchun tayyorlangan. Unda faqat kodda haqiqatan bor narsalar yozilgan. Har bir da'voning yonida tegishli fayl ko'rsatilgan: ustoz "bu qayerda?" deb so'rasa, o'sha faylni ochib ko'rsatish mumkin.

Server tafsilotlari (IP manzil, foydalanuvchi nomi, parol, port) ataylab yozilmagan. Ular o'rnida `[TO'LDIRING]` turibdi.

Qanday foydalanish:
- 1-3 bo'limlar: "loyiha nima va nimadan qurilgan" degan savollarga.
- 4-6 bo'limlar: "bu qanday ishlaydi" degan savollarga.
- 7-bo'lim: xavfsizlik va halol aytiladigan cheklovlar.
- 8-bo'lim: 15 ta qiyin savol va qisqa javoblar (og'zaki aytishga mo'ljallangan).

---

## 1. Loyiha haqida umumiy tasavvur

**Nima bu?** Ko'p sotuvchili internet do'kon (marketplace). Asosiy bo'limlar: oziq-ovqat va kiyim-kechak (`backend/sql/seed.sql` uchta kategoriya qo'shadi: Kiyim, Oziq-ovqat, Elektronika). Saytda brend nomi "Sakura".

**Kimlar ishlatadi?** Uchta rol (`backend/sql/schema.sql`, `users.role` ustuni):

| Rol | Nima qila oladi |
|---|---|
| `customer` (xaridor) | Mahsulotlarni ko'radi, qidiradi, savatga soladi, buyurtma beradi, "kutilmoqda" holatidagi buyurtmasini bekor qiladi, sotuvchi bo'lishga ariza beradi |
| `seller` (sotuvchi) | O'z mahsulotlarini qo'shadi, tahrirlaydi, o'chiradi, rasm yuklaydi, o'z mahsulotlari bo'yicha buyurtmalarni ko'radi, do'kon nomini qo'yadi |
| `admin` | Sotuvchi arizalarini tasdiqlaydi yoki rad etadi, kategoriyalarni boshqaradi, barcha buyurtmalar holatini o'zgartiradi, parolini unutganlarga vaqtinchalik parol beradi |

**Qisqa ish jarayoni:** foydalanuvchi ro'yxatdan o'tadi, mahsulotni savatga soladi, telefon va manzilni yozib buyurtma beradi. To'lov yetkazib berilganda naqd pul bilan. Admin buyurtma holatini "kutilmoqda → to'langan → jo'natilgan → yakunlangan" tartibida o'zgartiradi.

**Loyiha hajmi (raqamlar koddan sanalgan):**
- Backend API'da **40 ta endpoint** `backend/src/routes/*.js` fayllarida va yana 1 ta oddiy tekshiruv yo'li (`GET /`) `backend/src/app.js` da. (Endpoint: serverning bitta manzili, masalan `POST /api/auth/login`.)
- Ma'lumotlar bazasida **7 ta jadval** (`backend/sql/schema.sql`).
- Frontend'da **15 ta HTML sahifa** (`frontend/*.html`) va **14 ta JavaScript fayl** (`frontend/js/`).
- **295 ta avtomatik test**, 27 ta test faylida (`backend/tests/*.test.js`).

**Nima YO'Q (oldindan bilib qo'ying):**
- Onlayn to'lov yo'q: faqat yetkazib berilganda naqd pul. Savat sahifasida "Karta" tugmasi bor, lekin u o'chirilgan va yonida "tez orada" yozuvi turadi (`frontend/js/cart.js`).
- Sun'iy intellekt (AI) yo'q. "Yordam" paneli tayyor savol-javoblar ro'yxati (`frontend/js/help.js`). AI faqat kelajak rejasi.
- Email yuborish va emailni tasdiqlash yo'q. Parol tiklash admin orqali bo'ladi.

---

## 2. Texnologik stek va tanlov sabablari

Atamalar:
- **Frontend**: foydalanuvchi brauzerda ko'radigan qism (sahifalar, tugmalar).
- **Backend**: serverda ishlaydigan qism. U ma'lumotlarni tekshiradi, bazaga yozadi va javob qaytaradi.
- **API**: frontend va backend gaplashadigan "til". Frontend so'rov yuboradi, backend JSON ko'rinishida javob beradi.

| Qatlam | Texnologiya | Qayerda ko'rinadi |
|---|---|---|
| Frontend | Oddiy HTML + CSS + JavaScript (framework yo'q) | `frontend/` |
| Backend | Node.js + Express | `backend/server.js`, `backend/src/app.js` |
| Ma'lumotlar bazasi | MySQL (`mysql2` paketi orqali) | `backend/src/config/db.js`, `backend/sql/schema.sql` |
| Kirish (autentifikatsiya) | JWT (`jsonwebtoken`), parol xeshi `bcryptjs` | `backend/src/middleware/auth.js`, `backend/src/controllers/authController.js` |
| Rasm yuklash | `multer` | `backend/src/controllers/uploadController.js` |
| Veb-server | nginx (shablon) | `deploy/nginx/` |
| Xizmatni boshqarish | systemd | `deploy.sh` |
| Testlar | Node.js ichki `node:test` | `backend/tests/` |
| CI (avtomatik tekshiruv) | GitHub Actions | `.github/workflows/test.yml` |

Backend paketlari ro'yxati `backend/package.json` da: `express`, `mysql2`, `dotenv`, `bcryptjs`, `jsonwebtoken`, `cors`, `multer`; faqat ishlab chiqish uchun `nodemon`.

### Nega React emas, oddiy (Vanilla) JavaScript?
- Loyiha o'quv loyihasi: maqsad brauzer qanday ishlashini (DOM, `fetch()`, hodisalar) asosidan tushunish.
- Build qadami (yig'ish, Webpack/Vite) kerak emas: `frontend/` papkasidagi fayllar qanday bo'lsa, shunday beriladi. nginx shablonida ham "build qadami yo'q" deb yozilgan (`deploy/nginx/sakuramori.uz.conf`, oxirgi `location /`).
- Sahifalar ko'p, lekin har biri oddiy: har sahifaga bitta JS fayl (`index.js`, `cart.js`, `seller.js` ...) va bitta umumiy fayl `frontend/js/api.js` yetarli.
- Kamchiligi (halol): katta loyihada kod takrorlanishi ko'payadi, HTML'ni qo'lda yasash kerak. Shuning uchun xavfsizlik uchun `escapeHtml()` funksiyasidan doim foydalanish shart (7-bo'lim).

### Nega MySQL?
- Ma'lumotlar bir-biriga bog'langan: buyurtma → buyurtma qatorlari → mahsulot → sotuvchi. Bunday bog'lanishlar uchun relyatsion (jadvalli) baza qulay.
- **Tranzaksiya** kerak (bir nechta yozuvni "hammasi yoki hech biri" qilib bajarish): buyurtma berishda ombor kamayishi, buyurtma yozilishi va savat tozalanishi birga bo'lishi shart. MySQL (InnoDB) buni qo'llaydi.
- **Tashqi kalit (FOREIGN KEY)**: bog'langan ma'lumotni buzib bo'lmaydi (masalan buyurtmada bor mahsulotni o'chirib bo'lmaydi).

### Nega nginx?
- **Reverse proxy** (oldingi darvoza): foydalanuvchi faqat nginx bilan gaplashadi, nginx `/api/` so'rovlarini ichkaridagi Node.js serveriga uzatadi. Node.js faqat `127.0.0.1` (shu kompyuterning o'zi) da tinglaydi (`backend/src/config/host.js`).
- Statik fayllarni (HTML, CSS, rasmlar) nginx o'zi tez beradi.
- Qo'shimcha himoya: so'rov tezligini cheklash, xavfsizlik sarlavhalari, yashirin fayllarni yopish (`deploy/nginx/`).

### Nega systemd (PM2 emas)?
- **systemd**: Linux'ning o'zida bor xizmat boshqaruvchisi. Qo'shimcha paket o'rnatish kerak emas.
- Server qayta yuklansa xizmat o'zi ishga tushadi (`systemctl enable`), yiqilsa 5 soniyadan keyin qayta ishga tushadi (`Restart=on-failure`, `RestartSec=5`). Unit fayli `deploy.sh` ichida yasaladi.
- Loglar `journalctl -u internet-dokon` bilan ko'riladi.
- Oldin PM2 ishlatilgan bo'lsa, `deploy.sh` eski PM2 jarayonini o'chirib, systemd ga o'tkazadi (`deploy.sh`, "pm2 dagi eski ... jarayoni o'chirildi" qismi).

---

## 3. Papka va fayllar xaritasi

```
internet-dokon/
├── README.md              o'rnatish, ishga tushirish, rollar, API jadvali
├── API.md                 barcha endpointlar batafsil
├── DEPLOY.md              serverga chiqarish, backup, rollback
├── deploy.sh              serverga o'rnatish va yangilash skripti (systemd xizmatini yaratadi)
├── LOYIHA_HIMOYASI.md     shu hujjat
├── CLAUDE.md              AI yordamchi uchun loyiha qoidalari
├── backend/
│   ├── server.js          kirish nuqtasi: sozlamani tekshiradi, bazaga ulanadi, serverni yoqadi
│   ├── package.json       paketlar va buyruqlar (npm start, npm run dev, npm test)
│   ├── .env.example       sozlamalar namunasi (haqiqiy .env Git'ga qo'shilmaydi)
│   ├── sql/               schema.sql, seed.sql, seed_demo.sql, migration_*.sql
│   ├── scripts/           cleanup-orphan-uploads.js (hech bir mahsulotga bog'lanmagan eski rasmlarni topish)
│   ├── src/
│   │   ├── app.js         Express ilovasi: middleware va marshrutlar ulanadi
│   │   ├── routes/        qaysi manzil qaysi funksiyaga borishi (7 fayl)
│   │   ├── controllers/   asosiy mantiq (auth, product, cart, order, category, admin, upload)
│   │   ├── middleware/    auth, limitlar, so'rov logi, xato ishlovchi, id tekshiruvi
│   │   └── config/        MySQL ulanishi, rasm papkasi, ro'yxat chegarasi, tinglash manzili
│   └── tests/             295 ta avtomatik test (27 fayl) va helpers/index.js
├── frontend/
│   ├── *.html             15 ta sahifa (bosh sahifa, mahsulot, savat, buyurtmalar, profil, kirish,
│   │                      ro'yxatdan o'tish, parolni almashtirish, sotuvchi, admin va 5 ta ma'lumot sahifasi)
│   ├── css/style.css      butun dizayn tizimi (ranglar :root o'zgaruvchilarida)
│   ├── js/                har sahifaga bitta skript; api.js markaziy (fetch, token, escapeHtml)
│   └── assets/            ikonkalar, shriftlar, demo rasmlar
├── deploy/
│   ├── nginx/             nginx shabloni (sakuramori.uz.conf) va snippet'lar (sarlavhalar, proxy, rasmlar)
│   └── systemd/           10-sandbox.conf: xizmatni cheklash SHABLONI (hali o'rnatilmagan, 7-bo'limga qarang)
├── scripts/               backup-db.sh, backup-offsite.sh, publish-frontend.sh, bump-version.sh, make-demo-images.py, setup-demo.sh (o'z kompyuterida bitta buyruq bilan demo)
├── docs/                  OPS.md (server xavfsizligi), TASKS.md, HISTORY.md, AGENT_SETUP.md, PROJECT_TREE.md
└── .github/workflows/     test.yml: har pull request va main ga push'da testlarni ishga tushiradi
```

Backend qatlamlari (so'rov qanday yuradi):

```
Brauzer → nginx → app.js → routes/*.js → middleware (auth, limit) → controllers/*.js → config/db.js → MySQL
```

- **Route (marshrut)**: "qaysi manzil qaysi funksiyaga" degan ro'yxat.
- **Middleware (oraliq funksiya)**: asosiy funksiyadan oldin ishlaydigan tekshiruv (masalan "token bormi?", "admin'mi?").
- **Controller**: asosiy ish bajariladigan joy (tekshiruv, SQL, javob).

Endpointlar soni (har faylda `router.get/post/put/delete` sanaldi):

| Fayl | Soni | Nima haqida |
|---|---|---|
| `backend/src/routes/authRoutes.js` | 17 | ro'yxatdan o'tish, kirish, profil, parol, sotuvchi arizalari, admin foydalanuvchi boshqaruvi, parol so'rovlari |
| `backend/src/routes/productRoutes.js` | 7 | mahsulotlar ro'yxati, bittasi, o'zimniki, admin ro'yxati, qo'shish, tahrirlash, o'chirish |
| `backend/src/routes/orderRoutes.js` | 7 | buyurtma berish, mening buyurtmalarim, sotuvchi buyurtmalari, bittasi, bekor qilish, hammasi (admin), holat (admin) |
| `backend/src/routes/categoryRoutes.js` | 4 | kategoriyalar ro'yxati, qo'shish, nomini o'zgartirish, o'chirish |
| `backend/src/routes/cartRoutes.js` | 3 | savatni ko'rish, qo'shish, o'chirish |
| `backend/src/routes/healthRoutes.js` | 1 | server va baza ishlayaptimi (`GET /api/health`) |
| `backend/src/routes/uploadRoutes.js` | 1 | rasm yuklash (`POST /api/uploads`) |
| **Jami** | **40** | + `backend/src/app.js` dagi `GET /` (API ishlayapti degan xabar) |

---

## 4. Asosiy funksiyalar sharhi (kirish, mantiq, chiqish)

Quyidagi funksiyalar loyihaning "yuragi". Har biri uchun: nima oladi (kirish), nima qiladi (mantiq), nima qaytaradi (chiqish).

### 4.1. `register` — ro'yxatdan o'tish
Fayl: `backend/src/controllers/authController.js`
- **Kirish:** `full_name`, `email`, `password`.
- **Mantiq:** hamma maydon matn ekanini, ism 100 belgidan oshmasligini, email shaklini, parol kamida 8 belgi va 72 baytdan oshmasligini tekshiradi. Email band bo'lsa rad etadi. Parolni bcrypt bilan xeshlaydi va bazaga yozadi. Yangi foydalanuvchi har doim `customer` bo'ladi.
- **Chiqish:** `201` va `{ token, user }`; xato bo'lsa `400` va o'zbekcha xabar.

### 4.2. `login` — kirish
Fayl: `backend/src/controllers/authController.js`
- **Kirish:** `email`, `password`.
- **Mantiq:** foydalanuvchini email bo'yicha topadi va `bcrypt.compare` bilan parolni solishtiradi. Foydalanuvchi topilmasa ham soxta xesh (`DUMMY_HASH`) bilan solishtirish bajariladi: javob vaqtidan "bu email bormi" degan narsani bilib bo'lmasin. Vaqtinchalik parol muddati o'tgan bo'lsa, xato parol kabi rad etiladi.
- **Chiqish:** `{ token, user }` yoki `401` "Email yoki parol noto'g'ri" (qaysi biri xatoligi aytilmaydi).

### 4.3. `requireAuth` — har himoyalangan so'rovda token tekshiruvi
Fayl: `backend/src/middleware/auth.js`
- **Kirish:** `Authorization: Bearer <token>` sarlavhasi.
- **Mantiq:** tokenni `JWT_SECRET` bilan tekshiradi (faqat HS256 algoritmi). So'ng foydalanuvchining **hozirgi** rolini bazadan o'qiydi: admin sotuvchilikni bekor qilsa, huquq darhol yo'qoladi. Tokendagi parol izi (`pv`) bazadagi bilan mos kelmasa (parol o'zgargan), token bekor. Vaqtinchalik parol bilan kirgan foydalanuvchiga faqat `GET /api/auth/me` va `PUT /api/auth/password` ochiq.
- **Chiqish:** `req.user = { id, role, at }` va keyingi funksiyaga o'tadi; aks holda `401` yoki `403`.
- Yonidagi `requireAdmin` va `requireSellerOrAdmin` faqat rolni tekshiradi.

### 4.4. `getAll` (mahsulotlar) — ro'yxat, qidiruv, saralash, sahifalash
Fayl: `backend/src/controllers/productController.js`
- **Kirish:** `?category_id=&q=&sort=&page=&limit=`.
- **Mantiq:** `category_id` faqat raqam bo'lsa qabul qilinadi. Qidiruv matni 100 belgigacha kesiladi, `LIKE` belgilari (`%`, `_`) oddiy matn qilinadi. Saralash faqat oq ro'yxatdan: `yangi`, `arzon`, `qimmat` (`SORTS` obyekti). `limit` ko'pi bilan 50, `page` ko'pi bilan 1000.
- **Chiqish:** `page`/`limit` berilmasa massiv (eng ko'pi 500 ta), berilsa `{ items, total, page, limit, has_more }`. Sotuvchi nomi sifatida faqat do'kon nomi chiqadi, bo'lmasa "Sakura" (email yoki ism hech qachon chiqmaydi).

### 4.5. `validateProduct` — mahsulot ma'lumotini tekshirish
Fayl: `backend/src/controllers/productController.js`
- **Kirish:** forma ma'lumoti (`name`, `description`, `price`, `stock_qty`, `category_id`, `image_url`).
- **Mantiq (qoidalar):** nom 3-200 belgi; tavsif kamida 10 belgi (1000 gacha); narx butun son, kamida 1000 so'm; ombor soni 0 yoki musbat butun son; kategoriya majburiy; rasm yangi mahsulotda majburiy va faqat `https://` havola, o'zimiz yuklagan `/uploads/<32 hex>.jpg|png|webp` yoki demo rasm `/assets/demo/...` bo'lishi mumkin.
- **Chiqish:** `{ value }` (tozalangan ma'lumot) yoki `{ error }` (o'zbekcha xabar).
- Frontend'da shu qoidalar `frontend/js/seller.js` dagi `validateSellerForm` da ham bor, lekin asosiy himoya backend'da.

### 4.6. `addItem` — savatga qo'shish
Fayl: `backend/src/controllers/cartController.js`
- **Kirish:** `product_id`, `quantity` (berilmasa 1).
- **Mantiq:** mahsulot borligini va omborda yetarliligini tekshiradi (savatdagi soni bilan birga). `UNIQUE(user_id, product_id)` tufayli bitta mahsulot savatda bitta qator bo'ladi, qayta qo'shilsa soni oshadi (ombordan oshmaydi).
- **Chiqish:** `201` "Savatga qo'shildi" yoki `400`/`404`.
- Savatda miqdorni o'zgartirish uchun alohida endpoint yo'q: faqat qo'shish va o'chirish bor.

### 4.7. `createOrder` — buyurtma berish (eng muhim funksiya)
Fayl: `backend/src/controllers/orderController.js`
- **Kirish:** `phone`, `address`, `comment` (ixtiyoriy).
- **Mantiq:**
  1. Tranzaksiyadan **oldin** `parseContact` telefonni `+998XXXXXXXXX` ko'rinishiga keltiradi (`normalizePhone`), manzil 5-300 belgi, izoh 500 belgigacha.
  2. `withTransaction` ichida savat va mahsulotlar `FOR UPDATE` bilan qulflanadi.
  3. Har qator uchun ombor tekshiriladi: bittasi yetmasa, hech narsa yozilmaydi.
  4. Jami summa **bazadagi narx** bo'yicha tiyinlarda (butun son) hisoblanadi.
  5. `orders` ga yoziladi (`payment_method` har doim `'cash'`), `order_items` ga qatorlar yoziladi, ombor kamaytiriladi, savat tozalanadi.
- **Chiqish:** `201` va `{ order_id, total }`; xato bo'lsa hammasi bekor qilinadi (rollback).

### 4.8. `cancelOrder` va `updateStatus` — bekor qilish va holat
Fayl: `backend/src/controllers/orderController.js`
- `cancelOrder`: xaridor faqat o'z buyurtmasini va faqat `pending` (kutilmoqda) holatida bekor qila oladi. Tranzaksiyada ombor qaytariladi (`restoreStock`) va holat `cancelled` bo'ladi.
- `updateStatus` (faqat admin): holat faqat oldinga o'tadi (`pending → paid → shipped → completed`). Admin bekor qilishi faqat `pending` yoki `paid` holatida mumkin, bunda ham ombor qaytariladi. Bekor qilingan buyurtma holatini o'zgartirib bo'lmaydi.

### 4.9. `uploadImage` va `detectImageType` — rasm yuklash
Fayllar: `backend/src/controllers/uploadController.js`, `backend/src/config/uploads.js`
- **Kirish:** `multipart/form-data`, `image` maydonida bitta fayl.
- **Mantiq:** fayl avval xotirada ushlanadi (3 MB gacha). `detectImageType` faylning birinchi baytlariga (**magic bytes**: har fayl turining boshidagi o'ziga xos "imzo") qarab faqat JPEG, PNG yoki WebP ni qabul qiladi. Fayl nomi tasodifiy 32 ta hex belgidan yasaladi, foydalanuvchi bergan nom ishlatilmaydi. Diskda bo'sh joy kam bo'lsa yozilmaydi.
- **Chiqish:** `201` va `{ url: '/uploads/<tasodifiy>.<ext>' }`; noto'g'ri turdagi fayl `400`, katta fayl `413`, limit tugasa `429`, joy yo'q bo'lsa `507`.

### 4.10. `issueTempPassword` va `forgotRequest` — parol tiklash
Fayllar: `backend/src/controllers/adminController.js`, `backend/src/controllers/authController.js`
- `forgotRequest` (hamma uchun): email qabul qiladi va `password_reset_requests` jadvaliga so'rov yozadi. Email bazada bormi-yo'qmi, javob har doim bir xil (`202`): begona odam "bu email ro'yxatdan o'tganmi" deb bila olmaydi.
- `issueTempPassword` (faqat admin): `crypto.randomInt` bilan 10 belgili vaqtinchalik parol yasaydi, bazaga faqat bcrypt xeshini yozadi, `must_change_password = 1` va muddatni (standart 24 soat) qo'yadi. Parolning o'zi faqat bir marta admin javobida qaytadi, logga yozilmaydi. Admin akkauntga vaqtinchalik parol berib bo'lmaydi.

### 4.11. `withTransaction` — tranzaksiya yordamchisi
Fayl: `backend/src/config/db.js`
- **Kirish:** `fn(conn)` funksiyasi.
- **Mantiq:** bitta ulanish oladi, `beginTransaction`, `fn` ni bajaradi, muvaffaqiyatda `commit`, xatoda `rollback`. MySQL **deadlock** (ikki tranzaksiya bir-birini kutib qolishi, xato kodi 1213) bo'lsa, 2 martagacha qayta urinadi.
- **Chiqish:** `fn` qaytargan natija.

### 4.12. Frontend: `apiFetch`, `escapeHtml` va "Yordam" paneli
- `apiFetch` (`frontend/js/api.js`): backend'ga so'rov yuboradi, tokenni sarlavhaga qo'yadi. `401` bo'lsa sessiyani tozalaydi; `403` va `PASSWORD_CHANGE_REQUIRED` bo'lsa `change-password.html` ga o'tkazadi.
- `escapeHtml` (`frontend/js/api.js`): `& < > " '` belgilarini xavfsiz ko'rinishga almashtiradi. Foydalanuvchi yozgan matn HTML'ga faqat shu orqali qo'yiladi.
- `findAnswer` (`frontend/js/help.js`): foydalanuvchi tanlagan yoki yozgan savolni tayyor `FAQ` ro'yxatidagi 7 ta savol bilan **aynan** solishtiradi (bo'sh joy, katta-kichik harf va apostrof farqi hisobga olinmaydi). Topilmasa "Tushunmadim. Quyidagi savollardan birini tanlang" deydi. Matn serverga yuborilmaydi va hech qanday AI ishlatilmaydi.

---

## 5. Ma'lumotlar bazasi

Baza nomi `internet_dokon`. Yangi baza `backend/sql/schema.sql` bilan yaratiladi. Mavjud bazaga o'zgarishlar `backend/sql/migration_*.sql` fayllari bilan qo'shiladi (**migratsiya**: eski ma'lumotni o'chirmasdan jadval tuzilishini yangilash skripti). Hamma jadvallar `utf8mb4` kodlashida (o'zbek harflari va emoji uchun).

### 5.1. 7 ta jadval

| # | Jadval | Nima saqlaydi | Muhim ustunlar |
|---|---|---|---|
| 1 | `users` | foydalanuvchilar | `email` (UNIQUE), `password_hash`, `role`, `seller_status`, `must_change_password`, `temp_password_expires_at`, `shop_name` |
| 2 | `categories` | kategoriyalar | `name` (UNIQUE) |
| 3 | `products` | mahsulotlar | `price DECIMAL(10,2)`, `stock_qty`, `category_id` → categories, `seller_id` → users, `image_url` |
| 4 | `cart_items` | savat | `user_id`, `product_id`, `quantity`; `UNIQUE(user_id, product_id)` |
| 5 | `orders` | buyurtmalar | `user_id`, `total_price`, `phone`, `address`, `comment`, `payment_method`, `status` |
| 6 | `order_items` | buyurtma qatorlari | `order_id`, `product_id`, `quantity`, `price` (sotib olingan paytdagi narx) |
| 7 | `password_reset_requests` | parol tiklash so'rovlari | `email`, `user_id` (NULL bo'lishi mumkin), `status` (`open`/`done`), `handled_at` |

Izoh: `deploy.sh` serverda yana bitta texnik jadval `deploy_migrations` yaratadi (qaysi migratsiya qo'llanganini eslab qolish uchun). U `schema.sql` da yo'q va do'kon mantiqiga tegishli emas.

Bog'lanishlar (FOREIGN KEY):

```
users 1───* products (seller_id)        categories 1───* products (category_id)
users 1───* cart_items ───* products
users 1───* orders 1───* order_items *─── products
users 1───* password_reset_requests (user_id, foydalanuvchi o'chsa NULL bo'ladi)
```

Nega `order_items.price` alohida saqlanadi? Sotuvchi keyin narxni o'zgartirsa, eski buyurtmadagi narx o'zgarmasligi uchun.

### 5.2. Yangi qo'shilgan ustunlar va migratsiyalar

| Ustun | Jadval | Ma'nosi | Migratsiya fayli |
|---|---|---|---|
| `must_change_password` | users | 1 bo'lsa: vaqtinchalik parol bilan kirgan, avval yangi parol o'rnatishi shart | `migration_20261216_must_change_password.sql` |
| `temp_password_expires_at` | users | vaqtinchalik parol tugash vaqti | `migration_20261216_must_change_password.sql` |
| `shop_name` | users | sotuvchining do'kon nomi (3-60 belgi), saytda sotuvchi nomi sifatida chiqadi | `migration_20261216_shop_name.sql` |
| `phone`, `address`, `comment`, `payment_method` | orders | yetkazib berish ma'lumoti va to'lov usuli | `migration_20261216_order_contact.sql` |
| butun jadval | password_reset_requests | parol tiklash navbati | `migration_20261217_reset_requests.sql` |

Muhim fakt: `orders.payment_method` ustuni `ENUM('cash')`, ya'ni bazada **faqat bitta qiymat** — naqd pul (`backend/sql/schema.sql`). Karta yoki onlayn to'lov uchun bazada joy ham yo'q.

Buyurtma holatlari (`orders.status`): `pending` (kutilmoqda), `paid` (to'langan), `shipped` (jo'natilgan), `completed` (yakunlangan), `cancelled` (bekor qilingan). `paid` holatini admin qo'lda qo'yadi (naqd pul olingandan keyin); avtomatik to'lov tekshiruvi yo'q.

---

## 6. Asosiy jarayonlar

### 6.1. Ro'yxatdan o'tish
1. `frontend/register.html` formasi `POST /api/auth/register` ga yuboradi.
2. Backend tekshiradi (4.1-bo'lim), parolni bcrypt bilan xeshlaydi, `customer` rolida yozadi.
3. Darhol token qaytadi, foydalanuvchi tizimga kirgan bo'ladi.
- Emailni tasdiqlash (xat yuborish) **yo'q**: istalgan to'g'ri shakldagi email bilan ro'yxatdan o'tish mumkin.
- Bitta IP dan soatiga 20 tagacha ro'yxatdan o'tish urinishi (`registerLimit`, `backend/src/middleware/rateLimit.js`).

### 6.2. JWT (kirish tokeni)
**JWT (JSON Web Token)**: server imzolagan qisqa matn. Unda foydalanuvchi `id`, `role`, parol izi `pv` va sessiya boshlangan vaqt `at` bor. Imzo `JWT_SECRET` kaliti bilan qo'yiladi, shuning uchun tokenni soxtalashtirib bo'lmaydi.
- Yaratish: `generateToken` (`backend/src/controllers/authController.js`). Algoritm HS256, muddat `.env` dagi `JWT_EXPIRES_IN` (berilmasa `7d`).
- Saqlash: brauzerning `localStorage` ida (`saveSession`, `frontend/js/api.js`).
- Yuborish: har so'rovda `Authorization: Bearer <token>` (`apiFetch`).
- Yangilash: har sahifada `GET /api/auth/me` yangi token beradi, lekin sessiya boshidan 30 kun o'tgach yangilanmaydi (`MAX_SESSION_SECONDS`).
- Bekor qilish: parol o'zgarsa `pv` izi o'zgaradi va eski tokenlar ishlamay qoladi (`passwordVersion`, `backend/src/middleware/auth.js`).
- Production'da `JWT_SECRET` 32 belgidan qisqa bo'lsa server umuman ishga tushmaydi (`backend/server.js`).

### 6.3. Rollar va sotuvchi bo'lish
1. Xaridor "Sotuvchi bo'lish" tugmasini bosadi → `PUT /api/auth/become-seller` → `seller_status = 'pending'`. Rol hali o'zgarmaydi.
2. Admin panelida ariza ko'rinadi (`GET /api/auth/seller-requests`).
3. Admin tasdiqlasa: `role = 'seller'`, `seller_status = 'approved'`. Rad etsa: `seller_status = 'rejected'`.
4. Admin keyin sotuvchilikni bekor qilishi (`revoke`) yoki rad etilgan arizani qayta ko'rib chiqishga qaytarishi (`reconsider`) mumkin (`backend/src/controllers/adminController.js`).
- Rol tokenda ham bor, lekin huquq tekshiruvi har safar **bazadagi hozirgi rol** bo'yicha (`requireAuth`). Shuning uchun bekor qilingan sotuvchi qayta kirmasa ham darhol huquqini yo'qotadi.
- Birinchi admin faqat SQL orqali tayinlanadi (`README.md`, "Birinchi admin").

### 6.4. Parol so'rovi va vaqtinchalik parol
Email yuborish yo'qligi uchun parol tiklash admin orqali:
1. Foydalanuvchi `frontend/login.html` dagi "Parolni unutdim" orqali email yuboradi → `POST /api/auth/forgot-request`. Javob har doim bir xil: "So'rov qabul qilindi. Admin siz bilan bog'lanadi."
2. So'rov `password_reset_requests` jadvaliga tushadi. Bir email uchun ochiq so'rov bo'lsa, yangisi yaratilmaydi. Admin akkaunti uchun so'rov yozilmaydi.
3. Admin "Parol so'rovlari" bo'limida ro'yxatni ko'radi. U yerda eslatma bor: "Vaqtinchalik parolni berishdan oldin foydalanuvchini telefon orqali tasdiqlang." (`frontend/admin.html`).
4. Admin foydalanuvchini qidirib (`GET /api/auth/users?q=`) vaqtinchalik parol beradi → `POST /api/auth/users/:id/temp-password`. Shu foydalanuvchining ochiq so'rovlari avtomatik yopiladi.
5. Foydalanuvchi vaqtinchalik parol bilan kiradi → `change-password.html` ga yo'naltiriladi. Yangi parol qo'ymaguncha boshqa hech qayerga kira olmaydi (`403 PASSWORD_CHANGE_REQUIRED`).
6. Vaqtinchalik parol muddati (standart 24 soat, `TEMP_PASSWORD_TTL_HOURS`) o'tsa, u bilan kirib bo'lmaydi.

### 6.5. Savat
- Faqat tizimga kirgan foydalanuvchi uchun (`router.use(requireAuth)`, `backend/src/routes/cartRoutes.js`).
- Savat bazada saqlanadi (`cart_items`), brauzerda emas: boshqa qurilmadan kirsa ham savat saqlanib qoladi.
- Qo'shishda ombor tekshiriladi, lekin ombordan hech narsa "band qilinmaydi". Haqiqiy tekshiruv buyurtma paytida.

### 6.6. Buyurtma tranzaksiyasi
**Tranzaksiya**: bir nechta SQL amalini bitta butun qilib bajarish. Hammasi muvaffaqiyatli bo'lsa saqlanadi (`commit`), bittasi xato bo'lsa hammasi bekor (`rollback`).

`createOrder` ichida (`backend/src/controllers/orderController.js`):
```
telefon/manzil tekshiruvi (tranzaksiyadan OLDIN)
BEGIN
  savat + mahsulotlarni FOR UPDATE bilan qulflash
  har qator uchun ombor yetarlimi?  → yo'q bo'lsa ROLLBACK
  summa = bazadagi narx × miqdor (tiyinlarda)
  INSERT orders (payment_method = 'cash')
  INSERT order_items + UPDATE products SET stock_qty = stock_qty - miqdor
  DELETE cart_items
COMMIT
```
- `FOR UPDATE`: o'qilgan qatorlarni tranzaksiya tugaguncha boshqalar o'zgartira olmaydi. Ikki xaridor bir vaqtda oxirgi mahsulotni olmoqchi bo'lsa, ikkinchisi birinchisi tugashini kutadi va keyin "omborda yetarli emas" javobini oladi.
- Qo'shimcha himoya: `UPDATE ... WHERE stock_qty >= ?` ombor manfiy bo'lib ketishiga yo'l qo'ymaydi.
- Bu xatti-harakat testda tekshirilgan: `backend/tests/inventory.test.js`, "parallel buyurtmalar: stock=1, ikki mijoz bir vaqtda - aynan biri 201, ombor 0".

### 6.7. Rasm yuklash
1. Sotuvchi formada rasm tanlaydi. Frontend uni `POST /api/uploads` ga yuboradi (`uploadImage`, `frontend/js/api.js`).
2. Backend tartibi (`backend/src/routes/uploadRoutes.js`): token → rol (sotuvchi yoki admin) → soatlik limit (30 urinish) → sutkalik kvotalar (foydalanuvchiga 20, hammaga 500) → faylni o'qish → tekshirish.
3. Magic bytes bo'yicha tur aniqlanadi, tasodifiy nom beriladi, papkaga yoziladi (`flag: 'wx'`: mavjud faylning ustidan yozilmaydi).
4. Javobdagi `url` mahsulot formasidagi `image_url` ga qo'yiladi va mahsulot saqlanadi.
5. Production'da rasmlarni Express emas, nginx beradi (`deploy/nginx/uploads-location.conf.snippet`).
6. Mahsulot o'chirilsa yoki rasmi almashtirilsa, eski fayl o'chiriladi (agar boshqa mahsulot uni ishlatmasa) — `cleanupLocalImage`, `backend/src/controllers/productController.js`.

### 6.8. Bekor qilish
- Xaridor: `PUT /api/orders/:id/cancel`, faqat o'z buyurtmasi va faqat `pending` holatida. Boshqa odamning buyurtmasi uchun `404` (bunday buyurtma borligi ham aytilmaydi).
- Admin: `PUT /api/orders/:id/status` bilan `cancelled`, faqat `pending` yoki `paid` holatida (jo'natilgan tovar omborga "qaytib qolmasligi" uchun).
- Ikkala holatda ham tranzaksiya ichida ombor qaytariladi (`restoreStock`).

---

## 7. Xavfsizlik

Har bir himoya uchun: nima, qanday va qayerda. Oxirida halol cheklovlar ro'yxati.

### 7.1. SQL Injection
**SQL Injection**: foydalanuvchi forma orqali SQL buyrug'ini "kiritib", bazani buzishi yoki o'g'irlashi.
- Himoya: hamma qiymatlar **parametrli so'rov** bilan uzatiladi: SQL'da `?` belgisi, qiymat alohida massivda (`execute(sql, params)`, `backend/src/config/db.js`). Qiymat hech qachon SQL matniga yopishtirilmaydi.
- SQL matniga qo'yiladigan bir nechta joy bor, lekin ular foydalanuvchi matni emas: saralash faqat `SORTS` oq ro'yxatidan, `LIMIT`/`OFFSET` tekshirilgan butun sonlar (`backend/src/controllers/productController.js`), `MAX_LIST_ROWS` doimiy son (`backend/src/config/limits.js`).
- Qidiruvda `LIKE` belgilari (`%`, `_`, `\`) ham ekranlanadi.

### 7.2. XSS
**XSS (Cross-Site Scripting)**: hujumchi mahsulot nomi yoki izohga `<script>` yozib, boshqa foydalanuvchi brauzerida o'z kodini ishga tushirishi.
- Himoya: foydalanuvchi matni HTML'ga faqat `escapeHtml()` orqali qo'yiladi (`frontend/js/api.js`). "Yordam" paneli esa umuman `innerHTML` ishlatmaydi, faqat `textContent` (`frontend/js/help.js`).
- Rasm manzili faqat `https://`, `/uploads/...` yoki `/assets/demo/...` bo'lishi mumkin: `javascript:` kabi xavfli manzillar backend'da rad etiladi (`validateProduct`).

### 7.3. Parollar: bcrypt
**Xesh**: paroldan bir tomonlama hisoblangan "iz". Izdan parolni qaytarib olib bo'lmaydi.
- Parollar `bcryptjs` bilan xeshlanadi (10 raund), bazada faqat `password_hash` saqlanadi. Admin ham foydalanuvchi parolini ko'ra olmaydi.
- bcrypt har parolga tasodifiy "tuz" (salt) qo'shadi: ikki kishining paroli bir xil bo'lsa ham xeshlari har xil.
- Parol 8 belgidan qisqa yoki 72 baytdan uzun bo'lsa rad etiladi (bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi).

### 7.4. Rate limit (so'rov tezligini cheklash)
**Rate limit**: bir manbadan ma'lum vaqtda keladigan so'rovlar sonini cheklash (parolni taxmin qilish va spamga qarshi). Oshsa `429` javobi qaytadi.

Backend (xotirada, yangi paketsiz):

| Nima | Chegara | Fayl |
|---|---|---|
| Kirish (login) | IP+email bo'yicha 15 daqiqada 10 ta xato urinish; bitta IP dan 50 ta | `backend/src/middleware/loginRateLimit.js` |
| Ro'yxatdan o'tish | IP bo'yicha soatiga 20 | `backend/src/middleware/rateLimit.js` |
| Parol almashtirish | foydalanuvchiga 15 daqiqada 10 | `backend/src/middleware/rateLimit.js` |
| Parolni unutdim | IP bo'yicha soatiga 5, bitta email uchun soatiga 3 | `backend/src/middleware/rateLimit.js` |
| Vaqtinchalik parol berish | adminga soatiga 20 | `backend/src/middleware/rateLimit.js` |
| Rasm yuklash | soatiga 30 urinish, sutkasiga 20 fayl (foydalanuvchi), 500 fayl (hammasi) | `backend/src/middleware/rateLimit.js` |

nginx (shablonda): umumiy `/api/` uchun IP'ga soniyasiga 20 so'rov; login, ro'yxatdan o'tish, parol so'rovlari uchun daqiqasiga 20 (`deploy/nginx/sakuramori.uz.conf`).

### 7.5. CORS
**CORS**: brauzer boshqa saytdan bizning API'ga so'rov yuborishiga ruxsat beriladimi yoki yo'qmi, degan qoida.
- `.env` dagi `CORS_ORIGINS` ro'yxatidagi manzillarga ruxsat (`backend/src/app.js`). Bo'sh bo'lsa hammaga ochiq (faqat development uchun).
- Production'da `CORS_ORIGINS` bo'sh bo'lsa server ishga tushmaydi (`backend/server.js`).

### 7.6. `.env` va maxfiy sozlamalar
- Baza paroli va `JWT_SECRET` kodda emas, `backend/.env` faylida. Bu fayl `.gitignore` da, Git'ga tushmaydi. Repoda faqat namuna `backend/.env.example`.
- `deploy.sh` `.env` ni 600 ruxsat bilan yaratadi (faqat egasi o'qiydi) va `JWT_SECRET` ni tasodifiy yasaydi (`DEPLOY.md`).
- Xato xabarlarida ichki tafsilot chiqmaydi: `500` da mijozga faqat "Serverda kutilmagan xatolik yuz berdi" boradi, SQL matni va parol logga ham yozilmaydi (`backend/src/middleware/errorHandler.js`). So'rov logida token, email, IP yozilmaydi (`backend/src/middleware/requestLog.js`).

### 7.7. Rasm yuklash tekshiruvi
- Fayl turi kengaytma yoki brauzer aytgan turga qarab EMAS, faylning birinchi baytlariga (magic bytes) qarab aniqlanadi: `detectImageType` (`backend/src/config/uploads.js`).
- Hajm 3 MB gacha, bitta so'rovda bitta fayl (`multer` limitlari).
- Fayl nomi tasodifiy: `crypto.randomBytes(16)` → 32 hex belgi. `../` kabi yo'l hujumi mumkin emas.
- nginx faqat `/uploads/<32 hex>.(jpg|png|webp)` shaklidagi nomlarni beradi, qattiq `Content-Security-Policy: default-src 'none'; sandbox` va `nosniff` sarlavhasi bilan (`deploy/nginx/uploads-location.conf.snippet`).
- Disk to'lib ketmasligi uchun bo'sh joy kam bo'lsa yuklash rad etiladi (`checkFreeSpace`, standart 2048 MB).

### 7.8. nginx sarlavhalari va sozlamalari
`deploy/nginx/headers.conf.snippet`:
- `X-Content-Type-Options: nosniff` — brauzer fayl turini "taxmin" qilmasin.
- `X-Frame-Options: DENY` — saytni boshqa sayt ichiga (iframe) joylab aldab bo'lmasin.
- `Referrer-Policy: strict-origin-when-cross-origin` — boshqa saytga to'liq manzil yuborilmasin.
- `Permissions-Policy` — kamera, mikrofon, joylashuv, to'lov API'lari o'chirilgan.
- `Strict-Transport-Security: max-age=300` (HSTS) — brauzer saytga faqat HTTPS bilan kirsin. Ataylab 5 daqiqadan boshlangan, keyin bosqichma-bosqich oshirish rejalashtirilgan.

`deploy/nginx/sakuramori.uz.conf`: `server_tokens off` (nginx versiyasi yashiriladi), nuqta bilan boshlanadigan fayllar (`.env`, `.git`) va `.md`, `.sql`, `.sh` kabi ichki fayllar uchun `404`, JSON so'rov hajmi 200 KB gacha (rasm yuklashda 4 MB).

### 7.9. Halol cheklovlar (bilib qo'ying va so'rashsa ochiq ayting)

| Cheklov | Tafsilot | Qayerda ko'rinadi |
|---|---|---|
| Email tasdiqlanmaydi | Ro'yxatdan o'tishda xat yuborilmaydi; email haqiqiy egasiniki ekanligi tekshirilmaydi | `register`, `authController.js` |
| Parol tiklash qo'lda | Email/SMS yo'q; admin foydalanuvchini telefon orqali tasdiqlab, vaqtinchalik parol beradi | `adminController.js`, `frontend/admin.html` |
| Xizmat alohida tizim foydalanuvchisida emas | systemd unit `User=$(id -un)` — `deploy.sh` ni ishga tushirgan foydalanuvchi nomidan ishlaydi. Alohida `dokon` foydalanuvchisi va qattiq "sandbox" hali **reja**: shablon tayyor, lekin o'rnatilmagan | `deploy.sh`, `deploy/systemd/10-sandbox.conf`, `docs/OPS.md` 18.2 |
| HTML sahifalarda CSP yo'q | nginx shablonida faqat `/uploads/` uchun CSP bor. Sahifalar uchun CSP faqat "Report-Only" tavsiya sifatida hujjatda | `deploy/nginx/`, `docs/OPS.md` 7.2 |
| Token `localStorage` da | XSS bo'lsa token o'g'irlanishi mumkin; shuning uchun `escapeHtml` qat'iy ishlatiladi. "Hamma qurilmalardan chiqish" tugmasi yo'q (faqat parolni almashtirish eski tokenlarni bekor qiladi) | `frontend/js/api.js` |
| Rate limit xotirada | Server qayta ishga tushsa hisoblar nolga tushadi; bir nechta jarayon orasida bo'linmaydi | `rateLimit.js`, `loginRateLimit.js` izohlari |
| Rasm qayta kodlanmaydi | Faqat birinchi baytlar tekshiriladi; rasm ichidagi metama'lumot (EXIF) o'chirilmaydi. Xavf nginx sarlavhalari bilan kamaytirilgan | `backend/src/config/uploads.js` |
| HSTS qisqa | `max-age=300` (5 daqiqa), hali oshirilmagan | `deploy/nginx/headers.conf.snippet` |
| Frontend uchun avtomatik test yo'q | 295 ta test faqat backend uchun; frontend qo'lda sinaladi | `backend/tests/` |
| Onlayn to'lov yo'q | Faqat naqd; "Karta" tugmasi o'chirilgan | `frontend/js/cart.js`, `schema.sql` |

---

## 8. 15 ta qiyin savol va qisqa javoblar

Javoblar og'zaki aytishga mo'ljallangan: avval bir jumlada asosiy fikr, keyin "qayerda" degan savolga fayl nomi.

**1. Nega React yoki Vue emas, oddiy JavaScript?**
Loyiha o'quv loyihasi: men brauzer asoslarini (DOM, `fetch`, hodisalar) framework'siz tushunmoqchi edim. Build qadami yo'q, fayllar qanday yozilgan bo'lsa shunday ishlaydi. Har sahifaga bitta JS fayl, umumiy qism `frontend/js/api.js` da. Kamchiligi: kod ko'paysa React qulayroq bo'lardi; bu kelajak uchun yaxshilash varianti.

**2. Parollar qanday saqlanadi? Admin parolimni ko'ra oladimi?**
Yo'q. Bazada parolning o'zi emas, faqat bcrypt xeshi (`password_hash`) saqlanadi; xeshdan parolni qaytarib bo'lmaydi. Vaqtinchalik parol ham bazaga xesh ko'rinishida yoziladi va adminga faqat bir marta ko'rsatiladi. Qayerda: `backend/src/controllers/authController.js` (`register`, `changePassword`), `backend/src/controllers/adminController.js` (`issueTempPassword`).

**3. SQL injection'dan qanday himoyalangansiz?**
Hamma SQL so'rovlar parametrli: matnda `?`, qiymatlar alohida beriladi, shuning uchun foydalanuvchi matni hech qachon SQL buyrug'i bo'lib qolmaydi. Saralash faqat oq ro'yxatdan (`SORTS`), sahifa raqamlari butun songa aylantiriladi. Qayerda: `backend/src/config/db.js` (`execute`), `backend/src/controllers/productController.js` (`getAll`).

**4. Ikki xaridor bir vaqtda oxirgi mahsulotni sotib olsa nima bo'ladi?**
Faqat bittasi oladi. Buyurtma tranzaksiyada bajariladi va mahsulot qatori `FOR UPDATE` bilan qulflanadi: ikkinchisi kutadi, keyin "omborda yetarli emas" xabarini oladi, ombor manfiy bo'lmaydi. Qayerda: `backend/src/controllers/orderController.js` (`createOrder`), test: `backend/tests/inventory.test.js` ("parallel buyurtmalar").

**5. Brauzerda narxni o'zgartirib, arzonga sotib olsa bo'ladimi?**
Yo'q. Buyurtma summasi mijoz yuborgan narxdan emas, bazadagi `products.price` dan hisoblanadi. Mijoz faqat telefon, manzil va izoh yuboradi. Qayerda: `createOrder` (`backend/src/controllers/orderController.js`), test: `backend/tests/inventory.test.js` ("narx mijozdan emas, bazadan olinadi").

**6. JWT nima? Token o'g'irlansa nima bo'ladi?**
JWT — server imzolagan kirish "chiptasi", unda foydalanuvchi id, rol va parol izi bor; imzo `JWT_SECRET` bilan, shuning uchun uni soxtalashtirib bo'lmaydi. Token muddati cheklangan (standart 7 kun, eng ko'pi 30 kunlik sessiya). O'g'irlansa: foydalanuvchi parolini almashtirsa, barcha eski tokenlar darhol ishlamay qoladi. Halol cheklov: token `localStorage` da turadi, shuning uchun XSS'ga qarshi `escapeHtml` qat'iy ishlatiladi. Qayerda: `backend/src/middleware/auth.js` (`requireAuth`, `passwordVersion`), `frontend/js/api.js`.

**7. Sotuvchi boshqa sotuvchining mahsulotini o'zgartira yoki o'chira oladimi?**
Yo'q. Tahrirlash va o'chirishdan oldin `seller_id` tekshiriladi: egasi bo'lmasa `403` "Bu mahsulot sizga tegishli emas". Faqat admin hamma mahsulotni boshqaradi. Rol ham tokendan emas, har safar bazadan olinadi. Qayerda: `backend/src/controllers/productController.js` (`update`, `remove`), testlar: `backend/tests/products.test.js` ("begona sotuvchi 403"), `backend/tests/security.test.js` ("token ichidagi rol emas, bazadagi rol ishlatiladi").

**8. Rasm o'rniga zararli fayl yuklasa nima bo'ladi?**
Fayl turi nomiga qarab emas, birinchi baytlariga (magic bytes) qarab aniqlanadi: faqat JPEG, PNG, WebP o'tadi, `.png` deb nomlangan matn yoki SVG rad etiladi. Nom tasodifiy beriladi, hajm 3 MB gacha, nginx rasmlarni qattiq CSP va `nosniff` bilan beradi. Halol cheklov: rasm qayta kodlanmaydi. Qayerda: `backend/src/config/uploads.js` (`detectImageType`), `backend/src/controllers/uploadController.js`, `deploy/nginx/uploads-location.conf.snippet`, test: `backend/tests/uploads.test.js`.

**9. Foydalanuvchi parolini unutsa-chi? Email yuborilmaydimi?**
Email yuborish tizimi yo'q. Foydalanuvchi "Parolni unutdim" orqali so'rov qoldiradi, admin uni telefon orqali tasdiqlab, 24 soatlik vaqtinchalik parol beradi; kirgach yangi parol qo'yishga majbur. Javob har doim bir xil bo'lgani uchun begona odam email ro'yxatdan o'tganini bila olmaydi. Qayerda: `forgotRequest` (`backend/src/controllers/authController.js`), `issueTempPassword` (`backend/src/controllers/adminController.js`), `frontend/login.html`, `frontend/change-password.html`.

**10. "Yordam" chati sun'iy intellektmi?**
Yo'q. Bu 7 ta tayyor savol va oldindan yozilgan javoblar ro'yxati. Foydalanuvchi savolni tanlaydi yoki yozadi, kod uni ro'yxatdagi savol bilan aynan solishtiradi; topilmasa "Tushunmadim" deydi. Matn serverga ham yuborilmaydi. AI yordamchi faqat kelajak rejasi. Qayerda: `frontend/js/help.js` (`FAQ`, `findAnswer`).

**11. Onlayn to'lov (Click, Payme, karta) bormi?**
Yo'q. Hozir faqat yetkazib berilganda naqd pul: backend har buyurtmaga `payment_method = 'cash'` yozadi, bazada ustun `ENUM('cash')`. Savat sahifasidagi "Karta" tugmasi o'chirilgan, yonida "tez orada" yozuvi bor. `paid` holatini admin naqd pul olgach qo'lda qo'yadi. Onlayn to'lov va AI — kelajak rejalari. Qayerda: `createOrder` (`backend/src/controllers/orderController.js`), `backend/sql/schema.sql`, `frontend/js/cart.js`.

**12. Sayt serverda qanday ishlaydi? Server o'chib-yonsa-chi?**
Backend `internet-dokon` nomli systemd xizmati sifatida ishlaydi: server qayta yuklansa o'zi yonadi, yiqilsa 5 soniyadan keyin qayta ishga tushadi. Oldida nginx turadi: sahifa va rasmlarni o'zi beradi, `/api/` ni backend'ga uzatadi. Backend faqat `127.0.0.1` da tinglaydi, tashqaridan to'g'ridan-to'g'ri ochiq emas. O'rnatish va yangilash bitta buyruq: `./deploy.sh`. Sayt manzili: `[TO'LDIRING]`. Qayerda: `deploy.sh`, `deploy/nginx/sakuramori.uz.conf`, `backend/src/config/host.js`, `DEPLOY.md`.

**13. Testlar bormi? Ular haqiqiy bazani buzib qo'ymaydimi?**
295 ta avtomatik test bor (27 fayl), Node.js ichki `node:test` bilan, qo'shimcha paketsiz. Testlar faqat nomi `_test` bilan tugaydigan alohida bazada ishlaydi; aks holda yoki `NODE_ENV=production` bo'lsa darhol to'xtaydi. Har test o'z ma'lumotini `wave_test_` prefiksi bilan yaratadi va oxirida o'chiradi. GitHub'da har pull request va `main` ga push'da testlar avtomatik ishlaydi. Qayerda: `backend/tests/helpers/index.js`, `backend/tests/guard.test.js`, `.github/workflows/test.yml`.

**14. Loyihani o'zingiz yozdingizmi? AI ishlatdingizmi?**
(Halol javob tavsiyasi.) Ha, AI yordamchidan foydalandim (vibe-kodlash). Lekin qoidalarni men belgiladim (`CLAUDE.md`): parametrli SQL, `escapeHtml`, har o'zgarishga test, faqat alohida test bazasi, maxfiy fayllarni commit qilmaslik. Har bir qismni tushuntira olaman: masalan buyurtma tranzaksiyasi `createOrder` da qanday ishlashini ko'rsataman. O'zgarishlar tarixi Git'da (`git log`) va `docs/HISTORY.md` da.

**15. Loyihaning eng zaif joyi nima? Nimani yaxshilagan bo'lardingiz?**
Halol ro'yxat: email tasdiqlanmaydi; parol tiklash admin orqali qo'lda; onlayn to'lov yo'q; backend xizmati hali alohida tizim foydalanuvchisida ishlamaydi (shablon tayyor, `deploy/systemd/10-sandbox.conf`, reja `docs/OPS.md` 18.2); HTML sahifalarda CSP hali yoqilmagan; rate limit xotirada, server qayta yonsa nolga tushadi; frontend uchun avtomatik test yo'q. Keyingi qadamlar: email tasdiqlash, onlayn to'lov integratsiyasi, alohida `dokon` foydalanuvchisi va sandbox, CSP, AI yordamchi.
