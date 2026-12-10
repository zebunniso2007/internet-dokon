# DEPLOY.md: saytni serverga chiqarish

Server: Interserver VPS. Domen: `sakuramori.uz` (DNS airnet'da). Bir serverda boshqa ilovalar ham ishlaydi, shuning uchun nginx konfiguratsiyasi avtomatik o'zgartirilmaydi.

## Talablar
- Node.js **22** (LTS). Tekshirish: `node -v`
- MySQL (serverda yoki alohida). Klient: `sudo apt install mysql-client`
- `sudo` huquqi (systemd xizmati uchun), `cron`, `iproute2` (`ss`), `curl`, `openssl`

## Port tekshiruvi (birinchi marta)
Backend `127.0.0.1:5000` da ishlaydi. Tekshiring:
```
sudo ss -tlnp | grep :5000
```
Natija bo'sh bo'lsa, port bo'sh. Band bo'lsa, `.env` dagi `PORT` ni boshqa portga o'zgartiring. `deploy.sh` bandlikni o'zi ham tekshiradi.

## Birinchi deploy
```
git clone <repo> ~/internet-dokon   # yoki mavjud papkaga git pull
cd ~/internet-dokon
./deploy.sh
```
Skript so'raydi: MySQL manzili, porti, foydalanuvchi, paroli, baza nomi, domen (`sakuramori.uz`), backend porti (`5000`), CORS manzili.

Skript qiladi:
1. `backend/.env` ni yaratadi (ruxsat 600, `JWT_SECRET` tasodifiy, `HOST=127.0.0.1`, `NODE_ENV=production`, `TRUST_PROXY=1`).
2. `npm ci --omit=dev` ishga tushiradi.
3. Baza bo'sh bo'lsa `schema.sql` va `seed.sql` ni yuklaydi.
4. `internet-dokon` systemd xizmatini yaratadi, yoqadi va ishga tushiradi (`Restart=on-failure`).
5. Backend javob berishini tekshiradi.
6. Kunlik backup cron'ini o'rnatadi (har kuni 03:30, `~/backups/internet-dokon`, 14 kun saqlanadi).

## Keyingi deploylar
```
cd ~/internet-dokon && git pull && ./deploy.sh
```
- `.env` dagi mavjud qatorlarga **tegilmaydi**. Yetishmayotgan kalitlar oxiriga qo'shiladi (masalan `HOST`).
- Baza ma'lumotlari saqlanadi: sxema faqat baza bo'sh bo'lsa yuklanadi. Yangi `migration_YYYYMMDD_*.sql` fayllar faqat bir marta qo'llanadi.
- Xizmat qayta ishga tushiriladi. Cron qayta qo'shilmaydi.

## Nginx va HTTPS (qo'lda, `deploy.sh` oxirida ko'rsatiladi)
1. DNS: `sakuramori.uz` A yozuvi serverning IP'siga yo'naltirilgan bo'lsin. Tekshirish: `getent hosts sakuramori.uz`
2. Nginx bloki `/etc/nginx/sites-available/sakuramori.uz` da. Namuna `deploy.sh` chiqishida. Qisqacha:
   - `root <repo>/frontend;` (statik sayt)
   - `location /api/ { proxy_pass http://127.0.0.1:5000; ... }`
   - Yoqish: `sudo ln -s ... /etc/nginx/sites-enabled/` va `sudo nginx -t && sudo systemctl reload nginx`
3. HTTPS: `sudo apt install certbot python3-certbot-nginx` va `sudo certbot --nginx -d sakuramori.uz`
4. Frontend katalogi nginx uchun o'qiladigan bo'lsin (`namei -m <repo>/frontend/index.html`). Aks holda 403 chiqadi.
5. Frontend API manzili `/api` (bitta domen). `frontend/js/config.js` ga `deploy.sh` yozadi.
   Sertifikatdan oldin HTTP orqali sinasangiz, `CORS_ORIGINS` ga `http://sakuramori.uz` ni ham qo'shing.

## Birinchi admin
Ro'yxatdan o'ting, so'ng bazada:
```
sudo mysql internet_dokon -e "UPDATE users SET role='admin' WHERE email='sizning@email'"
```

## Tekshirish
- `https://sakuramori.uz` sahifasi ochiladi, ro'yxatdan o'tish va buyurtma ishlaydi.
- Brauzer konsolida CORS xatosi yo'q.
- `curl -s http://127.0.0.1:5000/` JSON javob beradi.

## Foydali buyruqlar
| Nima | Buyruq |
|---|---|
| Holat | `sudo systemctl status internet-dokon` |
| Loglar | `sudo journalctl -u internet-dokon -f` |
| Qayta ishga tushirish | `sudo systemctl restart internet-dokon` |
| Backup qo'lda | `./scripts/backup-db.sh` |
| Backup tiklash | `gunzip -c ~/backups/internet-dokon/<fayl>.sql.gz \| sudo mysql internet_dokon` (avval zaxira oling!) |

## Eslatmalar
- `TRUST_PROXY=1` nginx ortida bo'lishi shart. Aks holda limitlar barcha foydalanuvchilar uchun umumiy bo'lib qoladi.
- Backend to'g'ridan-to'g'ri internetga ochiq bo'lsa, `TRUST_PROXY` ni bo'sh qoldiring (`X-Forwarded-For` soxtalashtirilishi mumkin).
- Token `localStorage` da saqlanadi. Bu qabul qilingan xavf; haqiqiy yechim `httpOnly` cookie.
- Oldin pm2 bilan ishlagan bo'lsangiz, `deploy.sh` uni o'chirib, systemd ga o'tkazadi.
