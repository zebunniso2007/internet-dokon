# Internet do'kon

Universitetning "Individual loyiha" fani uchun oddiy internet do'kon (kiyim-kechak va oziq-ovqat). Xaridorlar mahsulotlarni ko'radi, savatga qo'shadi va buyurtma beradi. Foydalanuvchilar sotuvchi bo'lish uchun ariza topshiradi, admin uni tasdiqlaydi.

## Talablar

- Node.js 22 (LTS; `npm test` uchun 22.9 yoki yangiroq)
- MySQL 8 (yoki 5.7+)
- Frontend uchun oddiy statik server: `python3` yoki VS Code Live Server

## O'rnatish

### 1. Ma'lumotlar bazasi

```bash
mysql -u root -p < backend/sql/schema.sql       # internet_dokon bazasi va jadvallar
mysql -u root -p < backend/sql/seed.sql         # ixtiyoriy: kategoriyalar (takroran ishga tushirsa bo'ladi)
```

Eslatma: `schema.sql` bazani yaratadi, lekin jadvallarni `IF NOT EXISTS` siz yaratadi. Baza yoki jadvallar allaqachon mavjud bo'lsa, avval `SHOW TABLES;` bilan tekshiring, aks holda xato chiqadi.

### 2. Backend sozlamalari

```bash
cd backend
cp .env.example .env
```

`backend/.env` faylida quyidagilarni to'ldiring:

| O'zgaruvchi | Izoh |
|---|---|
| `PORT` | Server porti (standart `5000`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL ulanish ma'lumotlari |
| `JWT_SECRET` | Uzun tasodifiy qator (tavsiya: kamida 32 belgi) |
| `JWT_EXPIRES_IN` | Token muddati, masalan `7d` |

`.env` faylini Git'ga qo'shmang.

### 3. Paketlarni o'rnatish va serverni ishga tushirish

```bash
npm install
npm run dev      # http://localhost:5000 (nodemon bilan)
```

Tekshirish: `http://localhost:5000/` manzili `Internet do'kon API (MySQL) ishlayapti` xabarini qaytarishi kerak.

### 4. Frontend'ni ishga tushirish

Ikkinchi terminalda:

```bash
cd frontend
python3 -m http.server 8080      # http://localhost:8080
```

Yoki VS Code'da `frontend/index.html` ni **Live Server** bilan oching. Frontend backend manziliga `frontend/js/api.js` dagi `API_BASE` orqali murojaat qiladi.

### API manzili (`/api` li va `/api` siz ko'rinish)

`frontend/js/config.js` manzilni o'zi tanlaydi, qo'lda o'zgartirish shart emas:

| Qanday ochildi | Frontend backend'ga qayerga murojaat qiladi |
|---|---|
| Lokal statik server: `http.server` (8080) yoki Live Server (5500) | `http://<host>:5000/api` (`/api` siz sozlama, backend alohida 5000-portda) |
| Server yoki lokal nginx (80/443 port) | `/api` (bitta manzil, nginx so'rovni backend'ga uzatadi) |

- Boshqa portda statik server ishlatsangiz, `config.js` dagi portlar ro'yxatiga qo'shing.
- Telefondan lokal tarmoq orqali sinash uchun backend'ni `HOST=0.0.0.0` bilan ishga tushiring (standart holatda faqat shu kompyuterdan ochiladi).
- Backend alohida domenda bo'lsa: `config.js` ga to'liq manzil yozing yoki `API_BASE=https://api.dokon.uz/api ./deploy.sh`.

### Bir buyruq bilan demo

**JONLI (production) serverda ishlatmang**, u yer uchun `./deploy.sh` bor. Bu skript faqat o'z kompyuteringizda (Linux/macOS, Node 22+, ishlab turgan MySQL/MariaDB) sinab ko'rish uchun:

```bash
./scripts/setup-demo.sh          # yordam: ./scripts/setup-demo.sh --help
```

- `npm ci` qiladi, `backend/.env` yo'q bo'lsa yaratadi (MySQL foydalanuvchi va parolni so'raydi), bazani tayyorlaydi, demo mahsulotlarni qo'shadi va ishga tushirish buyruqlarini ko'rsatadi. Keyin saytni `http://localhost:8080` da oching.
- Qayta ishga tushirsa bo'ladi: mavjud `.env` o'zgarmaydi. Bazada ma'lumot bo'lsa, demo mahsulot so'ramasdan qo'shilmaydi.
- `NODE_ENV=production` bo'lsa, `internet-dokon` systemd xizmati bor kompyuterda yoki MySQL boshqa kompyuterda bo'lsa, skript ishlamaydi.
- Linux'da `root` parolsiz (`sudo mysql`) bo'lsa, alohida foydalanuvchi oching; ulanish bo'lmasa skript tayyor buyruqni ko'rsatadi.

## Birinchi admin

Admin rolini faqat SQL orqali beriladi. Avval `register.html` orqali oddiy akkaunt oching, so'ng:

```sql
UPDATE users SET role = 'admin' WHERE email = 'sizning@emailingiz.com';
```

Keyin saytdan qayta kiring, "Admin" bo'limi ko'rinadi.

## Demo ma'lumot

**`backend/sql/seed_demo.sql` faylini JONLI (production) serverda ishga tushirmang. Faqat lokal/sinov bazasi uchun.**

Sayt bo'sh ko'rinmasligi uchun 18 ta tayyor mahsulot (Elektronika, Kiyim, Oziq-ovqat) bor. `schema.sql` dan keyin ishga tushiring:

```bash
mysql -u root -p < backend/sql/seed_demo.sql
```

- Takroran ishga tushirsa xato bermaydi va mahsulotlarni ikki marta qo'shmaydi.
- Mahsulotlar `demo_seller` akkauntiga bog'lanadi: unga parol bilan kirib bo'lmaydi.
- Rasmlar loyiha ichida: `frontend/assets/demo/` (frontend'ni `frontend/` papkasidan oching, shunda `/assets/demo/...` ishlaydi). Qayta yasash: `python3 -I scripts/make-demo-images.py` (faqat Pillow kerak, u loyiha bog'liqligi emas).

## Rollar

| Rol | Imkoniyatlari |
|---|---|
| `customer` | Mahsulotlarni ko'rish, savat, buyurtma, buyurtmani bekor qilish, sotuvchilikka ariza |
| `seller` | O'z mahsulotlarini boshqarish va ular bo'yicha buyurtmalarni ko'rish |
| `admin` | Sotuvchi arizalarini tasdiqlash/rad etish, kategoriya qo'shish, barcha buyurtmalar holatini o'zgartirish |

Sotuvchi bo'lish: `PUT /api/auth/become-seller` arizani `pending` holatiga o'tkazadi, admin tasdiqlagach rol `seller` bo'ladi.

## API qisqa jadvali

Asosiy yo'llar quyida; to'liq ro'yxat (rasm yuklash, health, parol so'rovlari va boshqalar) [API.md](API.md) da. Barcha yo'llar `/api` prefiksi bilan. Himoyalangan yo'llar `Authorization: Bearer <token>` sarlavhasini talab qiladi.

| Yo'nalish | Endpoint | Kim uchun |
|---|---|---|
| auth | `POST /api/auth/register` | Hammaga |
| auth | `POST /api/auth/login` | Hammaga |
| auth | `GET /api/auth/me` | Kirgan foydalanuvchi |
| auth | `PUT /api/auth/profile` | Kirgan foydalanuvchi (ismni o'zgartirish) |
| auth | `PUT /api/auth/password` | Kirgan foydalanuvchi (parolni o'zgartirish) |
| auth | `PUT /api/auth/become-seller` | Kirgan foydalanuvchi |
| auth | `GET /api/auth/seller-requests` | Admin |
| auth | `PUT /api/auth/seller-requests/:id/approve` | Admin |
| auth | `PUT /api/auth/seller-requests/:id/reject` | Admin |
| products | `GET /api/products` | Hammaga. Parametrlar: `category_id`, `q` (qidiruv), `sort` (`yangi`, `arzon`, `qimmat`), `page`, `limit` (standart 12, eng ko'pi 50). `page`/`limit` bo'lmasa to'liq massiv, bo'lsa `{items, total, page, limit, has_more}` |
| products | `GET /api/products/mine` | Sotuvchi, admin |
| products | `GET /api/products/:id` | Hammaga |
| products | `POST /api/products` | Sotuvchi, admin |
| products | `PUT /api/products/:id` | Egasi yoki admin |
| products | `DELETE /api/products/:id` | Egasi yoki admin |
| categories | `GET /api/categories` | Hammaga |
| categories | `POST /api/categories` | Admin |
| cart | `GET /api/cart` | Kirgan foydalanuvchi |
| cart | `POST /api/cart` | Kirgan foydalanuvchi |
| cart | `DELETE /api/cart/:id` | Kirgan foydalanuvchi |
| orders | `POST /api/orders` | Kirgan foydalanuvchi |
| orders | `GET /api/orders/my` | Kirgan foydalanuvchi |
| orders | `GET /api/orders/seller` | Sotuvchi, admin (o'z mahsulotlari bo'yicha buyurtma qatorlari) |
| orders | `GET /api/orders/:id` | Buyurtma egasi yoki admin |
| orders | `PUT /api/orders/:id/cancel` | Kirgan foydalanuvchi |
| orders | `GET /api/orders` | Admin |
| orders | `PUT /api/orders/:id/status` | Admin |

## Loyiha tuzilmasi

```
backend/
  server.js              kirish nuqtasi
  .env.example           muhit o'zgaruvchilari namunasi
  sql/                   schema.sql, seed.sql, seed_demo.sql, migration_*.sql
  scripts/               yetim rasmlarni tozalash
  src/app.js             Express ilovasi, marshrutlar
  src/routes/            API marshrutlari
  src/controllers/       biznes mantiq
  src/middleware/        auth, limitlar, so'rov logi, xatoliklarni qayta ishlash
  src/config/            MySQL ulanishi, tinglash manzili, ro'yxat chegarasi, rasm yuklash
  tests/                 avtomatik testlar
frontend/
  *.html                 sahifalar
  css/style.css          dizayn
  js/                    sahifa skriptlari, api.js markaziy fayl
  assets/                logo, shriftlar, demo rasmlar
scripts/                 backup, frontend nashri, demo rasmlar, lokal demo sozlash (setup-demo.sh)
deploy/                  nginx va systemd shablonlari
docs/                    qo'shimcha hujjatlar
.github/workflows/       CI (testlar)
deploy.sh                serverga o'rnatish va yangilash
```

To'liq daraxt va har faylning vazifasi: [docs/PROJECT_TREE.md](docs/PROJECT_TREE.md).

## Serverga chiqarish va xavfsizlik

Serverda backend `internet-dokon` nomli **systemd** xizmati sifatida ishlaydi (`./deploy.sh` yaratadi), frontend'ni va rasmlarni nginx beradi.

- [DEPLOY.md](DEPLOY.md): serverga o'rnatish va release buyrug'i (`git pull && ./deploy.sh && ./scripts/publish-frontend.sh`).
- [docs/OPS.md](docs/OPS.md): server xavfsizligi (SSH, ufw, fail2ban, nginx, MySQL), off-server backup va tiklash mashqi.
- `scripts/publish-frontend.sh` frontend'ni nusxalab, `?v=` ni yangilab, `/var/www/sakuramori` ga yuboradi (kesh yangilanishi uchun).

## Hujjatlar

| Fayl | Nima haqida |
|---|---|
| [API.md](API.md) | Barcha endpointlar, autentifikatsiya, limitlar, curl namunalari |
| [DEPLOY.md](DEPLOY.md) | Serverga chiqarish, backup, rollback |
| [LOYIHA_HIMOYASI.md](LOYIHA_HIMOYASI.md) | Loyiha himoyasi: stek, baza, jarayonlar, xavfsizlik va 15 ta qiyin savol |
| [AGENT_VPS_PROMPT.md](AGENT_VPS_PROMPT.md) | VPS'da ishlaydigan agent uchun yo'naltiruvchi prompt |
| [docs/OPS.md](docs/OPS.md) | Server xavfsizligi va ishonchliligi |
| [docs/AGENT_SETUP.md](docs/AGENT_SETUP.md) | Yangi kompyuterda muhitni sozlash, test bazasi |
| [docs/TASKS.md](docs/TASKS.md) | Vazifalar ro'yxati |
| [docs/HISTORY.md](docs/HISTORY.md) | Bajarilgan ishlar |
| [docs/PROJECT_TREE.md](docs/PROJECT_TREE.md) | Loyiha daraxti |

## Testlar

```
cd backend
npm install
npm test
```

- Hozir 295 ta test bor (2026-12-18 holati).
- Testlar Node.js ichki `node:test` kutubxonasida yozilgan (yangi paket kerak emas), `backend/tests/` papkasida.
- Testlar faqat alohida test bazasida ishlaydi (`DB_NAME` nomi `_test` bilan tugashi shart, masalan `internet_dokon_test`; aks holda test darhol to'xtaydi). Yaratish va ishga tushirish: [docs/AGENT_SETUP.md](docs/AGENT_SETUP.md) 3a bo'limi.
- Har test yaratgan hamma narsa (foydalanuvchi, mahsulot, kategoriya, buyurtma) nomi `wave_test_` bilan boshlanadi va fayl oxirida o'chiriladi. Mavjud ma'lumotga tegilmaydi.
- Test o'rtada to'xtab qolsa, qoldiqni `wave_test_%` bo'yicha qidirib qo'lda o'chirish mumkin.
- `todo` bilan belgilangan testlar ma'lum xatolarni bildiradi (xato tuzatilganda ular o'tadi).
