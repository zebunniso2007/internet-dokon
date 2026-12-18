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
2. `npm ci --omit=dev --ignore-scripts` ishga tushiradi (paketlarning o'rnatish skriptlari bajarilmaydi).
3. Baza bo'sh bo'lsa `schema.sql` va `seed.sql` ni yuklaydi.
4. `internet-dokon` systemd xizmatini yaratadi, yoqadi va ishga tushiradi (`Restart=on-failure`).
5. Backend javob berishini tekshiradi.
6. Kunlik backup cron'ini o'rnatadi (har kuni 03:30, `~/backups/internet-dokon`, 14 kun saqlanadi; baza va rasmlar papkasi).
7. Rasmlar papkasi `/var/lib/dokon/uploads` ni yaratadi (`UPLOAD_DIR`); nginx sozlamasi qo'lda: pastdagi "Mahsulot rasmlari" bo'limi.

## Keyingi deploylar (release buyrug'i)
```
cd ~/internet-dokon && git pull && ./deploy.sh && ./scripts/publish-frontend.sh
```
- Oldingi buyruq (`sudo rsync -a --delete frontend/ /var/www/sakuramori/`) o'rniga `scripts/publish-frontend.sh` ishlatiladi. U `frontend/` ni vaqtinchalik nusxaga ko'chiradi, **nusxada** barcha `?v=` ni yangi qiymatga almashtiradi (kesh yangilanadi) va `/var/www/sakuramori` ga rsync qiladi.
- Repo papkasi o'zgarmaydi, shuning uchun serverda keyingi `git pull` hech qachon "local changes" xatosi bermaydi. (`bump-version.sh` ni serverdagi git papkada to'g'ridan-to'g'ri ISHLATMANG.)
- Avval ko'rish: `./scripts/publish-frontend.sh -n` (quruq sinov, hech narsa yozilmaydi).
- Nishon qat'iy cheklangan (`--delete` ortiqcha fayllarni o'chiradi): `/var/www/sakuramori` tasdiqsiz; `/var/www/` ostidagi **boshqa** papkalar (boshqa saytlar) har doim rad etiladi; boshqa joy faqat sinov uchun `/tmp/<papka>` va aniq tasdiq bilan: `ALLOW_TARGET=/tmp/sinov ./scripts/publish-frontend.sh /tmp/sinov` (qolgan hamma yo'l rad etiladi). Nishon yo'lida symlink bo'lsa (standart `/var/www/sakuramori` ning o'zi symlink bo'lsa ham) rad etiladi. Nishon `/`, bo'sh, tizim papkasi yoki repo papkasining o'zi bo'lsa ham rad etiladi. `/uploads/` (rasm yuklash) `--delete` dan himoyalangan.
- `.env` dagi mavjud qatorlarga **tegilmaydi**. Yetishmayotgan kalitlar oxiriga qo'shiladi (masalan `HOST`).
- Baza ma'lumotlari saqlanadi: sxema faqat baza bo'sh bo'lsa yuklanadi. Yangi `migration_YYYYMMDD_*.sql` fayllar faqat bir marta qo'llanadi.
- Xizmat qayta ishga tushiriladi. Cron qayta qo'shilmaydi.

### Bitta buyruq bilan yangilash
`./deploy.sh` ni o'zi: `git pull --ff-only` -> zaxira -> paketlar -> migratsiyalar -> qayta ishga tushirish -> tekshiruv -> frontend nashri (`/var/www/sakuramori` mavjud bo'lsa, `FRONTEND_DIR` bilan o'zgartiriladi). Har qadam oldingisi muvaffaqiyatli bo'lsagina bajariladi, xatoda to'xtaydi. `--no-pull` va `--no-frontend` bilan qadamlarni o'chirish mumkin. nginx va rasm papkasini sozlash bir martalik (quyida).

### Zaxira va orqaga qaytarish (`deploy.sh` parametrlari)
- Har deployda baza zaxirasi migratsiyadan **oldin** olinadi (olinmasa deploy to'xtaydi). Holat `~/backups/internet-dokon/.deploy-state` fayliga yoziladi (oldingi commit va zaxira fayli).
- Barcha parametrlar: `./deploy.sh --help`.
- Orqaga qaytarish (ma'lumot saqlanadi): `./deploy.sh --rollback`. Holat fayli bo'lmasa (birinchi yangilanish): `ROLLBACK_COMMIT=bc42e40 ./deploy.sh --rollback`.
- Bazani ham deploy oldidagi holatga tiklash (keyingi buyurtmalar yo'qoladi): `./deploy.sh --rollback --restore-db`.
- Rollbackdan keyin `./scripts/publish-frontend.sh` ni ham ishga tushiring. Oldinga qaytish: `git checkout <branch> && ./deploy.sh`.
- Birinchi marta `deploy_migrations` jadvali yo'q bo'lsa, yangi migratsiyalar "qo'llangan" deb belgilanib o'tkazib yuboriladi: avval `sudo mysql <baza> -e "SHOW TABLES LIKE 'deploy_migrations'"` bilan tekshiring.

## Nginx va HTTPS (qo'lda, `deploy.sh` oxirida ko'rsatiladi)
1. DNS: `sakuramori.uz` A yozuvi serverning IP'siga yo'naltirilgan bo'lsin. Tekshirish: `getent hosts sakuramori.uz`
2. Nginx bloki `/etc/nginx/sites-available/sakuramori.uz` da. Namuna `deploy.sh` chiqishida. Qisqacha:
   - `root /var/www/sakuramori;` (statik sayt; `publish-frontend.sh` shu yerga nashr qiladi. `deploy.sh --nginx` ni `FRONTEND_DIR=/var/www/sakuramori ./deploy.sh --nginx` bilan ishlating, shunda nginx uy papkangizga kirishi shart bo'lmaydi)
   - `location /api/ { proxy_pass http://127.0.0.1:5000; ... }`
   - Yoqish: `sudo ln -s ... /etc/nginx/sites-enabled/` va `sudo nginx -t && sudo systemctl reload nginx`
3. HTTPS: `sudo apt install certbot python3-certbot-nginx` va `sudo certbot --nginx -d sakuramori.uz`
4. Frontend katalogi nginx uchun o'qiladigan bo'lsin (`namei -m /var/www/sakuramori/index.html`). Aks holda 403 chiqadi. `publish-frontend.sh` fayllarni 644/755 ruxsat bilan yozadi.
5. Frontend API manzili `/api` (bitta domen). `frontend/js/config.js` buni o'zi tanlaydi; boshqa manzil kerak bo'lsa `API_BASE=... ./deploy.sh`.
   Sertifikatdan oldin HTTP orqali sinasangiz, `CORS_ORIGINS` ga `http://sakuramori.uz` ni ham qo'shing.

## Mahsulot rasmlari (yuklash) - bir martalik server sozlamasi
Rasmlar diskda `/var/lib/dokon/uploads` da saqlanadi (`.env` dagi `UPLOAD_DIR`), saytga nginx beradi (Express emas). Backend xizmati `deploy.sh` ishga tushirgan foydalanuvchi nomidan ishlaydi (`id -un`); quyida shu foydalanuvchi `$USER`.

1. Papka (agar `./deploy.sh` ni server rejimida yurgizgan bo'lsangiz, u buni o'zi qiladi; qo'lda ham xavfsiz):
```
# Ota papka faqat root'niki (711): boshqa hech kim ichida nom almashtira yoki symlink qo'ya olmaydi,
# backend va nginx ichiga kira oladi, lekin ro'yxatni ko'ra olmaydi. Bu papkada boshqa narsa saqlamang.
sudo install -d -o root -g root -m 711 /var/lib/dokon
sudo install -d -o "$USER" -g "$USER" -m 750 /var/lib/dokon/uploads    # faqat birinchi marta (mavjud papkaning guruhini almashtiradi)
grep -q '^UPLOAD_DIR=' ~/internet-dokon/backend/.env || echo 'UPLOAD_DIR=/var/lib/dokon/uploads' >> ~/internet-dokon/backend/.env
```
   `deploy.sh` yo'lni qat'iy tekshiradi (u `sudo` bilan `mkdir/chown/chmod` qiladi): standart `/var/lib/dokon/uploads` tasdiqsiz; boshqa yo'l faqat `ALLOW_UPLOAD_DIR=<aynan shu yo'l> ./deploy.sh` bilan va u ham tizim papkalari (`/`, `/etc`, `/usr`, `/var`, `/var/lib/<xizmat>`, `/home`, `/root`, `/opt`, `/boot`, `/tmp`, `/var/www` ...) bo'lmasligi, kamida 3 qismli (masalan `/srv/dokon/uploads`) bo'lishi kerak. Yo'lning birorta qismi symlink bo'lsa, papka haqiqiy papka bo'lmasa yoki ota papka root'niki bo'lmasa, deploy to'xtaydi (hech narsaning egasi o'zgarmaydi).
2. nginx o'qiy olishi uchun. Ikki xavfsiz usuldan **bittasini** tanlang. Ikkalasida ham nginx (`www-data`) faqat shu papkani o'qiydi, boshqa fayllaringizga kira olmaydi. Nginx foydalanuvchisi `www-data` emas bo'lsa: `ps -o user= -C nginx | sort -u`.

   **A) setgid guruh (tavsiya, `acl` paketi kerak emas).** Papka guruhi `www-data`, setgid biti (`2` raqami) tufayli ichida yaratilgan har yangi fayl ham avtomatik `www-data` guruhida bo'ladi. Backend fayllarni `640` bilan yozadi: egasi o'qiydi/yozadi, `www-data` faqat o'qiydi, boshqalar hech narsa.
```
# Hozir (backend sizning foydalanuvchingiz nomidan ishlaydi). Ota papka root'niki, 711 (1-qadam):
sudo install -d -o root    -g root     -m 711  /var/lib/dokon
sudo install -d -o "$USER" -g www-data -m 2750 /var/lib/dokon/uploads
# Papkada eski rasmlar bo'lsa, ularni ham guruhga o'tkazing. Faqat oddiy fayllar (! -type l: symlink ortidan
# bormaymiz, aks holda papkaga qo'yilgan symlink orqali tizim faylining guruhi/ruxsati o'zgarib ketardi),
# faqat shu papkaning o'zida (-maxdepth 1: rasmlar ichki papkasiz saqlanadi), boshqa diskka o'tmasdan (-xdev).
# chmod sudo'siz, fayl egasi sifatida (rasmlar sizniki); chgrp esa root kerak (siz www-data guruhida emassiz).
find /var/lib/dokon/uploads -xdev -mindepth 1 -maxdepth 1 -type f ! -type l -user "$USER" -exec chmod 640 {} +
sudo find /var/lib/dokon/uploads -xdev -mindepth 1 -maxdepth 1 -type f ! -type l -exec chgrp -h www-data {} +
# Keyinchalik `dokon` tizim foydalanuvchisiga o'tganda (docs/OPS.md "Xavfsizlik: keyingi qadamlar"): -o "$USER" o'rniga -o dokon
#   sudo install -d -o root  -g root     -m 711  /var/lib/dokon
#   sudo install -d -o dokon -g www-data -m 2750 /var/lib/dokon/uploads
#   sudo find /var/lib/dokon/uploads -xdev -mindepth 1 -maxdepth 1 -type f ! -type l -exec chown -h dokon:www-data {} +
```
   Tekshirish: `stat -c '%A %U:%G' /var/lib/dokon/uploads` > `drwxr-s--- <egasi>:www-data` (`s` = setgid). `deploy.sh` mavjud papkaning guruhini o'zgartirmaydi (faqat egasini, `chown -h`, rekursiv emas), shuning uchun bu sozlama deploylardan keyin ham saqlanadi. Ota papkani esa har deployda `root:root 711` holatiga keltiradi.

   **B) ACL** (`acl` paketi):
```
sudo apt install -y acl
sudo install -d -o root -g root -m 711 /var/lib/dokon   # 1-qadamdagidek: ota papka root'niki
sudo setfacl -m u:www-data:rx /var/lib/dokon/uploads
sudo setfacl -d -m u:www-data:rx /var/lib/dokon/uploads
```
   (`/var/lib/dokon` 711: hamma faqat `x` oladi, ya'ni ichidagi nomni bilsa kiradi, ro'yxatni ko'ra olmaydi; `uploads` ning o'zi 750, shuning uchun begonalar baribir kira olmaydi. `-d` yangi fayllar uchun avtomatik o'qish huquqi.)

   **Qilmang:** `www-data` ni o'z foydalanuvchingiz guruhiga qo'shish (`usermod -aG <user> www-data`): nginx sizning guruhingiz o'qiy oladigan HAMMA narsani (uy papka, `.env` nusxalari, zaxiralar) o'qiy boshlaydi. `chmod o+x/o+r` ham qilmang: papka hamma uchun ochiladi.
3. nginx bloklari: `deploy/nginx/uploads-location.conf.snippet` ichidagi bloklarni (`/uploads/`, `/api/uploads`, `/api/auth/`, `/api/`) `sakuramori.uz` ning `server { ... }` ichiga qo'shing; snippet tepasidagi izohda yozilgan zonalarni (`limit_req_zone`, `limit_conn_zone`, `map`) esa sayt faylining **eng tepasiga**, `server {` dan oldin (bu http{} darajasi) qo'shing. Oldin `headers.conf.snippet` va `proxy.conf.snippet` ni `/etc/nginx/snippets/sakuramori-{headers,proxy}.conf` ga o'rnating (docs/OPS.md 7.1 va 7.7). Yangi o'rnatishda `deploy/nginx/sakuramori.uz.conf` shabloni bularning hammasini allaqachon o'z ichiga oladi:
```
sudo cp /etc/nginx/sites-available/sakuramori.uz /etc/nginx/sites-available/sakuramori.uz.bak-$(date +%Y%m%d)   # zaxira
sudo nano /etc/nginx/sites-available/sakuramori.uz        # snippet'ni qo'shing
sudo nginx -t                                              # XATO bo'lsa reload QILMANG
sudo systemctl reload nginx
```
   **Orqaga qaytarish:** `sudo cp /etc/nginx/sites-available/sakuramori.uz.bak-<sana> /etc/nginx/sites-available/sakuramori.uz && sudo nginx -t && sudo systemctl reload nginx`.
4. Kodni yangilash: `cd ~/internet-dokon && git pull && ./deploy.sh` (yangi paket `multer` uchun `npm ci` ni deploy.sh o'zi bajaradi).
5. Tekshirish (login qilingan sotuvchi tokeni bilan; kichik PNG yuboring):
```
curl -s -XPOST https://sakuramori.uz/api/uploads -H "Authorization: Bearer <TOKEN>" -F image=@rasm.png
# -> {"url":"/uploads/<32 hex>.png"}; keyin brauzerda https://sakuramori.uz/uploads/<fayl> ochilishi kerak
curl -sI https://sakuramori.uz/uploads/<fayl> | grep -i -E 'nosniff|content-security|cross-origin'   # CSP: default-src 'none'; sandbox
```
   Rasm yuklansa-yu, ochilmasa: odatda ruxsat muammosi (2-qadam). `sudo -u www-data stat /var/lib/dokon/uploads/<fayl>` bilan tekshiring.

### Backup (bazaga qo'shimcha: rasmlar ham)
`scripts/backup-db.sh` endi har ishga tushganda baza nusxasi bilan birga `UPLOAD_DIR` ni ham `~/backups/internet-dokon/uploads-<sana>.tar.gz` qilib saqlaydi (14 kundan eskilari o'chadi; rasmlar papkasining o'ziga tegmaydi). Cron qatori o'zgarmaydi (`./deploy.sh` o'rnatgan):
```
30 3 * * * BACKUP_DIR="$HOME/backups/internet-dokon" "$HOME/internet-dokon/scripts/backup-db.sh" >> "$HOME/backups/internet-dokon/backup.log" 2>&1 # internet-dokon-backup
```
Rasmlarni tiklash: `tar -xzf ~/backups/internet-dokon/uploads-<sana>.tar.gz -C /var/lib/dokon/uploads`.

### Backup shifrlash (age, ochiq kalit bilan)
Baza nusxasida foydalanuvchilar ma'lumoti (email, telefon, manzil, parol xeshlari) bor. `scripts/backup-db.sh` uni `age` bilan **ochiq kalitga** shifrlay oladi: serverda faqat ochiq kalit turadi, maxfiy kalit faqat sizning kompyuteringizda. Server buzilsa yoki backup fayli tasodifan tarqalsa ham, uni o'qib bo'lmaydi.
1. Kompyuteringizda (serverda EMAS): `age-keygen -o ~/age-kalit.txt`. Chiqqan `Public key: age1...` qatorini nusxalang. `~/age-kalit.txt` ni parol menejeri/flesh-xotiraga zaxiralang: yo'qolsa, shifrlangan nusxalarni hech kim ocha olmaydi.
2. Serverda:
```
sudo apt install -y age
echo 'age1...' > ~/backups/internet-dokon/age-recipient     # faqat OCHIQ kalit
chmod 600 ~/backups/internet-dokon/age-recipient
./scripts/backup-db.sh        # chiqishda "age bilan shifrlangan" va fayl nomi *.sql.gz.age bo'lishi kerak
```
   Kalit faylda turadi, chunki cron qatorini `deploy.sh` boshqaradi (qo'lda o'zgartirilgan qatorni qayta yozadi). Muhit o'zgaruvchisi `AGE_RECIPIENT=age1...` ham ishlaydi va fayldan ustun.
3. Ochish (kompyuteringizda): `age -d -i ~/age-kalit.txt internet_dokon-<sana>.sql.gz.age | gunzip | head`.
- Shifrlash umuman sozlanmagan bo'lsa (na `AGE_RECIPIENT`, na `age-recipient` fayli): avvalgidek ochiq `.sql.gz` yoziladi va logda `OGOHLANTIRISH ... SHIFRLANMADI` chiqadi.
- Sozlangan bo'lsa-yu shifrlab bo'lmasa (`age` o'rnatilmagan, kalit `age1...` emas yoki `age` xato berdi): **nusxa olinmaydi**, skript `exit 1` bilan tugaydi va logda `XATO: shifrlash sozlangan...` chiqadi (ochiq nusxa jimgina yozilib qolmasin). `backup.log` ni kuzating.
- **Istisno:** `deploy.sh` migratsiya oldidan oladigan zaxira (`BACKUP_PLAINTEXT=1`) ataylab shifrlanmaydi: `./deploy.sh --rollback --restore-db` uni serverda, maxfiy kalitsiz tiklashi kerak. Bu fayllar ham 14 kundan keyin o'chadi.
- Shifrlangan kunlik nusxani serverda tiklab **bo'lmaydi** (kalit serverda yo'q). Tiklash kerak bo'lsa: kompyuteringizda yechib, ochiq `.sql.gz` ni serverga `scp` qiling, tiklagach o'chiring.
- `scripts/backup-offsite.sh` allaqachon shifrlangan `.age` faylni qayta shifrlamasdan yuboradi. Rasmlar arxivi (`uploads-*.tar.gz`) shifrlanmaydi (rasmlar saytda baribir ochiq).

### Rasm yuklashni o'chirib qo'yish (tezkor orqaga qaytarish)
nginx dan `location = /api/uploads` va `location ^~ /uploads/` bloklarini olib tashlang (`sudo nginx -t && sudo systemctl reload nginx`). Mavjud mahsulotlar va baza o'zgarmaydi, qo'lda URL kiritish ishlayveradi. Papkani o'chirmang (rasmlar yo'qoladi).

## Birinchi admin
Ro'yxatdan o'ting, so'ng bazada:
```
sudo mysql internet_dokon -e "UPDATE users SET role='admin' WHERE email='sizning@email'"
```

## Admin parolini unutsa
Ilova ichida admin parolini tiklash yo'li YO'Q (ataylab): "Parolni unutdim" so'rovi admin akkaunti uchun e'tiborsiz qoldiriladi va admin boshqa admin uchun vaqtinchalik parol ham bera olmaydi. Faqat serverda, bazaga SQL bilan tiklanadi.

1. Serverda `backend/` papkasiga kiring va yangi parolni yashirin kiriting (ekranda ko'rinmaydi, tarixga tushmaydi; kamida 8 belgi):
```
cd ~/internet-dokon/backend
read -s -r NEWPASS; export NEWPASS
```
2. Parol xeshini yarating (loyiha ham `bcryptjs` va 10 raund ishlatadi). Parol buyruq qatoriga yozilmaydi, muhit o'zgaruvchisidan olinadi:
```
HASH=$(node -e "console.log(require('bcryptjs').hashSync(process.env.NEWPASS, 10))")
unset NEWPASS
```
3. Bazada admin parolini almashtiring. `[ADMIN_EMAIL]` o'rniga admin emailini yozing:
```
sudo mysql internet_dokon -e "UPDATE users SET password_hash = '$HASH', must_change_password = 1, temp_password_expires_at = NOW() + INTERVAL 1 HOUR WHERE email = '[ADMIN_EMAIL]' AND role = 'admin'"
unset HASH
```
Eslatma: buyruq bajarilayotgan bir necha soniya xesh `ps` da ko'rinishi mumkin. Bu parolning o'zi emas, 1 soatlik vaqtinchalik xesh, lekin serverda ishonchsiz foydalanuvchilar bo'lmasligi kerak.
4. Natija `1 row` o'zgargani bo'lishi kerak. Tekshirish: `sudo mysql internet_dokon -e "SELECT id, email, role, must_change_password FROM users WHERE role='admin'"`. Hech narsa o'zgarmasa, email noto'g'ri yoki u admin emas.
5. Saytga yangi (vaqtinchalik) parol bilan kiring va darhol parolni o'zingiz xohlagan yangisiga almashtiring.

Eslatmalar:
- `must_change_password = 1` bo'lsa `temp_password_expires_at` ALBATTA to'ldirilishi kerak (yuqorida 1 soat). Bo'sh qolsa yoki muddat o'tsa, kirish rad etiladi ("Email yoki parol noto'g'ri"). Muddat o'tib ketsa, 2-3 qadamni qaytaring.
- Eski sessiyalar (tokenlar) parol almashgach avtomatik bekor bo'ladi.
- Haqiqiy parol yoki xeshni faylga, chatga va git'ga yozmang. Backend'ni qayta ishga tushirish shart emas.

## Tekshirish
- `https://sakuramori.uz` sahifasi ochiladi, ro'yxatdan o'tish va buyurtma ishlaydi.
- Brauzer konsolida CORS xatosi yo'q.
- `curl -s http://127.0.0.1:5000/` JSON javob beradi.

## Server xavfsizligi
SSH, ufw, fail2ban, nginx sarlavhalari, MySQL, backup nusxasi va tiklash mashqi: **`docs/OPS.md`** (qadamma-qadam, orqaga qaytarish bilan).

## Foydali buyruqlar
| Nima | Buyruq |
|---|---|
| Holat | `sudo systemctl status internet-dokon` |
| Loglar | `sudo journalctl -u internet-dokon -f` |
| Qayta ishga tushirish | `sudo systemctl restart internet-dokon` |
| Backup qo'lda (baza + rasmlar) | `./scripts/backup-db.sh` |
| Backup tiklash | `gunzip -c ~/backups/internet-dokon/<fayl>.sql.gz \| sudo mysql internet_dokon` (avval zaxira oling!) |
| Backup tiklashni sinash | `docs/OPS.md` 14-bo'lim (vaqtinchalik bazaga, asosiyga tegmaydi) |

## Eslatmalar
- `TRUST_PROXY=1` nginx ortida bo'lishi shart. Aks holda limitlar barcha foydalanuvchilar uchun umumiy bo'lib qoladi.
- Backend to'g'ridan-to'g'ri internetga ochiq bo'lsa, `TRUST_PROXY` ni bo'sh qoldiring (`X-Forwarded-For` soxtalashtirilishi mumkin).
- Token `localStorage` da saqlanadi. Bu qabul qilingan xavf; haqiqiy yechim `httpOnly` cookie.
- Oldin pm2 bilan ishlagan bo'lsangiz, `deploy.sh` uni o'chirib, systemd ga o'tkazadi.
