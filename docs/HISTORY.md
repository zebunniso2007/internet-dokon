# HISTORY.md: bajarilgan ishlar (qisqa). Batafsil rejalar: docs/TASKS.md, server: DEPLOY.md va docs/OPS.md

Sana: 2026-12-16. VPS agenti uchun prompt: AGENT_VPS_PROMPT.md. Hammasi `integrate2` branchida (main ga hali qo'shilmagan bo'lishi mumkin: `git log main..integrate2`).

## Bajarildi
| Ish | Qayerda |
|---|---|
| Test himoyasi (faqat `*_test` baza, productionda to'xtaydi) | `backend/tests/helpers/index.js`, `docs/AGENT_SETUP.md` |
| `alert/confirm` o'rniga `UI.confirm/alert/toast` | `frontend/js/ui.js` |
| Vaqtinchalik parol (24 soat), majburiy parol almashtirish | `authController.js`, `middleware/auth.js`, `frontend/change-password.html` |
| Buyurtmada telefon/manzil/izoh, naqd to'lov, maxfiylik qoidalari | `orderController.js`, `cart.js`, `migration_20261216_order_contact.sql` |
| Yangi dizayn, brend, animatsiya, 5 ta sahifa (about, contact, terms, privacy, delivery), SEO | `frontend/css/style.css`, `js/brand.js`, `frontend/assets/` |
| Rasm yuklash (multer, magic-byte, nginx beradi) | `uploadController.js`, `config/uploads.js`, `deploy/nginx/uploads-location.conf.snippet` |
| Kategoriya PUT/DELETE, do'kon nomi (`shop_name`), `/api/health`, graceful shutdown, so'rov logi | `backend/src` |
| OPS qo'llanma, `publish-frontend.sh`, `bump-version.sh`, `backup-offsite.sh`, nginx kuchaytirish | `docs/OPS.md`, `scripts/` |
| Audit tuzatishlari: login kaliti, CORS, JSON 404, id tekshiruv, nginx `/api` limit | commit `77a70b6` |
| Frontend QA tuzatishlari (login xato matni, klaviatura, 360px overflow, kontrast) | `frontend/js/api.js`, `orders.js`, `seller.js`, `css/style.css` |
| Admin uchun foydalanuvchi qidirish (`GET /api/auth/users?q=`) va admin sahifasida qidiruv formasi | `adminController.js`, `admin.html`, `admin.js` |
| Buyurtma holati faqat oldinga, jo'natilganni bekor qilib bo'lmaydi | `orderController.js updateStatus` |
| CI workflow nusxasi (token `workflow` huquqisiz yuborilmadi) | `.github/workflows/test.yml` |
| `deploy.sh`: `--help`, zaxira migratsiyadan oldin, `--rollback`, `--restore-db`, holat fayli | `deploy.sh`, `DEPLOY.md` |

## Tekshiruvlar
- Brauzer QA (360/768/1280, 4 rol, XSS 34 URL): XSS yo'q, 4 muhim kamchilik tuzatildi.
- Testlar: 209/209 (`cd backend && npm test`, `_test` baza kerak).
- Hujumchi sifatida backend auditi: kritik/yuqori topilma yo'q, o'rtalari tuzatildi.
- Eski baza (`bc42e40`) -> yangi migratsiyalar: ma'lumot saqlandi, takroran ham xavfsiz.
- `deploy.sh` rollback: soxta systemctl bilan sinaldi (haqiqiy systemd/VPS'da sinalmagan).

## Ochiq (kichik)
- Yuklangan rasmlarni tozalash va foydalanuvchi kvotasi yo'q.
- `shop_name` zaxira nomlar ("Sakuramori", "Admin") va yashirin belgilarni tekshirmaydi.
- CI: `.github/workflows/test.yml` (fayl ko'chirildi; GitHub'ga yuborish uchun token `workflow` huquqi kerak).
- Telegram bot (WP-12) va admin panel dashboard (WP-16) qilinmagan.
- Kichik UI: fasl tugmasi 360px da ba'zi matn ustiga tushadi; matn ichidagi havolalar 44px dan past; login/register/parol sahifalarida <h1> o'rniga <h2>.

## Brend va matnlar (2026-12-16)
- Ko'rinadigan nom "Sakuramori" -> "Sakura" (domen `sakuramori.uz`, fayl nomlari, baza o'zgarmadi). Logo va og-image dan "mori" olib tashlandi.
- Barcha `[TO'LDIRING]` joylar to'ldirildi: aloqa (telefon, email), yetkazib berish/qaytarish (7 kun, 3 ish kuni, naqd to'lov), maxfiylik. Raqamlar (7 kun, 1-3 kun) egasi tomonidan o'zgartirilishi mumkin: `frontend/delivery.html`.

## 2026-12-17
- Aloqa ma'lumotlari soxta namunaga almashtirildi (`+998 90 000 00 00`, `info@sakura.example`, "namuna" belgisi bilan); contact.html da o'quv loyihasi izohi.
- "Biz haqimizda" to'ldirildi (Sakura nima, xaridor/sotuvchi qanday ishlaydi, qadriyatlar, rejalar, o'quv loyihasi izohi).
- `API.md` qo'shildi: barcha endpointlar, autentifikatsiya, limitlar, curl namunalari.
- Parol so'rovlari: foydalanuvchi `forgot-request` yuboradi, admin ro'yxatni ko'rib vaqtinchalik parol beradi (backend agenti qo'shmoqda).
- Yordam paneli (admin uchun parol so'rovlari va foydalanuvchi qidiruvi) frontend agenti tomonidan qilinmoqda.
- To'lov usuli bo'limi: karta yo'q, faqat naqd; "tez orada onlayn to'lov (Click/Payme)" yozuvi (delivery, terms, about).
- Karta formasi ATAYLAB qilinmadi: o'quv loyiha bo'lsa ham haqiqiy to'lovga o'xshab, foydalanuvchini karta ma'lumotini kiritishga undamasligi uchun.
