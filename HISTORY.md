# HISTORY.md: bajarilgan ishlar (qisqa). Batafsil rejalar: TASKS.md, server: DEPLOY.md va OPS.md

Sana: 2026-12-16. VPS agenti uchun prompt: AGENT_VPS_PROMPT.md. Hammasi `integrate2` branchida (main ga hali qo'shilmagan bo'lishi mumkin: `git log main..integrate2`).

## Bajarildi
| Ish | Qayerda |
|---|---|
| Test himoyasi (faqat `*_test` baza, productionda to'xtaydi) | `backend/tests/helpers/index.js`, `AGENT_SETUP.md` |
| `alert/confirm` o'rniga `UI.confirm/alert/toast` | `frontend/js/ui.js` |
| Vaqtinchalik parol (24 soat), majburiy parol almashtirish | `authController.js`, `middleware/auth.js`, `frontend/change-password.html` |
| Buyurtmada telefon/manzil/izoh, naqd to'lov, maxfiylik qoidalari | `orderController.js`, `cart.js`, `migration_20261216_order_contact.sql` |
| Yangi dizayn, brend, animatsiya, 5 ta sahifa (about, contact, terms, privacy, delivery), SEO | `frontend/css/style.css`, `js/brand.js`, `frontend/assets/` |
| Rasm yuklash (multer, magic-byte, nginx beradi) | `uploadController.js`, `config/uploads.js`, `deploy/nginx/uploads-location.conf.snippet` |
| Kategoriya PUT/DELETE, do'kon nomi (`shop_name`), `/api/health`, graceful shutdown, so'rov logi | `backend/src` |
| OPS qo'llanma, `publish-frontend.sh`, `bump-version.sh`, `backup-offsite.sh`, nginx kuchaytirish | `OPS.md`, `scripts/` |
| Audit tuzatishlari: login kaliti, CORS, JSON 404, id tekshiruv, nginx `/api` limit | commit `77a70b6` |
| `deploy.sh`: `--help`, zaxira migratsiyadan oldin, `--rollback`, `--restore-db`, holat fayli | `deploy.sh`, `DEPLOY.md` |

## Tekshiruvlar
- Testlar: 207/207 (`cd backend && npm test`, `_test` baza kerak).
- Hujumchi sifatida backend auditi: kritik/yuqori topilma yo'q, o'rtalari tuzatildi.
- Eski baza (`bc42e40`) -> yangi migratsiyalar: ma'lumot saqlandi, takroran ham xavfsiz.
- `deploy.sh` rollback: soxta systemctl bilan sinaldi (haqiqiy systemd/VPS'da sinalmagan).

## Ochiq (kichik)
- `[TO'LDIRING: ...]` joylar: `login.html`, `about/contact/terms/privacy/delivery.html`.
- Admin oddiy mijozlarni qidirib topa olmaydi (`GET /api/auth/users?q=` yo'q), vaqtinchalik parol faqat sotuvchilarga qulay.
- Yuklangan rasmlarni tozalash va foydalanuvchi kvotasi yo'q.
- Buyurtma holati o'tishlari cheklanmagan (completed -> cancelled omborni qaytaradi).
- `shop_name` zaxira nomlar ("Sakuramori", "Admin") va yashirin belgilarni tekshirmaydi.
- CI fayli (`.github/workflows/test.yml`) token `workflow` huquqisiz yuborilmadi; nusxa: `/home/claude/test.yml.saved`.
- Telegram bot (WP-12) va admin panel dashboard (WP-16) qilinmagan.
