# Sakura API hujjati

Internet do'kon (Sakura) backend API'si: Express + MySQL. Barcha yo'llar `/api` bilan boshlanadi (lokal: `http://localhost:5000`). Javoblar JSON, xabarlar o'zbek tilida: `{ "message": "..." }`.

Hujjat `backend/src/routes/*.js` va `controllers/*.js` fayllaridan olingan.

## Mundarija
1. [Umumiy qoidalar](#1-umumiy-qoidalar)
2. [Autentifikatsiya](#2-autentifikatsiya)
3. [Rate limitlar](#3-rate-limitlar)
4. [Health](#4-health)
5. [Auth va foydalanuvchilar](#5-auth-va-foydalanuvchilar)
6. [Mahsulotlar](#6-mahsulotlar)
7. [Kategoriyalar](#7-kategoriyalar)
8. [Savat](#8-savat)
9. [Buyurtmalar](#9-buyurtmalar)
10. [Rasm yuklash](#10-rasm-yuklash)
11. [Yangi endpointlar (parol so'rovlari)](#11-yangi-endpointlar)
12. [curl namunalari](#12-curl-namunalari)

## 1. Umumiy qoidalar
- JSON tana: `Content-Type: application/json`, hajmi 100 KB gacha (oshsa 413 `So'rov hajmi juda katta`). Noto'g'ri JSON: 400.
- Rollar: `customer` (mijoz), `seller` (sotuvchi), `admin`. Jadvallarda "Kim" ustuni: Ommaviy / Mijoz (har qanday kirgan foydalanuvchi) / Sotuvchi (sotuvchi yoki admin) / Admin.
- `:id` yo'l parametri faqat musbat butun son bo'lishi kerak (1-10 xona); aks holda 404 `{ "message": "Topilmadi" }` (savat, buyurtma, mahsulot yo'llarida).
- Noma'lum yo'l: 404 `{ "message": "Topilmadi" }`. Kutilmagan xato: 500 `{ "message": "Serverda kutilmagan xatolik yuz berdi" }` (ichki tafsilot chiqmaydi).
- Umumiy xato kodlari: 400 noto'g'ri so'rov, 401 token yo'q/yaroqsiz, 403 ruxsat yo'q, 404 topilmadi, 409 ziddiyat, 413 hajm katta, 429 juda ko'p so'rov, 500 server xatosi, 507 serverda bo'sh joy yetarli emas (faqat rasm yuklash).
- CORS: `CORS_ORIGINS` berilsa faqat shu manzillar, bo'sh bo'lsa hammaga (development).

## 2. Autentifikatsiya
Login yoki ro'yxatdan o'tgach `token` (JWT, HS256) beriladi. Himoyalangan yo'llarga sarlavha bilan yuboriladi:

```
Authorization: Bearer <token>
```

- Token muddati `JWT_EXPIRES_IN` (standart 7 kun). Rol har so'rovda bazadan olinadi, shuning uchun sotuvchilik bekor qilinsa huquq darhol yo'qoladi.
- Parol o'zgarsa eski tokenlar bekor bo'ladi (401 `Parol o'zgargan, qayta login qiling`).
- `GET /api/auth/me` yangi token qaytaradi (sessiya boshidan 30 kundan oshmagan bo'lsa).
- Token yo'q: 401 `Token topilmadi, avval login qiling`. Yaroqsiz/muddati tugagan: 401 `Token yaroqsiz yoki muddati tugagan`.
- Rol yetmasa: 403 `Faqat admin uchun ruxsat berilgan` yoki `Faqat sotuvchi yoki admin uchun ruxsat berilgan`.

### PASSWORD_CHANGE_REQUIRED (403)
Admin vaqtinchalik parol bergan foydalanuvchi (`must_change_password = true`) shu parol bilan kirganda faqat `GET /api/auth/me` va `PUT /api/auth/password` ishlaydi. Boshqa har qanday himoyalangan yo'l:

```json
403 { "message": "Avval yangi parol o'rnating", "code": "PASSWORD_CHANGE_REQUIRED" }
```

Vaqtinchalik parol muddati (standart 24 soat, `TEMP_PASSWORD_TTL_HOURS`) tugasa, login 401 `Email yoki parol noto'g'ri` beradi va token ishlamaydi.

## 3. Rate limitlar
Xotirada hisoblanadi (server qayta ishga tushsa nolga tushadi). Oshsa: 429 `{ "message": "..." }`, ba'zilarida `Retry-After` sarlavhasi.

| Yo'l | Chegara (standart) |
|---|---|
| `POST /api/auth/login` | Muvaffaqiyatsiz urinishlar: IP+email bo'yicha 15 daqiqada 10 ta; IP bo'yicha umumiy 50 ta. Muvaffaqiyatli kirishda hisob tozalanadi |
| `POST /api/auth/register` | IP bo'yicha soatiga 20 ta |
| `PUT /api/auth/password` | Foydalanuvchi bo'yicha 15 daqiqada 10 ta |
| `POST /api/auth/users/:id/temp-password` | Admin bo'yicha soatiga 20 ta |
| `POST /api/uploads` | Foydalanuvchi bo'yicha soatiga 30 ta urinish (noto'g'ri so'rovlar ham sanaladi); sutkasiga 20 ta saqlangan rasm (`UPLOAD_USER_DAILY_MAX`); barcha foydalanuvchilar bo'yicha sutkasiga 500 ta (`UPLOAD_GLOBAL_DAILY_MAX`) |
| `POST /api/auth/forgot-request` | IP bo'yicha 5/soat, bir email uchun 3/soat (xotirada) |

Qiymatlar `.env` orqali o'zgarishi mumkin (masalan `LOGIN_RATE_MAX`, `REGISTER_RATE_MAX`). Production'da nginx ham `/api` ga umumiy limit qo'yadi (`deploy/nginx/sakuramori.uz.conf`).

## 4. Health
| Yo'l | Metod | Kim | Javob |
|---|---|---|---|
| `/api/health` | GET | Ommaviy | 200 `{ "status": "ok", "db": "ok" }` yoki 503 `{ "status": "error" }` |

Autentifikatsiya va rate limit yo'q. Natija 1 soniya eslab qolinadi, `Cache-Control: no-store`. Tashqi monitoring uchun.

## 5. Auth va foydalanuvchilar
Foydalanuvchi obyekti (`user`): `{ id, full_name, email, role, seller_status, must_change_password, shop_name }`. `seller_status`: `none | pending | approved | rejected`.

### POST /api/auth/register
Kim: Ommaviy. Tana: `{ "full_name": "Ali Valiyev", "email": "ali@example.com", "password": "parol123" }`.
Tekshiruv: hammasi matn; ism 100 belgigacha; email to'g'ri shakl va 150 belgigacha; parol kamida 8 belgi va 72 baytdan oshmasin.

```json
201 { "token": "<jwt>", "user": { "id": 5, "full_name": "Ali Valiyev", "email": "ali@example.com", "role": "customer", "seller_status": "none", "must_change_password": false, "shop_name": null } }
```
Xatolar: 400 (maydon yetishmaydi / noto'g'ri / `Bu email allaqachon ro'yxatdan o'tgan`), 429.

### POST /api/auth/login
Kim: Ommaviy. Tana: `{ "email": "...", "password": "..." }`.
Javob 200: `{ "token": "<jwt>", "user": { ... } }`. Xatolar: 400 `Email va parolni kiriting`, 401 `Email yoki parol noto'g'ri` (email mavjudligi sezdirilmaydi), 429 `Juda ko'p muvaffaqiyatsiz urinish. N daqiqadan keyin qayta urinib ko'ring`.

### GET /api/auth/me
Kim: Mijoz (vaqtinchalik parolda ham ruxsat). Javob 200:
```json
{ "token": "<yangi jwt>", "user": { ... }, "orders_count": 3 }
```
`token` sessiya 30 kundan oshgan bo'lsa berilmaydi. Xato: 404 `Foydalanuvchi topilmadi`.

### PUT /api/auth/profile
Kim: Mijoz. Tana: `{ "full_name": "Yangi Ism" }` va/yoki `{ "shop_name": "Mening do'konim" }`. `shop_name` faqat tasdiqlangan sotuvchi yoki admin uchun (3-60 belgi; bo'sh yoki `null` nomni tozalaydi). Faqat `shop_name` yuborilsa ism talab qilinmaydi.
Javob 200: `{ "message": "Ism yangilandi", "user": { ... } }`. Xatolar: 400 (ism bo'sh/100 dan uzun, do'kon nomi noto'g'ri), 403 `Do'kon nomini faqat tasdiqlangan sotuvchi o'zgartira oladi`.

### PUT /api/auth/password
Kim: Mijoz (vaqtinchalik parolda ham ruxsat). Tana: `{ "old_password": "...", "new_password": "..." }`. Yangi parol kamida 8 belgi, 72 baytgacha, eskisidan farq qilishi shart.
Javob 200: `{ "message": "Parol o'zgartirildi", "token": "<yangi jwt>" }`. Eski tokenlar bekor bo'ladi, vaqtinchalik parol belgisi olinadi. Xatolar: 400 (`Eski parol noto'g'ri` ham 400), 429.

### PUT /api/auth/become-seller
Kim: Mijoz (faqat `customer` roli). Tana yo'q. Javob 200: `{ "message": "Ariza yuborildi. ...", "user": { ... } }` (`seller_status = pending`). Xatolar: 400 (allaqachon sotuvchi/admin; ariza yuborilgan; ariza rad etilgan).

### GET /api/auth/seller-requests
Kim: Admin. Kutilayotgan arizalar: `[ { "id": 7, "full_name": "...", "email": "...", "created_at": "..." } ]`.

### PUT /api/auth/seller-requests/:id/approve va /reject
Kim: Admin. Tana yo'q. 200 `{ "message": "Sotuvchi tasdiqlandi" }` yoki `{ "message": "Ariza rad etildi" }`. Xato: 404 `Ariza topilmadi yoki allaqachon ko'rib chiqilgan`.

### GET /api/auth/sellers
Kim: Admin. Sotuvchilar va arizasi rad etilganlar: `[ { "id", "full_name", "email", "role", "seller_status" } ]`.

### PUT /api/auth/sellers/:id/revoke
Kim: Admin. Sotuvchilikni bekor qiladi (rol `customer`, mahsulotlari saqlanadi). 200 `{ "message": "Sotuvchilik bekor qilindi" }`. Xatolar: 400 (admin, o'zi yoki sotuvchi emas), 404.

### PUT /api/auth/sellers/:id/reconsider
Kim: Admin. Rad etilgan arizani `pending` ga qaytaradi. 200 `{ "message": "Ariza qayta ko'rib chiqishga qaytarildi" }`. Xatolar: 400 (faqat rad etilgan ariza), 404.

### GET /api/auth/users?q=
Kim: Admin. Ism yoki email bo'yicha qidiruv (adminlar chiqmaydi, 20 tagacha). `q` kamida 2 belgi (60 gacha).
```json
200 [ { "id": 9, "full_name": "Ali Valiyev", "email": "ali@example.com", "role": "customer" } ]
```
Xato: 400 `Qidiruv kamida 2 belgidan iborat bo'lsin`. Parol hashi qaytmaydi.

### POST /api/auth/users/:id/temp-password
Kim: Admin. Tana yo'q. Foydalanuvchiga 10 belgili vaqtinchalik parol beradi (faqat bcrypt hash saqlanadi).
```json
200 { "message": "Vaqtinchalik parol berildi. Foydalanuvchi keyingi kirishda yangi parol o'rnatishi shart.", "temp_password": "Xk7mPq2nRt" }
```
Parol faqat shu javobda ko'rinadi (`Cache-Control: no-store`). Xatolar: 400 (admin uchun bo'lmaydi / noto'g'ri id), 404, 429.

## 6. Mahsulotlar
Mahsulot (ommaviy ko'rinish): `{ id, name, description, price, stock_qty, category_id, image_url, seller_name }`. `seller_name` — do'kon nomi, bo'lmasa `Sakura` (email yoki ism chiqmaydi).

| Yo'l | Metod | Kim |
|---|---|---|
| `/api/products` | GET | Ommaviy |
| `/api/products/:id` | GET | Ommaviy |
| `/api/products/mine` | GET | Sotuvchi |
| `/api/products/admin/list` | GET | Admin |
| `/api/products` | POST | Sotuvchi |
| `/api/products/:id` | PUT | Sotuvchi (o'z mahsuloti) yoki admin |
| `/api/products/:id` | DELETE | Sotuvchi (o'z mahsuloti) yoki admin |

### GET /api/products
So'rov parametrlari (hammasi ixtiyoriy): `category_id` (butun son), `q` (nom bo'yicha qidiruv, 100 belgigacha), `sort` (`yangi` | `arzon` | `qimmat`, standart `yangi`), `page`, `limit` (standart 12, ko'pi bilan 50; `page` ko'pi bilan 1000).
- `page` va `limit` yo'q bo'lsa: massiv (ko'pi bilan 500 ta).
- Berilsa: `{ "items": [ ... ], "total": 40, "page": 1, "limit": 12, "has_more": true }`.
Xato: 400 `category_id musbat butun son bo'lishi kerak`.

### GET /api/products/:id
200 mahsulot obyekti, 404 `Mahsulot topilmadi`.

### GET /api/products/mine
Sotuvchining o'z mahsulotlari (admin uchun hammasi): `[ { id, name, description, price, stock_qty, category_id, image_url, seller_id } ]`.

### GET /api/products/admin/list
`[ { "id", "name", "price", "stock_qty", "seller_id", "seller_name" } ]`.

### POST /api/products
Tana: `{ "name": "Olma", "description": "Yangi uzilgan", "price": 12000, "stock_qty": 50, "category_id": 1, "image_url": "/uploads/<32 hex>.jpg" }`.
Qoidalar: `name` majburiy (200 belgigacha); `price` 0.01 dan 99999999.99 gacha; `stock_qty` 0 yoki butun son; `description` 1000 belgigacha; `image_url` faqat `https://...` (`http://` rad etiladi) yoki o'zimiz yuklagan `/uploads/<32 hex>.<jpg|png|webp>` (500 belgigacha).
Javob 201 `{ "message": "Mahsulot qo'shildi" }`. Xatolar: 400 (tekshiruv xabari yoki `Kategoriya topilmadi`), 403.

### PUT /api/products/:id
`name` va `price` majburiy; berilmagan ixtiyoriy maydonlar o'zgarmaydi. 200 `{ "message": "Mahsulot yangilandi" }`. Xatolar: 400, 403 `Bu mahsulot sizga tegishli emas`, 404. Rasm almashsa eski yuklangan fayl o'chiriladi.

### DELETE /api/products/:id
200 `{ "message": "Mahsulot o'chirildi" }`. Xatolar: 403, 404, 409 `Bu mahsulot buyurtmalarda mavjud, o'chirib bo'lmaydi. Omborni 0 qilib qo'ying`. Savatdagi qatorlar ham o'chadi.

## 7. Kategoriyalar
| Yo'l | Metod | Kim |
|---|---|---|
| `/api/categories` | GET | Ommaviy |
| `/api/categories` | POST | Admin |
| `/api/categories/:id` | PUT | Admin |
| `/api/categories/:id` | DELETE | Admin |

- GET: `[ { "id": 1, "name": "Kiyim-kechak" } ]` (nom bo'yicha tartiblangan).
- POST tana `{ "name": "Oziq-ovqat" }` (1-100 belgi): 201 `{ "message": "Kategoriya qo'shildi" }`. Xatolar: 400, 409 `Bunday nomli kategoriya allaqachon mavjud`.
- PUT tana `{ "name": "..." }`: 200 `{ "message": "Kategoriya yangilandi", "category": { "id": 1, "name": "..." } }`. Xatolar: 400, 404, 409.
- DELETE: 200 `{ "message": "Kategoriya o'chirildi" }`. Xatolar: 400, 404, 409 (kategoriyada mahsulotlar bor).

## 8. Savat
Hammasi Mijoz (kirgan foydalanuvchi) uchun.

| Yo'l | Metod | Tavsif |
|---|---|---|
| `/api/cart` | GET | Savat qatorlari |
| `/api/cart` | POST | Savatga qo'shish |
| `/api/cart/:id` | DELETE | Qatorni o'chirish (`id` — savat qatori id'si) |

- GET javob: `[ { "id": 3, "product_id": 7, "name": "Olma", "price": "12000.00", "quantity": 2, "stock_qty": 50, "subtotal": "24000.00" } ]`.
- POST tana: `{ "product_id": 7, "quantity": 2 }` (`quantity` bo'lmasa 1). 201 `{ "message": "Savatga qo'shildi" }`. Xatolar: 400 (`product_id` noto'g'ri, miqdor butun son >= 1 emas, mahsulot tugagan, ombordan oshib ketadi), 404 `Mahsulot topilmadi`. Bir mahsulot qayta qo'shilsa miqdor ombor chegarasigacha qo'shiladi.
- DELETE: 200 `{ "message": "Savatdan o'chirildi" }`.

## 9. Buyurtmalar
Hammasi kirgan foydalanuvchi uchun. To'lov usuli faqat naqd (`payment_method = cash`). Holatlar: `pending`, `paid`, `shipped`, `completed`, `cancelled`.

| Yo'l | Metod | Kim |
|---|---|---|
| `/api/orders` | POST | Mijoz |
| `/api/orders/my` | GET | Mijoz |
| `/api/orders/seller` | GET | Sotuvchi |
| `/api/orders/:id` | GET | Egasi yoki admin |
| `/api/orders/:id/cancel` | PUT | Mijoz (o'z buyurtmasi) |
| `/api/orders` | GET | Admin |
| `/api/orders/:id/status` | PUT | Admin |

### POST /api/orders
Tana: `{ "phone": "+998901234567", "address": "Toshkent, Chilonzor 5", "comment": "Soat 18:00 dan keyin" }`.
Telefon: `+998XXXXXXXXX`, `998XXXXXXXXX` yoki 9 raqam (bo'shliq, tire, qavs olinadi). Manzil 5-300 belgi. Izoh ixtiyoriy, 500 belgigacha.
Buyurtma savatdagi mahsulotlardan yaratiladi, narx bazadan olinadi, ombor kamayadi, savat tozalanadi (hammasi bitta tranzaksiyada).
```json
201 { "message": "Buyurtma yaratildi", "order_id": 12, "total": 24000 }
```
Xatolar: 400 (telefon/manzil/izoh noto'g'ri, `Savat bo'sh`, ombor yetmaydi, summa juda katta).

### GET /api/orders/my
`[ { "id": 12, "total_price": "24000.00", "status": "pending", "created_at": "..." } ]`, yangilari birinchi.

### GET /api/orders/:id
Egasi yoki admin ko'ra oladi; boshqalarga 404 `Buyurtma topilmadi`.
```json
{ "id": 12, "total_price": "24000.00", "status": "pending", "created_at": "...", "phone": "+998901234567", "address": "...", "comment": null, "payment_method": "cash",
  "items": [ { "product_id": 7, "product_name": "Olma", "quantity": 2, "price": "12000.00" } ] }
```

### PUT /api/orders/:id/cancel
Faqat o'z buyurtmasi va faqat `pending` holatida. Ombor tiklanadi. 200 `{ "message": "Buyurtma bekor qilindi" }`. Xatolar: 404, 400 `Faqat "kutilmoqda" holatidagi buyurtmani bekor qilish mumkin`.

### GET /api/orders/seller
Sotuvchining o'z mahsulotlari bo'yicha buyurtma qatorlari (admin uchun hammasi):
`[ { "order_id", "created_at", "status", "product_id", "product_name", "quantity", "price", "customer_name", "phone", "address" } ]`.
Sotuvchiga `phone` va `address` faqat bekor qilinmagan buyurtmada ko'rinadi, aks holda `null`. Mijoz emaili chiqmaydi.

### GET /api/orders (admin)
`[ { "id", "total_price", "status", "created_at", "phone", "address", "full_name", "email" } ]`.

### PUT /api/orders/:id/status (admin)
Tana: `{ "status": "shipped" }`. Holat faqat oldinga: `pending -> paid -> shipped -> completed`. Bekor qilish faqat `pending` yoki `paid` dan (ombor tiklanadi). Bekor qilingan buyurtma o'zgarmaydi.
200 `{ "message": "Status yangilandi" }`. Xatolar: 400 (noto'g'ri status, orqaga qaytarish, jo'natilganni bekor qilish), 404.

## 10. Rasm yuklash
### POST /api/uploads
Kim: Sotuvchi (sotuvchi yoki admin). `multipart/form-data`, fayl maydoni nomi **`image`** (faqat bitta fayl). Hajm 3 MB gacha. Faqat JPEG, PNG, WebP (fayl ichidagi bayt bo'yicha tekshiriladi, mijoz bergan nom ishlatilmaydi). Limitlar: foydalanuvchiga soatiga 30 ta urinish (`UPLOAD_RATE_MAX`) va sutkasiga 20 ta saqlangan rasm (`UPLOAD_USER_DAILY_MAX`), hammaga birgalikda sutkasiga 500 ta (`UPLOAD_GLOBAL_DAILY_MAX`).

```json
201 { "url": "/uploads/3f2a9c...e1.jpg" }
```
Xatolar: 400 (`Rasm fayli yuborilmadi ("image" maydoni)`, `Rasm "image" maydonida yuborilishi kerak`, `Faqat JPEG, PNG yoki WebP rasm yuklash mumkin`, `Yuklash so'rovi noto'g'ri`), 401, 403, 413 `Rasm hajmi 3 MB dan oshmasligi kerak`, 429 (`Juda ko'p rasm yuklash urinishi. ...`, `Bugungi rasm yuklash limitingiz tugadi. ...` yoki umumiy `Bugungi rasm yuklash limiti tugadi. ...`; `Retry-After` sarlavhasi bilan), 507 `Serverda bo'sh joy yetarli emas, rasm yuklab bo'lmadi. Keyinroq urinib ko'ring` (diskda `UPLOAD_MIN_FREE_MB`, standart 2048 MB, dan kam joy qolganda).
Olingan `url` mahsulotning `image_url` maydoniga yoziladi. Production'da `/uploads/` ni nginx beradi.

## 11. Yangi endpointlar
Parol tiklash so'rovlari navbati. Migratsiya: `backend/sql/migration_20261217_reset_requests.sql`. Tezlik chegarasi xotirada turadi (server qayta ishga tushganda nolga tushadi).

### POST /api/auth/forgot-request
Kim: Ommaviy (rate limit bor). Parolni unutgan foydalanuvchi admin yordamini so'raydi.
Tana: `{ "email": "ali@example.com" }`.
```json
202 { "message": "..." }
```
Javob doim 202 `{ "message": "So'rov qabul qilindi. Admin siz bilan bog'lanadi." }`: email mavjudligidan qat'i nazar bir xil. Admin emaillari uchun so'rov yozilmaydi, ochiq so'rovi bor email uchun dublikat yaratilmaydi. Xato: 400 `Email noto'g'ri`, 429 (IP bo'yicha 5/soat, email bo'yicha 3/soat).

### GET /api/auth/reset-requests
Kim: Admin. Ochiq parol so'rovlari (eng yangisi birinchi, 100 tagacha):
```json
200 [ { "id": 1, "email": "ali@example.com", "full_name": "Ali Valiyev", "user_id": 9, "created_at": "2026-12-17T10:00:00.000Z" } ]
```

### PUT /api/auth/reset-requests/:id/done
Kim: Admin. So'rovni bajarilgan deb belgilaydi (odatda vaqtinchalik parol berilgandan keyin). Tana yo'q. Javob 200; xato: 404 (so'rov topilmadi yoki allaqachon yopilgan). Admin foydalanuvchiga vaqtinchalik parol bersa, uning ochiq so'rovlari avtomatik yopiladi.

### Parol qoidasi
Yangi parollar (ro'yxatdan o'tish va almashtirish) kamida 8 belgi. Login'da uzunlik tekshirilmaydi, shuning uchun eski qisqa parollar bilan kirish davom etadi.

### Buyurtmalardagi `items`
`GET /api/orders` (admin) va `GET /api/orders/my` javobida har bir buyurtmada `items: [{product_id, name, quantity, price}]` bor.

## 12. curl namunalari
`BASE` — server manzili. Token olish uchun `jq` ishlatiladi (bo'lmasa javobdan `token` ni qo'lda nusxalang).

```bash
BASE=http://localhost:5000

# 1. Ro'yxatdan o'tish (yoki login)
curl -s -X POST $BASE/api/auth/register -H 'Content-Type: application/json' \
  -d '{"full_name":"Test Foydalanuvchi","email":"test@example.com","password":"parol1234"}'

# 2. Login va tokenni olish
TOKEN=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"parol1234"}' | jq -r .token)

# 3. Mahsulotlar ro'yxati (ommaviy), kerakli id ni tanlang
curl -s "$BASE/api/products?page=1&limit=5"

# 4. Savatga qo'shish (product_id=1, 2 dona)
curl -s -X POST $BASE/api/cart -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"product_id":1,"quantity":2}'

# 5. Savatni ko'rish
curl -s $BASE/api/cart -H "Authorization: Bearer $TOKEN"

# 6. Buyurtma berish (to'lov: yetkazilganda naqd)
curl -s -X POST $BASE/api/orders -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+998900000000","address":"Toshkent, namuna ko'\''chasi 1","comment":"Namuna buyurtma"}'

# 7. Buyurtmalarim
curl -s $BASE/api/orders/my -H "Authorization: Bearer $TOKEN"

# 8. Rasm yuklash (sotuvchi tokeni bilan)
curl -s -X POST $BASE/api/uploads -H "Authorization: Bearer $SELLER_TOKEN" -F image=@rasm.jpg

# 9. Health
curl -s $BASE/api/health
```
