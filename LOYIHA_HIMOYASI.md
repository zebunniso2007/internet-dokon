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
- **287 ta avtomatik test**, 25 ta test faylida (`backend/tests/*.test.js`).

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
│   └── tests/             287 ta avtomatik test (25 fayl) va helpers/index.js
├── frontend/
│   ├── *.html             15 ta sahifa (bosh sahifa, mahsulot, savat, buyurtmalar, profil, kirish,
│   │                      ro'yxatdan o'tish, parolni almashtirish, sotuvchi, admin va 5 ta ma'lumot sahifasi)
│   ├── css/style.css      butun dizayn tizimi (ranglar :root o'zgaruvchilarida)
│   ├── js/                har sahifaga bitta skript; api.js markaziy (fetch, token, escapeHtml)
│   └── assets/            ikonkalar, shriftlar, demo rasmlar
├── deploy/
│   ├── nginx/             nginx shabloni (sakuramori.uz.conf) va snippet'lar (sarlavhalar, proxy, rasmlar)
│   └── systemd/           10-sandbox.conf: xizmatni cheklash SHABLONI (hali o'rnatilmagan, 7-bo'limga qarang)
├── scripts/               backup-db.sh, backup-offsite.sh, publish-frontend.sh, bump-version.sh, make-demo-images.py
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
