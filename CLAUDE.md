# Loyiha: Internet do'kon (internet_dokon)

Universitetning "Individual loyiha" fani uchun marketplace (oziq-ovqat va kiyim-kechak).
Loyiha egasi talaba, vibe-kodlashni endi o'rganyapti: javoblarni **o'zbek tilida** bering,
kod izohlarini ham o'zbekcha yozing, qilingan ishni oddiy tilda tushuntiring.
Qolgan ishlar ro'yxati va batafsil qoidalar: **`docs/TASKS.md`** (ish boshlashdan oldin o'qing).

## Texnologiyalar
- **Backend** (`backend/`): Node.js + Express + MySQL (`mysql2`), JWT (`jsonwebtoken`), `bcryptjs`, `cors`, `dotenv`. Dev rejim: `nodemon`.
- **Frontend** (`frontend/`): oddiy HTML + CSS + vanilla JavaScript (framework yo'q), `fetch()` orqali backend bilan gaplashadi.
- Baza: MySQL, nomi `internet_dokon`. Yangi baza uchun `backend/sql/schema.sql`, mavjud baza uchun `backend/sql/migration_*.sql`.

## Ishga tushirish
```
cd backend && npm install && npm run dev     # http://localhost:5000
```
- Avval `backend/sql/schema.sql` ni MySQL'da ishga tushiring.
- `backend/.env` kerak (namuna: `.env.example`): `PORT`, `DB_*`, `JWT_SECRET`, `JWT_EXPIRES_IN`.
- Frontend'ni VS Code **Live Server** yoki `python3 -m http.server 8080` (`frontend/` ichida) bilan oching. API manzili `frontend/js/api.js` dagi `API_BASE` (port 5000).

## Struktura
- `backend/server.js` kirish nuqtasi, `backend/src/app.js` marshrutlar.
- `backend/src/routes/`, `controllers/`, `middleware/auth.js` (`requireAuth`, `requireAdmin`, `requireSellerOrAdmin`), `config/db.js`.
- `frontend/*.html` sahifalar, `frontend/js/` da har sahifaga mos fayl, `api.js` markaziy, `css/style.css` butun dizayn tizimi.

## Rollar
`customer`, `seller`, `admin`. Sotuvchi bo'lish: foydalanuvchi ariza beradi (`seller_status = pending`), admin tasdiqlaydi.
Rol JWT ichida saqlanadi. API yo'llarining to'liq ro'yxati `docs/TASKS.md` 5-bo'limida.

## Git (muhim)
- Kod yozilgandan keyin **o'zgarishlarni saqlash (commit) kerak**: kodni saqlamasak, yozishdan ma'no yo'q.
- Har bir tugallangan va tekshirilgan vazifadan keyin commit qiling. Xabar qisqa, buyruq ohangida, o'zbekcha (masalan: `ombor hisobi qo'shildi`). Bir commit = bitta mantiqiy o'zgarish.
- Vazifalar uchun alohida branch oching (`feature/t1-ombor`), to'g'ridan-to'g'ri `main` ga yozmang.
- **Push va merge tartibi (egasi ruxsat bergan):** har to'lqin (bir guruh vazifa) tugagach, hamma tekshiruv (testlar, ko'rib chiqish) o'tgandan keyin asosiy agent branch'larni `main` ga birlashtiradi (`--no-ff`) va oddiy `git push origin main` qiladi. Subagentlar push va merge QILMAYDI, faqat o'z branch'ida commit qiladi. Push'dan oldin `git fetch` bilan `origin/main` ajralmaganini tekshiring. `--force`, `--force-with-lease`, tarixni qayta yozish (`rebase` ulashilgan commitlarda, `reset --hard`) TAQIQLANGAN: GitHub'dagi kod boshqa odamlarniki ham bo'lishi mumkin. Ajralish chiqsa, to'xtab egasiga ayting.
- Katta o'zgarishdan oldin ish daraxti toza ekanini tekshiring (`git status`); toza bo'lmasa, avval nima borligini ayting.
- **`git add -A`, `git add .`, `git add -u` va `git commit -a` TAQIQLANGAN.** Faqat o'zgargan fayllarni nomma-nom qo'shing (`git add yo'l/fayl`), `git status` va `git diff --cached --stat` bilan tekshirib, keyin commit qiling. Sabab: `.gitignore` ga qo'shish esdan chiqqan maxfiy fayl behosdan commitga tushib ketishi mumkin.
- Hech qachon commit qilmang: `.env`, `node_modules/`, `*.zip`, kalit/parol saqlovchi har qanday fayl.
- Branch o'chirish va `reset --hard`: faqat egasi aytganda.

## Testlar (majburiy)
- Har bir yangi funksiya yoki tuzatish bilan birga test yoziladi va `backend/tests/` papkasida saqlanadi. Testsiz vazifa tugagan hisoblanmaydi.
- Ishga tushirish: `cd backend && npm test` (Node'ning ichki `node:test` kutubxonasi, yangi paket kerak emas).
- Testlar **faqat alohida test bazasida** ishlaydi (`DB_NAME` nomi `_test` bilan tugashi shart, masalan `internet_dokon_test`; aks holda yoki `NODE_ENV=production` bo'lsa test runner darhol to'xtaydi). Asosiy `internet_dokon` bazasiga tegilmaydi. Test bazani yaratish va ishga tushirish: `docs/AGENT_SETUP.md` 3a bo'limi. Har test o'z ma'lumotini `wave_test_` bilan boshlanadigan email/nom bilan yaratadi va oxirida o'chiradi.
- Frontend uchun avtomatik test yo'q, shuning uchun har frontend vazifasida qo'lda sinash qadamlari hisobotga yoziladi.

## Qoidalar
- `backend/.env` faylini **o'qimang, o'zgartirmang va hech qayerga chiqarmang**.
- Uslub: `async/await`, `try/catch` + `next(err)`, parametrli SQL (`?`), xabarlar o'zbek tilida. Bir necha bosqichli yozuvlar tranzaksiyada.
- Frontend'da foydalanuvchi matnini HTML'ga faqat `escapeHtml()` orqali qo'ying. Mavjud id va class nomlarini o'zgartirmang.
- Sxema o'zgarsa: `schema.sql` ni yangilang VA `migration_YYYYMMDD_<nom>.sql` qo'shing. Bazada SQL'ni egasi ishga tushiradi: aniq buyruqni yozib bering.
- Fayllarni o'chirishdan oldin so'rang. Yangi npm paket o'rnatishdan oldin so'rang.
- Faqat vazifaga tegishli fayllarni o'zgartiring, keraksiz refaktor qilmang. Mavjud funksiyalar (sotuvchi, admin, savat, buyurtma) buzilmasin.
- Backend o'zgargach `node --check <fayl>` ishlating va qo'lda sinash qadamlarini yozing.

## Dizayn tizimi (milliy uslub: Registon + 4 fasl)
Ranglar (hammasi `style.css` dagi `:root` o'zgaruvchilarida, qayta yozmang):
- krem fon `#F3E6D3`, och krem sirt `#FBF5EA`, anor (asosiy) `#9B2C22`, to'q matn `#5A1A12`
- feruza `#2A9D8F`, oltin `#E9C46A`, asal-sariq `#F2C14E`

Fon toza oq bo'lmasin: krem ustiga 3 ta katta xira dog' (anor, feruza, oltin) radial-gradient bilan.

Shakllar:
- Mahsulot rasmi peshtoq (arka): `border-radius: 999px 999px 24px 24px`
- Kartalar: 16px burchak, 1px krem-jigarrang chegara; narxlar monospace shriftda
- Bosh sahifa bento-grid (gap 10-12px); milliy naqsh faqat bo'lim chetlarida, 5-8% shaffoflikda
- Oziq-ovqat bo'limi `#F8E3A6`, Kiyim-kechak bo'limi `#F2C9C1`

Texnik talablar: mobil birinchi (360px), minimal shrift 14px, rasmlarda lazy loading, `prefers-reduced-motion` hurmat qilinsin.
