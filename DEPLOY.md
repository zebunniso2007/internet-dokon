# DEPLOY.md: saytni internetga chiqarish

**Tez yo'l:** serverda `./deploy.sh` (savollar bilan) yoki `./deploy.sh --yes` (muhit o'zgaruvchilari bilan). Birinchi deployda `backend/.env` ni o'zi yaratadi (JWT_SECRET tasodifiy), bazani sozlaydi, serverni pm2 bilan ishga tushiradi. `.env` mavjud bo'lsa unga tegmaydi, faqat paket va yangi migratsiyalarni yangilaydi. Quyida qo'lda bajariladigan qadamlar.

1. **MySQL**: hosting (masalan, PlanetScale/Railway/o'zingizning VPS) da baza yarating, `backend/sql/schema.sql` va `seed.sql` ni ishga tushiring.
2. **Backend**: Node 22 bor serverga `backend/` ni qo'ying, `npm ci --omit=dev`. `.env` ni `backend/.env.example` dan nusxalab to'ldiring:
   - `NODE_ENV=production`, `JWT_SECRET` (kamida 32 tasodifiy belgi: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   - `DB_*` hosting bazasi ma'lumotlari, `CORS_ORIGINS=https://sizning-sayt.uz` (majburiy), `TRUST_PROXY=1` (nginx ortida).
   - Ishga tushirish: `node server.js` (pm2 yoki systemd bilan doimiy).
3. **HTTPS**: nginx/Caddy orqali sertifikat (Let's Encrypt). Backend'ni `localhost:5000` da qoldirib, `/api` ni proxy qiling.
4. **Frontend**: `frontend/` ni statik hostingga (nginx, Netlify, GitHub Pages) qo'ying. `frontend/js/config.js` da `window.DOKON_API_BASE = 'https://api.sizning-sayt.uz/api'` (yoki bitta domen bo'lsa `'/api'`) deb yozing.
5. Tekshirish: `/` sahifa ochiladi, ro'yxatdan o'tish va buyurtma ishlaydi, brauzer konsolida CORS xatosi yo'q.

## Proxy va `TRUST_PROXY`
- nginx/Caddy ortida: `TRUST_PROXY=1` (aks holda limitlar hamma foydalanuvchiga umumiy bo'lib qoladi).
- Backend to'g'ridan-to'g'ri internetga ochiq bo'lsa: `TRUST_PROXY` ni **bo'sh** qoldiring (aks holda `X-Forwarded-For` soxtalashtirilib limit aylanib o'tiladi).
- Eslatma: tokenni `/me` orqali yangilash 30 kun bilan cheklangan, oxirgi token yana `JWT_EXPIRES_IN` (7 kun) yashaydi.
