# TASKS.md: internet_dokon (project context + remaining work)

This file is written for an AI coding assistant and for the human developers working with it.
Read it fully before changing anything. Language note: all user-facing texts, API error messages and code comments in this project are in **Uzbek (Latin script)**. Keep it that way. This file is in English only for precision.

---

## 1. What the project is

A small online marketplace (clothing and food) for a university "Individual project". Visitors browse products, search, add to cart and place orders. Any registered user can **apply** to become a seller; an **admin approves** the application. Sellers manage only their own products. Admin manages categories, sellers, all orders.

Status: working prototype. Core flows work. The tasks below are what remains to call it finished.

## 2. Tech stack

- Backend: Node.js, Express, `mysql2` (promise pool), `jsonwebtoken`, `bcryptjs`, `cors`, `dotenv`. Dev: `nodemon`. Port 5000.
- Database: MySQL, database name `internet_dokon`.
- Frontend: static HTML + CSS + vanilla JavaScript (no framework, no build step). Served as static files (for example `python3 -m http.server 8080` inside `frontend/`). Talks to the backend with `fetch()`.
- Environment variables (`backend/.env`, never committed; template is `backend/.env.example`): `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `JWT_EXPIRES_IN`.

## 3. Repository layout

```
backend/
  server.js                    entry point, starts DB pool then Express
  sql/schema.sql               full schema for a NEW database
  sql/migration_*.sql          changes for an EXISTING database (run once)
  src/app.js                   Express app, mounts routes under /api
  src/config/db.js             mysql2 pool, execute(sql, params)
  src/middleware/auth.js       requireAuth, requireAdmin, requireSellerOrAdmin
  src/middleware/errorHandler.js
  src/routes/*.js              authRoutes, productRoutes, categoryRoutes, cartRoutes, orderRoutes
  src/controllers/*.js         business logic per module
frontend/
  index.html product.html cart.html orders.html login.html register.html seller.html admin.html
  css/style.css                whole design system (CSS variables, 4 seasons)
  js/api.js                    shared: apiFetch, saveSession, getUser, escapeHtml, nav rendering, bottom nav, becomeSeller, refreshSession
  js/season.js                 season picker (data-season on <html>)
  js/<page>.js                 one script per page
```

## 4. Domain model

Roles: `customer`, `seller`, `admin` (`users.role`). Seller application state: `users.seller_status` = `none | pending | approved | rejected`. The role is stored inside the JWT (`req.user.id`, `req.user.role`).

Tables: `users`, `categories`, `products` (has `seller_id`, `stock_qty`), `cart_items`, `orders` (status: `pending, paid, shipped, completed, cancelled`), `order_items` (stores price at purchase time).

Seller flow: customer calls `PUT /api/auth/become-seller` (sets `pending`, role unchanged) then admin approves (role becomes `seller`) or rejects. The first admin is created manually in SQL: `UPDATE users SET role='admin' WHERE email='...';`

## 5. Existing API (already implemented)

| Area | Endpoints |
|---|---|
| auth | `POST /register`, `POST /login`, `GET /me` (fresh user + new token), `PUT /become-seller`, `GET /seller-requests` (admin), `PUT /seller-requests/:id/approve` and `/reject` (admin) |
| products | `GET /` (optional `?category_id=`), `GET /mine` (seller or admin), `GET /:id`, `POST /` (seller or admin), `PUT /:id` and `DELETE /:id` (owner or admin) |
| categories | `GET /`, `POST /` (admin) |
| cart | `GET /`, `POST /` (`{product_id, quantity}`), `DELETE /:id` |
| orders | `POST /` (order from cart), `GET /my`, `PUT /:id/cancel` (owner, only `pending`), `GET /` (admin), `PUT /:id/status` (admin) |

All paths are prefixed with `/api/<area>`. Auth is `Authorization: Bearer <token>`.

## 6. Already done (do not redo)

Registration and login, JWT, seller application with admin approval, products CRUD (backend), categories, search and category filter, cart, orders, order cancel, admin panel (applications, categories, products, order statuses), seller panel (add and list own products), responsive design with "Registon + 4 seasons" theme, mobile bottom navigation, HTML escaping of user text (`escapeHtml`), 401 handling (auto redirect to login).

## 7. Rules for the AI assistant

1. First list the repository and read the files relevant to the task. Before implementing a task, check in the code whether it is already done.
2. Make the smallest change that fully solves the task. Do not refactor unrelated code. Do not rewrite whole files when a local edit is enough.
3. Do not add new npm packages without asking the human. Existing packages are enough for every task here.
4. Never read, edit, print or commit `backend/.env`. Never invent credentials, URLs, or image links.
5. You cannot access the human's database. When SQL must be run, write the exact command for the human, for example `sudo mysql internet_dokon < backend/sql/<file>.sql`.
6. Backend style: `async/await`, `try/catch` with `next(err)`, parameterized SQL with `?` (never string concatenation), error messages in Uzbek, status codes 400/401/403/404/409 used correctly. Multi-step writes that must stay consistent go in a transaction.
7. Frontend style: keep existing element ids and class names used by JS (for example `search-input`, `category-filter`, `product-grid`, `cart-count`, `nav-auth`). Insert any user-provided text into HTML only through `escapeHtml()`. Mobile first (360px), respect `prefers-reduced-motion`, keep the design system in `css/style.css`.
8. If the database schema changes: update `backend/sql/schema.sql` AND add `backend/sql/migration_YYYYMMDD_<name>.sql` for existing databases.
9. After editing backend files run `node --check <file>`. Explain how to test manually (exact steps and expected result).
10. When something is ambiguous, ask the human instead of guessing.

## 8. Git workflow for two developers

- One branch per task: `feature/<task-id>-<short-name>` (example `feature/t1-inventory`). Do not commit directly to `main`.
- Before starting: `git pull`. Before pushing: `git pull --rebase origin main`, then push the branch and open a Pull Request. The other developer (or the repo owner) reviews and merges.
- Do not edit a file that the other developer's open branch is changing (see the suggested split below).
- Never commit `.env`, `node_modules/`, or `*.zip`.
- **Cache version rule:** HTML files load assets as `style.css?v=N` and `js/*.js?v=N`. Do NOT change `?v=` in feature branches (it touches every HTML file and causes merge conflicts). The version is bumped automatically at release time: `scripts/publish-frontend.sh` bumps it in a temporary COPY and rsyncs that to `/var/www/sakuramori`, so the tracked files (and `git pull` on the server) are never touched. `scripts/bump-version.sh` edits files in place: use it only on a throwaway copy or for a local check (`-n` = dry run).
- Commit messages: short, imperative, Uzbek or English, one logical change per commit.

Suggested split (adjust together): Developer A takes frontend-heavy tasks (T5, T9), Developer B takes backend-heavy tasks (T1, T6). Shared files (`orderController.js`, `admin.js`, `style.css`) should be changed by one branch at a time.

## 9. Remaining tasks

Mark finished tasks with `[x]`. Recommended order: T1, T2, T3, T4, T5, T6, then optional ones.

### T1. Inventory and quantity validation (critical)
- [x] Current bugs: ordering does not reduce `stock_qty`; products with zero stock can be ordered; a negative `quantity` sent to the cart API lowers the order total.
- Backend:
  - `config/db.js`: add and export `withTransaction(fn)` (get connection, `beginTransaction`, run `fn(conn)`, `commit`; on error `rollback`; always `release`).
  - `cartController.addItem`: `quantity` must be an integer >= 1 (else 400). Product must exist (404). (quantity already in cart + new quantity) must not exceed `stock_qty`, else 400 with a message like "Omborda faqat N dona bor, savatingizda M dona". If `stock_qty` is 0: "Bu mahsulot omborda tugagan".
  - `cartController.getCart`: include `p.stock_qty` in the response.
  - `orderController.createOrder`: single transaction. Read cart rows joined with products using `FOR UPDATE`. For each row check `quantity <= stock_qty`; if not, 400 naming the product and write nothing. Insert order and `order_items` (price from DB, never from client), then `UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND stock_qty >= ?` (if `affectedRows` is 0, throw and roll back), then clear the cart.
  - `orderController.cancelOrder`: transaction; only the owner, only `pending`; restore stock from `order_items`; set `cancelled`.
  - `orderController.updateStatus` (admin): validate status against the allowed list. A `cancelled` order cannot change status (400). Moving to `cancelled` from another status restores stock (transaction).
- Frontend: `product.js` (zero stock: show "Omborda yo'q", disable button, `max=stock_qty` on the quantity input); `index.js` (badge "Tugagan" on cards with zero stock); `cart.js` (warning when `quantity > stock_qty`); `admin.js` `changeStatus` (show error with `alert` and reload the list on failure); `style.css` (`button:disabled`, `.sold-out`, `.cart-warn`).
- Note: orders created before this feature never decremented stock; cancelling them will slightly increase stock. Acceptable.
- Done when: ordering more than stock fails with a clear message and changes nothing; a successful order reduces stock; cancelling restores it; negative or zero quantity is rejected; concurrent orders cannot oversell.

### T2. Order details and seller orders
- [x] Backend: `GET /api/orders/:id` (owner or admin; others get 404) returning the order and its items (product name, quantity, price). `GET /api/orders/seller` (seller or admin): order lines for the seller's own products (order id, date, product, quantity, price, status); admin sees all; expose only the customer's first name or full name, no email or other personal data. Register `/my` and `/seller` BEFORE `/:id` in the router.
- [x] Frontend: `orders.html` row click expands the items; `seller.html` gets a table for orders of the seller's products.
- Done when: a customer sees exactly what they bought; a seller sees only lines for their own products.

### T3. Admin: manage sellers and split the panel into tabs
- [x] Backend: `GET /api/auth/sellers` (admin; role `seller` or status `rejected`), `PUT /api/auth/sellers/:id/revoke` (role `customer`, status `none`; products are kept), `PUT /api/auth/sellers/:id/reconsider` (rejected to pending). Admin product list with owner name and delete.
- [x] Frontend: `admin.html` as JS tabs: Arizalar, Sotuvchilar, Kategoriyalar, Mahsulotlar, Buyurtmalar. Tabs scroll horizontally on phones. Existing features must keep working.
- Done when: no SQL is needed to demote a seller or to reconsider a rejected application.

### T4. Seller product edit and delete errors
- [x] `seller.html`: "Tahrirlash" button per row fills the form; saving calls `PUT /api/products/:id` (backend exists and checks ownership).
- [x] `productController.remove`: first delete the product's rows from `cart_items`; if the product is referenced by orders (MySQL errno 1451) return 409 with "Bu mahsulot buyurtmalarda mavjud, o'chirib bo'lmaydi. Omborni 0 qilib qo'ying". The frontend shows this message.

### T5. Profile page
- [x] New `frontend/profile.html` in the existing style with bottom nav: name, email, role badge, seller status, number of orders.
- [x] Backend: `PUT /api/auth/profile` (`{full_name}`), `PUT /api/auth/password` (`{old_password, new_password}`; verify old password with bcrypt, new password at least 6 characters).
- [x] The "Profil" links (navbar and bottom nav) go to `profile.html` instead of `orders.html`; add `profile.html` to the map in `setupBottomNav` (`js/api.js`); update `localStorage` user after a name change.

### T6. Security hardening
- [x] `requireAuth`: after verifying the token, load the user's current role from the DB and set `req.user.role` from it (a revoked seller loses access immediately). Return 401 if the user no longer exists.
- [x] Rate limit login: max 10 failed attempts per IP+email per 15 minutes, then 429. No new package: in-memory `Map` with cleanup.
- [x] `app.js`: `express.json({ limit: '100kb' })`. Make CORS origins configurable via an env variable (default: allow all in development).
- [x] At startup, print a console warning (never the value) if `JWT_SECRET` is shorter than 32 characters.
- [x] Validation on product create and update: name not empty and <= 200 chars, price > 0, `stock_qty` integer >= 0, `image_url` (if present) starts with `http://` or `https://`.

### T7. Pagination and sorting (optional)
- [x] `GET /api/products?page=&limit=&sort=` where sort is `yangi | arzon | qimmat`; default limit 12. Home page "Yana yuklash" button. Search and category filter keep working.

### T8. Project README and seed data
- [x] Root `README.md`: requirements (Node.js, MySQL), setup (create DB from `schema.sql`, copy `.env.example` to `.env`, `npm install`, `npm run dev`, serving the frontend), how to create the first admin, roles, API summary.
- [x] `backend/sql/seed.sql`: only categories (Kiyim, Oziq-ovqat, Elektronika). No fake products with invented image URLs.

### T9. Frontend polish
- [x] `via.placeholder.com` is an unreliable external service used as image fallback in `index.js` and `product.js`; replace it with an inline SVG data URI.
- [x] Empty and loading states for lists, and consistent error messages on every page.

### T10. Deployment preparation (optional)
- [x] `API_BASE` in `frontend/js/api.js` is `http://<current host>:5000/api`; make it configurable for production (for example a small `config.js` or same-origin reverse proxy).
- [x] Document hosting (DEPLOY.md) steps: hosted MySQL, backend hosting, HTTPS, environment variables, CORS origin.

## 10. How to run locally (for the human)

```
# database (once)
sudo mysql < backend/sql/schema.sql
# backend
cd backend && cp .env.example .env     # then fill DB_USER, DB_PASSWORD, JWT_SECRET
npm install && npm run dev             # http://localhost:5000
# frontend (second terminal)
cd frontend && python3 -m http.server 8080   # http://localhost:8080
```

Existing database that predates a migration: `sudo mysql internet_dokon < backend/sql/migration_<name>.sql`.

## 11. Manual test checklist before every merge

1. Register a new user and log in; log out.
2. Add a product to the cart, place an order, cancel it.
3. Apply to become a seller; approve it as admin; the user can add products.
4. A seller cannot edit or delete another seller's product (expect 403).
5. A customer cannot call admin endpoints (expect 403).
6. Check the home page and the changed page at 360px width and on desktop.

## 12. Ko'rib chiqishdan qolgan ishlar (xavfsizlik va sifat, T1-T7 dan keyin)

Bu ro'yxat `code-reviewer` va `security-reviewer` hisobotlaridan olingan. CRITICAL yo'q; bugun HIGH va asosiy MEDIUM lar tuzatilgan (limiter, register validatsiyasi, deadlock qayta urinishi, ombor poygasi, narx minimumi).

### Baza o'zgarishini talab qiladi (avval egasidan so'rang, migratsiya yozing)
- [x] `cart_items` ga `UNIQUE(user_id, product_id)` va `cartController.addItem` da `INSERT ... ON DUPLICATE KEY UPDATE` (parallel so'rovlar dublikat qator yaratmasin). `schema.sql` + `migration_YYYYMMDD_*.sql`; mavjud dublikatlarni birlashtirish kerak.

### Backend
- [x] `GET /api/auth/me` har safar yangi 7 kunlik token beradi: o'g'irlangan token tugamaydi. Mutlaq umr cheklovi (`iat` + 30 kun) yoki tokenni faqat rol/holat o'zgarganda yangilash.
- [x] `PUT /api/auth/password` va `POST /api/auth/register` uchun limiter (parolni taxmin qilish, cheksiz bcrypt).
- [x] Login limiteri: bitta IP dan ko'p email (password spraying) va IPv6 /64 bloki bo'yicha umumiy hisob.
- [x] Login vaqti orqali email mavjudligini aniqlash: foydalanuvchi topilmasa ham soxta hash bilan `bcrypt.compare`.
- [x] `GET /api/products` `page`/`limit` siz butun jadvalni qaytaradi: bosh sahifadan boshqa sahifalar ham sahifalashga o'tgach standart `limit` qo'yish.
- [x] `config/db.js`: `queueLimit`, `connectTimeout` (savat qatorlari chegarasi qilinmadi).
- [x] `cartController.addItem`: endi UPSERT + `LEAST(.., stock)` bilan, parallel qo'shishlar ombordan oshmaydi; asosiy himoya baribir createOrder tranzaksiyasida.

### T10 (deploy) bilan birga qilinadi
- [x] `app.set('trust proxy', <hop soni>)` (reverse proxy ortida `req.ip` to'g'ri bo'lishi uchun).
- [x] `NODE_ENV=production` da `CORS_ORIGINS` bo'sh bo'lsa serverni ishga tushirmaslik (hozir hammaga ochiq).
- [x] `NODE_ENV=production` da `JWT_SECRET` 32 belgidan qisqa bo'lsa `process.exit(1)` (hozir faqat ogohlantiradi).

### Qabul qilingan xavflar (hozircha o'zgartirilmaydi)
- Token `localStorage` da (XSS topilmagan; XSS bo'lsa token o'g'irlanadi).
- Offset sahifalashda sahifalar orasida yangi mahsulot qo'shilsa, bitta mahsulot ikki marta ko'rinishi mumkin.

## 13. Deploy holati va keyingi ishlar (2026-12-10 holati)

Domen: `sakuramori.uz` (provayder: airnet). Server: Interserver VPS. Shu serverda boshqa ilovalar ham ishlaydi (nginx 80/443, portlar 3000, 8000, 8790, 8888), shuning uchun nginx avtomatik o'zgartirilmaydi.

### Qilingan ishlar
- [x] Production'da backend faqat `127.0.0.1` da tinglaydi: `HOST` sozlamasi (`backend/server.js`, `.env.example`). Lokal tekshirilgan.
- [x] `deploy.sh` qayta yozildi (idempotent): birinchi marta `.env` yaratadi va bazani sozlaydi; keyingi marta `.env` dagi mavjud qatorlarga tegmaydi, faqat yetishmayotgan kalitlarni qo'shadi; baza bo'sh bo'lsa sxema, aks holda faqat yangi migratsiyalar; systemd xizmatini yaratadi/yangilaydi va restart qiladi; pm2 dagi eski jarayonni almashtiradi; port band bo'lsa to'xtaydi.
- [x] `deploy.sh` flaglari: `--yes` (savolsiz), `--nginx` (nginx blokini o'zi ulaydi), `--local-test` (lokal sinov: `systemctl --user`, crontab va unit skript oxirida oldingi holatiga qaytariladi, pm2 va nginx'ga tegilmaydi).
- [x] `scripts/backup-db.sh`: `mysqldump` + gzip, 14 kun saqlaydi, parolni ekranga chiqarmaydi. Cron: har kuni 03:30 (`deploy.sh` bir marta qo'shadi).
- [x] `deploy/nginx/sakuramori.uz.conf`: shablon (domen, frontend papkasi, port `deploy.sh` tomonidan almashtiriladi). Faqat HTTP; HTTPS'ni certbot qo'shadi.
- [x] `scripts/test-deploy-local.sh`: lokal to'liq sinov (birinchi deploy, qayta deploy, yetishmayotgan kalit, band port, tiklanish). Repo nusxasida ishlaydi, asosiy `.env` ga tegmaydi, test bazani o'chiradi.
- [x] `DEPLOY.md` yangilandi (domen, Node 22, port tekshiruvi, bosqichlar, foydali buyruqlar).
- [x] Backend testlari: 127/127 o'tadi (`npm test`).

### Tekshirildi
- [x] `scripts/test-deploy-local.sh`: 27/27 o'tdi (lokal, 2026-12-10). Test foydalanuvchi vaqtincha yaratilib, test bazasi bilan birga o'chirildi. Tizim (crontab, user unit, port) sinovdan oldingi holatga qaytganligi tekshirildi.
- [x] Sinov topgan xato tuzatildi: band portdagi test serveri to'xtatilmagan edi (`&` zanjiri noto'g'ri edi).

### WP-6 va WP-14: server xavfsizligi va kesh (`feature/wp-6-14-ops-docs`)
- [x] `docs/OPS.md`: SSH (faqat kalit), ufw, fail2ban, unattended-upgrades, certbot, nginx (sarlavhalar, CSP Report-Only, HSTS, gzip, kesh, xato sahifalari, www yo'naltirish, limit_req), backend `127.0.0.1` tekshiruvi, systemd drop-in, MySQL, `.env` ruxsati, off-server backup, tiklash mashqi, monitoring. Har birida: nima uchun, tekshirish, orqaga qaytarish.
- [x] `deploy/nginx/404.html`, `50x.html`, `error-pages.conf.snippet`, `hardening.conf.snippet`; shablon (`sakuramori.uz.conf`) faqat qo'shimcha va izohli direktivalar bilan yangilandi. `nginx -t` lokal nginx 1.24 da o'tdi, `curl` bilan sarlavhalar, gzip, kesh, 404/502 sahifalari, limit_req (429) va www yo'naltirish tekshirildi.
- [x] WP-14 kesh: `scripts/bump-version.sh` (idempotent, `-n` quruq sinov) va `scripts/publish-frontend.sh` (nusxada bumplab, `--delete` bilan rsync; `/`, bo'sh va repo yo'llarini rad etadi; `/uploads/` himoyalangan). `DEPLOY.md` release buyrug'i yangilandi.
- [x] `scripts/backup-offsite.sh`: `age` bilan shifrlab rsync (lokal papka bilan sinalgan). Tiklash mashqi MariaDB 10.11 da haqiqiy sxema bilan sinalgan.
- [x] `deploy.sh`: `.env` ruxsati avtomatik 600 ga tuzatiladi; root bilan ishga tushirilsa ogohlantiradi; cron qatoriga `umask 077`; nginx `root` uchun `FRONTEND_DIR` (standart: repo/frontend).
- [ ] Serverda bajarish (egasi): `docs/OPS.md` ni 0-bo'limdagi tartibda. Hammasi `[TO'LDIRING]` belgilarini to'ldirishni talab qiladi.
- [ ] `/uploads/` nginx bloki (`uploads-location.conf.snippet`) rasm yuklash relizi bilan keladi (hozir `main` da yo'q).
- [ ] `/api/health` (parallel branch) `main` ga kirgach, monitoringni shunga o'tkazish.
- [ ] CSP ni majburiy qilish: avval Report-Only natijasini kuzatish; `'unsafe-inline'` ni olib tashlash katta frontend ishi.

### Hali tekshirilmagan
- [ ] `deploy.sh` ning system-level (sudo, `/etc/systemd/system`) yo'li faqat serverda sinaladi.
- [ ] `--nginx` ulanishi (`/etc/nginx` ga o'rnatish) real serverda sinalmagan. Shablonning o'zi lokal nginx 1.24 da `nginx -t` va `curl` bilan sinalgan.

### Rejalashtirilgan ishlar (tartib bo'yicha, kichikdan)
1. Lokal test natijasini ko'rish va xatolarni tuzatish.
2. `feature/local-test-nginx` ni `main` ga merge qilish (lokal test o'tgandan keyin).
3. VPS: `sakuramori.uz` A yozuvini Interserver IP'siga yo'naltirish (airnet DNS).
4. VPS: Node 22, MySQL, `git clone`, `./deploy.sh --nginx`, so'ng `sudo certbot --nginx -d sakuramori.uz`.
5. VPS: `CORS_ORIGINS` ni tekshirish (HTTPS dan keyin `https://sakuramori.uz`), birinchi admin yaratish.
6. Baza backup tiklashni bir marta sinash (test bazaga). Qadamlar: `docs/OPS.md` 14-bo'lim.
7. Mahsulot ikki marta chiqishini tuzatish: keyset sahifalash (`id` bo'yicha). API javobi o'zgaradi, alohida kichik ish.
8. Token: `localStorage` o'rniga `httpOnly` cookie. Katta ish (frontend va backend), keyinroq.
9. `frontend/js/config.js` git'da kuzatiladi: deploy uni o'zgartiradi (hozir commitdagi qiymat `/api`, shuning uchun `deploy.sh` unga tegmaydi). Qaror kerak: production manzilini commit qilish yoki `skip-worktree` ishlatish.
10. Server xavfsizligi: ufw, SSH faqat kalit bilan, fail2ban. Hujjat tayyor: `docs/OPS.md` (serverda egasi bajaradi). SSH porti 22 deb taxmin qilinmaydi: avval `sshd -T` bilan tekshiriladi.

### Qarorlar
- Node: 22 LTS.
- Backend: `127.0.0.1:5000`, nginx orqali. Port 5000 VPSda bo'sh (`ss` tekshiruvi).
- Tokenni shifrlash `localStorage` da foydasiz (kalit ham JS ichida); haqiqiy yechim `httpOnly` cookie.
- Mahsulot takrori: tuzatiladi, lekin alohida ish sifatida.
- Sinov muhiti: lokal test faqat user-level systemd bilan (sudo parolsiz emas).
