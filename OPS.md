# OPS.md: server xavfsizligi va ishonchliligi (qadamma-qadam)

Bu qo'llanma VPS (Interserver) uchun. Har bir bo'lim: **Nima uchun**, **Buyruqlar**, **Tekshirish**, **Orqaga qaytarish**.
Buyruqlarni serverda siz o'zingiz bajarasiz. Hech narsani ko'r-ko'rona nusxalamang: avval "Nima uchun" ni o'qing.

Belgilar:
- `[TO'LDIRING: ...]` degani: bu ma'lumot repoda yo'q, serverda o'zingiz tekshirib, o'rniga yozasiz.
- Repoda tasdiqlangan: domen `sakuramori.uz`, backend `127.0.0.1:5000`, xizmat nomi `internet-dokon`, backup `~/backups/internet-dokon` (cron 03:30, 14 kun), nginx fayli odatda `/etc/nginx/sites-available/sakuramori.uz`.
- Serverda boshqa ilovalar ham bor (TASKS.md: nginx 80/443, portlar 3000, 8000, 8790, 8888). Ularga zarar bermang: ufw va nginx global o'zgarishlarini ehtiyotkorlik bilan qiling.

> **Oltin qoida:** har o'zgarishdan oldin eski holatning nusxasini oling, o'zgarishdan keyin tekshiring, buzilsa orqaga qaytaring.
> nginx uchun doim: `sudo nginx -t` muvaffaqiyatli bo'lsa **keyin** `sudo systemctl reload nginx`.

---

## 0. Tavsiya etilgan tartib

1. Holatni tekshirish (faqat o'qish, hech narsa o'zgarmaydi), 1-bo'lim
2. Backup + tiklash mashqi (RESTORE DRILL), 14-bo'lim
3. Off-server backup, 13-bo'lim
4. Avtomatik yangilanishlar va certbot, 5 va 6-bo'limlar
5. `.env` ruxsati, backend manzili tekshiruvi, 9 va 10-bo'limlar
6. nginx: sarlavhalar, gzip, xato sahifalari, 7-bo'lim
7. fail2ban, 4-bo'lim
8. ufw, 3-bo'lim
9. SSH faqat kalit bilan, 2-bo'lim (eng xavfli qadam: oxirgi bo'lib, ikkinchi sessiya ochiq holda)
10. systemd mustahkamlash, 11-bo'lim
11. MySQL alohida foydalanuvchi, 12-bo'lim
12. Monitoring, 15-bo'lim
13. Keyinroq: CSP, HSTS, uzoq kesh, www yo'naltirish, limit_req (7-bo'limning oxiri)

Boshlashdan oldin VPS panelidan snapshot (to'liq nusxa) olish tavsiya etiladi: `[TO'LDIRING: Interserver panelida snapshot bormi va qayerda]`.

---

## 1. Hozirgi holatni tekshirish (hech narsa o'zgartirmaydi)

**Nima uchun:** serverda oldin sozlangan narsalar bo'lishi mumkin (masalan VPS monitor bilan birga SSH mustahkamlangan, boshqa SSH port). Taxmin qilmasdan, avval ko'ramiz.

```bash
# SSH: port, root kirishi, parol bilan kirish
sudo sshd -T | grep -E 'port|permitroot|passwordauth'
# Firewall
sudo ufw status verbose
# Qaysi portlar tashqariga ochiq (0.0.0.0 yoki [::] bo'lsa, tashqariga ochiq)
sudo ss -ltnp
# Boshqa xizmatlar
systemctl is-active fail2ban unattended-upgrades nginx mysql internet-dokon 2>&1
systemctl list-timers | grep -i -E 'certbot|apt-daily'
```

Natijani yozib qo'ying: `ssh port = [TO'LDIRING]`, `ufw = [TO'LDIRING: faol/nofaol]`, `fail2ban = [TO'LDIRING]`.
Quyidagi bo'limlardagi `<SSH_PORT>` o'rniga shu yerda ko'rgan portni yozing (`22` deb taxmin qilmang).

---

## 2. SSH: faqat kalit bilan kirish, root o'chirilgan, parol o'chirilgan

> ### OGOHLANTIRISH: o'zingizni serverdan qulflab qo'yishingiz mumkin
> 1. Hozirgi SSH oynasini **YOPMANG**. Bu 1-sessiya.
> 2. Yangi o'zgarishni 1-sessiyada yozing, so'ng **yangi** terminalda (2-sessiya) kalit bilan kirib ko'ring.
> 3. 2-sessiya ishlasa ham 1-sessiyani yopishdan oldin 2-sessiyada `sudo -v` ishlashini tekshiring.
> 4. Agar kirib bo'lmasa: 1-sessiyada o'zgarishni qaytaring (pastdagi "Orqaga qaytarish"). Hosting panelidagi konsol: `[TO'LDIRING: Interserver paneldagi konsol/VNC nomi]`.

**Nima uchun:** parolni mashina tez ketma-ket sinab, taxmin qilib oladi. Kalitni taxmin qilib bo'lmaydi. `root` bilan kirishni o'chirsak, hujumchi foydalanuvchi nomini ham bilishi kerak bo'ladi.

**Shartlar (avval tekshiring):**
- Oddiy (root bo'lmagan) foydalanuvchi bor va `sudo` ishlaydi: `sudo -v`.
- O'sha foydalanuvchi bilan SSH **kalit** orqali kira olasiz. Kompyuteringizdan tekshirish: `ssh -o PreferredAuthentications=publickey -o PasswordAuthentication=no <foydalanuvchi>@<server> -p <SSH_PORT> 'echo kalit ishlayapti'`. Ishlamasa, kalitni qo'shing: `ssh-copy-id -p <SSH_PORT> <foydalanuvchi>@<server>`.

**Buyruqlar (1-sessiyada):**
```bash
# Sshd shu papkadagi fayllarni asosiy fayldan OLDIN o'qiydi va birinchi topilgan qiymat g'olib bo'ladi.
# Shuning uchun fayl nomi "00-" bilan boshlanadi (50-cloud-init.conf kabilarni bosib o'tadi).
sudo tee /etc/ssh/sshd_config.d/00-sakuramori-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitEmptyPasswords no
MaxAuthTries 4
EOF
# Sintaksis tekshiruvi: xato bo'lsa hech narsa chiqmaydi. Xato chiqsa, reload QILMANG.
sudo sshd -t || { echo 'XATO: sshd sozlamasi noto‘g‘ri, reload QILMANG'; false; }
# Haqiqiy (yakuniy) qiymatlar:
sudo sshd -T | grep -E '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication) '
# Qo'llash (Ubuntu/Debian'da xizmat nomi `ssh`; `sshd` bo'lsa shuni yozing). reload mavjud ulanishlarni uzmaydi.
sudo sshd -t && sudo systemctl reload ssh
```

**Tekshirish:**
1. YANGI terminal (2-sessiya): `ssh -p <SSH_PORT> <foydalanuvchi>@<server>` kalit bilan kirishi kerak, so'ng `sudo -v`.
2. Parol o'chganini tekshirish (kompyuteringizdan): `ssh -p <SSH_PORT> -o PubkeyAuthentication=no -o PreferredAuthentications=password <foydalanuvchi>@<server>`. Natija: `Permission denied (publickey)`.
3. Root kirishi: `ssh -p <SSH_PORT> root@<server>`. Natija: `Permission denied`.
4. `sudo sshd -T` chiqishida `permitrootlogin no` va `passwordauthentication no` ko'rinsin. Boshqacha bo'lsa, boshqa fayl bosib o'tayapti: `sudo grep -rn -i -E 'PasswordAuthentication|PermitRootLogin' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/`.

**Orqaga qaytarish (1-sessiyada):**
```bash
sudo rm /etc/ssh/sshd_config.d/00-sakuramori-hardening.conf
sudo sshd -t && sudo systemctl reload ssh
```

Eslatma: bu qadamda SSH portini o'zgartirmaymiz. Portni o'zgartirish ufw va fail2ban bilan birga qilinadi, alohida ish.

---

## 3. ufw (firewall): faqat SSH va Nginx

**Nima uchun:** kerak bo'lmagan portlar (MySQL, 5000 va boshqalar) internetdan yopiq bo'lsin. Backend allaqachon `127.0.0.1` da, ufw ikkinchi qatlam.

> **OGOHLANTIRISH (ixtiyoriy bo'lim, ehtiyot bo'ling):** bu serverda boshqa ilovalar ham bor (3000, 8000, 8790, 8888 portlari). `ufw default deny incoming` + `ufw enable` ularni tashqaridan YOPIB qo'yadi va noto'g'ri SSH porti yozilsa sizni serverdan uzib tashlaydi. Buyruqlarni to'liq ko'chirib ishga tushirmang. Tartib: (1) `sudo ss -ltnp` va `grep -i '^Port' /etc/ssh/sshd_config` bilan haqiqiy portlarni aniqlang; (2) har bir tashqaridan kerak port uchun `ufw allow` yozing (SSH porti ham, haqiqiy raqam bilan); (3) faqat shundan keyin `enable`; (4) ochiq SSH sessiyani yopmay, yangi terminalda ulanib ko'ring. Ishonchingiz komil bo'lmasa, bu bo'limni o'tkazib yuboring: backend baribir `127.0.0.1` da va MySQL tashqariga ochiq emas.
> Tashqaridan kerak bo'lgan boshqa portlar: `[TO'LDIRING]`.

**Buyruqlar:**
```bash
sudo ufw status verbose        # holat
# Agar "inactive" bo'lsa, YOQISHDAN OLDIN (aks holda SSH uzilib qoladi):
sudo ufw allow <SSH_PORT>/tcp
sudo ufw allow 'Nginx Full'    # 80 va 443
# [TO'LDIRING: boshqa kerakli portlar bo'lsa: sudo ufw allow <PORT>/tcp]
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw enable
```

**Tekshirish:**
```bash
sudo ufw status numbered       # faqat SSH va Nginx Full (va siz qo'shgan portlar) ko'rinsin
curl -sI https://sakuramori.uz | head -1     # sayt ishlayapti
```
Va yangi terminalda SSH ulanishini qayta sinang (ochiq sessiyani yopmay).

**Orqaga qaytarish:** `sudo ufw disable` (qoidalar saqlanadi). Bitta qoidani o'chirish: `sudo ufw status numbered` so'ng `sudo ufw delete <raqam>`.

---

## 4. fail2ban (parol taxmin qilishni to'xtatish)

**Nima uchun:** ketma-ket xato kirish urinishlarini qilgan IP manzilni vaqtincha bloklaydi.

Avval bor-yo'qligini tekshiring (VPS monitor mustahkamlashida o'rnatilgan bo'lishi mumkin; bor bo'lsa, ustidan yozmang):
```bash
systemctl is-active fail2ban; sudo fail2ban-client status 2>&1 | head
```

**Buyruqlar (o'rnatilmagan bo'lsa):**
```bash
sudo apt update && sudo apt install -y fail2ban
# O'zingizning IP manzilingizni ignoreip ga yozing, aks holda o'zingiz bloklanib qolasiz: [TO'LDIRING: sizning IP]
sudo tee /etc/fail2ban/jail.d/sakuramori.local >/dev/null <<'EOF'
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
# ignoreip = 127.0.0.1/8 ::1 <SIZNING_IP>

[sshd]
enabled = true
port    = <SSH_PORT>
backend = systemd
EOF
sudo systemctl enable --now fail2ban
sudo systemctl restart fail2ban
```

**Tekshirish:**
```bash
sudo fail2ban-client status sshd      # "Status for the jail: sshd" chiqsin
sudo fail2ban-client get sshd maxretry
```
Bloklangan IP'ni qaytarish: `sudo fail2ban-client set sshd unbanip <IP>`.

**Orqaga qaytarish:** `sudo rm /etc/fail2ban/jail.d/sakuramori.local && sudo systemctl restart fail2ban` (butunlay o'chirish: `sudo systemctl disable --now fail2ban`).

---

## 5. unattended-upgrades (xavfsizlik yangilanishlari avtomatik)

**Nima uchun:** xavfsizlik teshiklari tez yopilsin, siz esdan chiqarmang.

```bash
sudo apt update && sudo apt install -y unattended-upgrades
# Yoqish (interaktiv "Ha" tanlash o'rniga fayl yoziladi):
sudo tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
```
Avtomatik qayta yuklash (reboot) qo'shmaymiz: server o'zi o'chib yonmasin. Yadro yangilansa `/var/run/reboot-required` fayli paydo bo'ladi, shunda qulay vaqtda `sudo reboot`.

**Tekshirish:**
```bash
sudo unattended-upgrade --dry-run --debug 2>&1 | tail -5     # xatosiz tugasin
systemctl list-timers | grep apt-daily                       # timer'lar ro'yxatda
ls /var/run/reboot-required 2>/dev/null && echo "qayta yuklash kerak"
```

**Orqaga qaytarish:** `/etc/apt/apt.conf.d/20auto-upgrades` dagi ikkala `"1"` ni `"0"` qiling yoki `sudo apt remove unattended-upgrades`.

---

## 6. certbot: sertifikat avtomatik yangilanishi

**Nima uchun:** Let's Encrypt sertifikati 90 kun amal qiladi. Yangilanish buzilsa sayt bir kunda "xavfsiz emas" bo'lib qoladi.

```bash
sudo certbot certificates                 # amal qilish muddati ko'rinadi
sudo certbot renew --dry-run              # haqiqiy yangilash sinovi (hech narsa o'zgarmaydi)
# Timer: apt bilan o'rnatilgan bo'lsa "certbot.timer", snap bilan bo'lsa "snap.certbot.renew.timer"
systemctl list-timers | grep -i certbot
```

**Tekshirish:** `renew --dry-run` oxirida `Congratulations, all simulated renewals succeeded` chiqsin; timer ro'yxatda va `NEXT` vaqti bor.
Xato bo'lsa: odatda 80-port yopiq (ufw!) yoki nginx blok topilmayapti. `sudo journalctl -u certbot -n 50` (yoki `/var/log/letsencrypt/letsencrypt.log`).

**Orqaga qaytarish:** o'zgarish kiritmaymiz, qaytarish kerak emas.

---

## 7. nginx mustahkamlash

Hammasi `sudo nginx -t` dan keyin `reload`. Avval sayt faylini aniqlang va nusxa oling:
```bash
sudo nginx -T 2>/dev/null | grep -n -E 'server_name|configuration file'    # sakuramori.uz qaysi faylda
SITE=/etc/nginx/sites-available/sakuramori.uz       # [TO'LDIRING: fayl nomini tasdiqlang]
sudo cp -a "$SITE" "$SITE.bak-$(date +%Y%m%d)"
```
**Umumiy orqaga qaytarish:** `sudo cp -a "$SITE.bak-<sana>" "$SITE" && sudo nginx -t && sudo systemctl reload nginx`.

certbot ishlatilgan bo'lsa, `$SITE` ichida ikkita `server { }` bor: 80 (yo'naltirish) va 443 (haqiqiy sayt). Quyida "HTTPS blok" = `listen 443 ssl` bor blok.

### 7.1. server_tokens off, xavfsizlik sarlavhalari, gzip, HTML keshi

**Nima uchun:**
- `server_tokens off`: nginx versiyasini yashiradi (hujumchiga yengil topshiriq bermaymiz).
- `X-Content-Type-Options: nosniff` (shablonda bor), `Referrer-Policy`, `X-Frame-Options: DENY` (saytni boshqa sayt ichiga `<iframe>` qilib, bosishga aldashni to'xtatadi; zamonaviy muqobili CSP `frame-ancestors`, 7.2 da), `Permissions-Policy` (kamera, mikrofon, joylashuv o'chiq).
- `gzip`: css/js hajmi 3-4 marta kamayadi, sayt tezroq.
- HTML `no-cache`: yangi versiya darhol ko'rinadi.

```bash
# Repoda: deploy/nginx/hardening.conf.snippet (sinalgan: nginx 1.24 da `nginx -t` va curl bilan)
cd ~/internet-dokon
sudo install -m 644 deploy/nginx/hardening.conf.snippet /etc/nginx/snippets/sakuramori-hardening.conf
sudoedit "$SITE"
#   HTTPS server { } blokining ichiga, `root`/`index` qatorlaridan keyin, location'lardan oldin QO'SHING:
#       include snippets/sakuramori-hardening.conf;
#   Agar blokda allaqachon server_tokens, gzip yoki `expires` bor bo'lsa, takrorlanmasin (nginx -t xato beradi).
sudo nginx -t && sudo systemctl reload nginx
```

**Muhim:** nginx'da `location` ichida `add_header` yozilsa, server darajasidagi sarlavhalar o'sha location'da yo'qoladi. Shuning uchun bu loyihada location'larda `expires` ishlatiladi. Agar sizda `location /api/ { add_header ... }` kabi narsa bo'lsa, sarlavhalarni u yerga ham yozing.

**Tekshirish:**
```bash
curl -sI https://sakuramori.uz/ | grep -i -E '^(server|x-frame|x-content|referrer|permissions|cache-control)'
curl -sI -H 'Accept-Encoding: gzip' https://sakuramori.uz/js/api.js | grep -i content-encoding     # gzip
```
Kutilgan: `Server: nginx` (versiyasiz), sarlavhalar bor, `Content-Encoding: gzip`. Brauzerda saytni ochib, sahifalar va login ishlashini ko'ring.

**Orqaga qaytarish:** umumiy (yuqorida) yoki `include` qatorini o'chirib, `nginx -t && reload`.

### 7.2. Content-Security-Policy: avval FAQAT Report-Only

**Nima uchun:** CSP brauzerga "faqat shu manbalardan kod/rasm yuklan" deydi; XSS zararini kamaytiradi. Noto'g'ri yozilsa sayt buziladi, shuning uchun avval **Report-Only**: hech narsani to'smaydi, faqat brauzer konsolida "bunday bo'lardi" deb ko'rsatadi.

Frontend inline `<script>`, `onclick=`, `style=` va Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) ishlatadi, shuning uchun `'unsafe-inline'` kerak. Mahsulot rasmlari tashqi `https:` va `http:` URL bo'lishi mumkin.

HTTPS blokka qo'shing (bitta uzun qator):
```nginx
add_header Content-Security-Policy-Report-Only "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https: http:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
```
`sudo nginx -t && sudo systemctl reload nginx`.

**Tekshirish:** brauzerda barcha sahifalarni (bosh sahifa, mahsulot, savat, login, admin) oching, DevTools (F12) > Console. `[Report Only] Refused to ...` xabarlari bo'lsa, o'sha manbani ro'yxatga qo'shing. Hech narsa chiqmasa, siyosat to'g'ri. Hozircha uni majburiy (`Content-Security-Policy`) qilmang: `'unsafe-inline'` tufayli himoya cheklangan, asosiy qiymati xabar berishda.

**Orqaga qaytarish:** shu qatorni o'chirib, `nginx -t && reload`.

### 7.3. Xato sahifalari (404 va 5xx)

**Nima uchun:** nginx'ning quruq "404 Not Found" / "502 Bad Gateway" o'rniga o'zbekcha, chiroyli sahifa. Backend o'chib qolganda ham foydalanuvchi tushunarli xabar ko'radi.

Fayllar frontend papkasidan **tashqarida** turadi (`publish-frontend.sh --delete` o'chirib yubormasligi uchun).
```bash
cd ~/internet-dokon
sudo mkdir -p /var/www/sakuramori-errors
sudo install -m 644 deploy/nginx/404.html deploy/nginx/50x.html /var/www/sakuramori-errors/
sudo install -m 644 deploy/nginx/error-pages.conf.snippet /etc/nginx/snippets/sakuramori-error-pages.conf
sudoedit "$SITE"
#   HTTPS server { } blokining ichiga, location'lardan oldin:
#       include snippets/sakuramori-error-pages.conf;
sudo nginx -t && sudo systemctl reload nginx
```
**Tekshirish:** `curl -s -i https://sakuramori.uz/yoq-sahifa | head -1` > `404`, tanada `Sahifa topilmadi`. Backendni vaqtincha to'xtatib (`sudo systemctl stop internet-dokon`) `curl -s -i https://sakuramori.uz/api/categories | head -1` > `502` va o'zbekcha sahifa; keyin `sudo systemctl start internet-dokon`. Eslatma: `/api/` ga 502 da frontend umumiy "Xatolik yuz berdi" xabarini ko'rsatadi.
**Orqaga qaytarish:** `include` qatorini olib tashlash.

### 7.4. Versiyali css/js uchun uzoq kesh (faqat `publish-frontend.sh` ga o'tgandan KEYIN)

**Nima uchun:** `style.css?v=123` kabi manzillar bir yil keshlansa, sahifa tezroq ochiladi. Lekin `?v=` o'zgarmasa, foydalanuvchilar yangi kodni **bir yil** ko'rmaydi. Shuning uchun faqat `scripts/publish-frontend.sh` (u `?v=` ni o'zi yangilaydi) bilan kamida bir marta nashr qilgandan keyin yoqing.

1. `/etc/nginx/conf.d/sakuramori-cache.conf` (http darajasida):
```nginx
# ?v=<raqam> bor bo'lsa 1 yil, bo'lmasa 1 soat
map $arg_v $sakuramori_asset_expires {
    default     1h;
    "~^[0-9]+$" 1y;
}
```
2. HTTPS blokda (`location /` dan oldin):
```nginx
location ~* \.(?:css|js)$ {
    expires $sakuramori_asset_expires;
}
location ~* \.(?:png|jpg|jpeg|webp|svg|ico|woff2)$ {
    expires 30d;
}
```
`sudo nginx -t && sudo systemctl reload nginx`.

**Tekshirish:** `curl -sI 'https://sakuramori.uz/css/style.css?v=5' | grep -i cache-control` > `max-age=31536000`; `?v=` siz > `max-age=3600`.
**Orqaga qaytarish:** blokdagi location'larni va conf.d faylini o'chirish, `nginx -t && reload`.

### 7.5. HSTS (avval qisqa muddat bilan)

**Nima uchun:** brauzer saytga faqat HTTPS bilan kirishga majbur bo'ladi. Lekin bir marta eslab qolgach, HTTPS buzilsa saytga kirib bo'lmaydi (muddat tugamaguncha). Shuning uchun 5 daqiqadan boshlaymiz.

Shart: HTTPS to'liq ishlaydi, sertifikat yangilanishi (6-bo'lim) tekshirilgan. HTTPS blokka:
```nginx
add_header Strict-Transport-Security "max-age=300" always;
```
Bir necha kun muammosiz ishlasa: `max-age=86400` (1 kun), keyin `2592000` (30 kun), yakunda `31536000`. `includeSubDomains` va `preload` ni **qo'shmang** (boshqa subdomenlar HTTPS'siz bo'lishi mumkin: `[TO'LDIRING]`).
**Tekshirish:** `curl -sI https://sakuramori.uz | grep -i strict`.
**Orqaga qaytarish:** qatorni o'chirish; brauzer eslab qolgan muddat tugaguncha kutiladi (shuning uchun qisqa muddat).

### 7.6. client_max_body_size

Shablonda `client_max_body_size 200k;` bor, backend JSON limiti ham 100kb. Bu oddiy JSON so'rovlar uchun yetarli va katta so'rov bilan serverni to'ldirishni to'xtatadi. **Rasm yuklash** chiqqanda faqat o'sha yo'l uchun oshiring (butun saytga emas):
```nginx
location = /api/<yuklash-yo'li> { client_max_body_size 5m; proxy_pass http://127.0.0.1:5000; ...(proxy_set_header qatorlari /api/ dagi kabi) }
```
`[TO'LDIRING: yuklash endpoint yo'li va hajm limiti rasm yuklash reliziga qarab]`.
Tekshirish: `sudo nginx -T | grep client_max_body_size`.

### 7.7. `/uploads/` (rasm yuklash)

`deploy/nginx/uploads-location.conf.snippet` hozir `main` da **yo'q**: u rasm yuklash (image-upload) relizi bilan keladi. O'sha relizdan keyin shu bo'limga ulash qadamlari qo'shiladi. Hozir bu qadamni o'tkazib yuboring. Eslatma: `publish-frontend.sh` nishon papkadagi `/uploads/` ni `--delete` dan himoya qiladi.

### 7.8. www -> asosiy domen yo'naltirish

**Shart:** DNS da `www.sakuramori.uz` yozuvi bor `[TO'LDIRING: bormi?]` va sertifikat `www` ni ham qamrasin:
`sudo certbot --nginx -d sakuramori.uz -d www.sakuramori.uz` (certbot savollariga javob bering).
Keyin alohida blok qo'shing (`$SITE` oxiriga):
```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name www.sakuramori.uz;
    ssl_certificate     /etc/letsencrypt/live/sakuramori.uz/fullchain.pem;   # [TO'LDIRING: certbot yo'li, `sudo certbot certificates` da ko'rinadi]
    ssl_certificate_key /etc/letsencrypt/live/sakuramori.uz/privkey.pem;
    return 301 https://sakuramori.uz$request_uri;
}
```
(80-portdagi www ni certbot o'zi yo'naltiradi; bo'lmasa `server_name www.sakuramori.uz; return 301 https://sakuramori.uz$request_uri;` blokini qo'shing.)
**Tekshirish:** `curl -sI https://www.sakuramori.uz/abc | grep -i -E '^(HTTP|location)'` > `301` va `Location: https://sakuramori.uz/abc`.
**Orqaga qaytarish:** blokni o'chirish (yoki umumiy qaytarish).

### 7.9. (Ixtiyoriy) `/api/auth/` uchun limit_req

**Nima uchun:** backend'ning o'z limiteri bor (login, register, parol). Bu nginx darajasidagi qo'shimcha qatlam: backend'ga yetmasdan ham so'rovlarni kesadi. `TRUST_PROXY=1` bo'lishi shart (u allaqachon bor), aks holda hammasi bitta IP bo'lib ko'rinadi.

1. `/etc/nginx/conf.d/sakuramori-limit.conf`: `limit_req_zone $binary_remote_addr zone=sakuramori_auth:10m rate=10r/m;`
2. HTTPS blokda, `location /api/` dan **oldin** (nginx aniqroq prefiksni tanlaydi):
```nginx
location /api/auth/ {
    limit_req zone=sakuramori_auth burst=10 nodelay;
    limit_req_status 429;
    proxy_pass http://127.0.0.1:5000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```
(proxy qatorlari `location /api/` dagi bilan bir xil bo'lsin.) Namuna: `deploy/nginx/sakuramori.uz.conf` ichida izohda.
**Tekshirish:** `for i in $(seq 1 16); do curl -s -o /dev/null -w "%{http_code} " https://sakuramori.uz/api/auth/me; done` > oxirida `429` lar chiqadi (lokal sinovda shunday bo'ldi). Diqqat: bu sizni ham vaqtincha bloklaydi, bir daqiqa kuting.
**Orqaga qaytarish:** blok va conf.d faylini o'chirish.

---

## 8. Serverdagi nginx faylini repodagi shablon bilan solishtirish

Serverdagi fayl certbot bilan o'zgargan, shuning uchun shablon (`deploy/nginx/sakuramori.uz.conf`) bilan to'liq almashtirmang: faqat yuqoridagi bo'laklarni qo'shing. `deploy.sh --nginx` mavjud va farq qiladigan faylni o'zi bosmaydi (ogohlantiradi).

---

## 9. Backend faqat 127.0.0.1 da tinglashi

**Nima uchun:** agar backend `0.0.0.0:5000` da bo'lsa, nginx'ni chetlab o'tib to'g'ridan-to'g'ri ulanish mumkin (limitlar va sarlavhalarsiz), `X-Forwarded-For` soxtalashtiriladi.

```bash
sudo ss -ltnp | grep -E ':5000\b'
```
**Kutilgan:** `127.0.0.1:5000` (yoki `LISTEN ... 127.0.0.1:5000 ... node`). `0.0.0.0:5000` yoki `*:5000` bo'lsa xato: `backend/.env` da `HOST=127.0.0.1` bo'lsin (`grep '^HOST=' backend/.env`; `deploy.sh` yetishmasa qo'shadi va ogohlantiradi), `sudo systemctl restart internet-dokon`.
**Tashqaridan tekshirish** (boshqa kompyuterdan): `curl -m 5 http://<server-IP>:5000/` > ulanib bo'lmasin (timeout/refused).
**Orqaga qaytarish:** kerak emas (faqat tekshiruv).

---

## 10. `.env` fayl ruxsati

**Nima uchun:** `backend/.env` da baza paroli va `JWT_SECRET` bor. Boshqa foydalanuvchilar o'qiy olmasin.

```bash
stat -c '%a %U %n' ~/internet-dokon/backend/.env       # kutilgan: 600 <sizning-user>
chmod 600 ~/internet-dokon/backend/.env                # boshqacha bo'lsa
git -C ~/internet-dokon check-ignore backend/.env      # backend/.env chiqsin (gitga tushmaydi)
ls -ld ~ ~/backups ~/backups/internet-dokon            # backup papkasi drwx------ (700)
```
`deploy.sh` endi `.env` ruxsati 600 emas bo'lsa o'zi tuzatadi. Fayl **mazmunini** hech kimga yubormang va chiqarmang.
**Orqaga qaytarish:** kerak emas.

---

## 11. systemd xizmatini mustahkamlash

**Nima uchun:** backend buzilsa ham, hujumchi tizimning qolgan qismiga (yadro sozlamalari, boshqa foydalanuvchilar fayllari) tegolmasin.

`deploy.sh` yaratadigan unit (`/etc/systemd/system/internet-dokon.service`) hozir: `User=<deploy qilgan foydalanuvchi>`, `WorkingDirectory=<repo>/backend`, `EnvironmentFile=<repo>/backend/.env`, `Restart=on-failure`, `NoNewPrivileges=true`. Boshqa himoya yo'q.

Alohida **drop-in** yozamiz (asosiy fayl `deploy.sh` har safar qayta yozishi mumkin, drop-in esa saqlanadi):
```bash
sudo systemctl show internet-dokon -p User -p ExecStart | head       # User root BO'LMASIN
sudo systemd-analyze security internet-dokon | tail -3               # hozirgi baho (ko'p "UNSAFE")

sudo mkdir -p /etc/systemd/system/internet-dokon.service.d
sudo tee /etc/systemd/system/internet-dokon.service.d/hardening.conf >/dev/null <<'EOF'
[Service]
PrivateTmp=true
PrivateDevices=true
ProtectSystem=full
ProtectHome=read-only
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
RestrictSUIDSGID=true
RestrictRealtime=true
RestrictNamespaces=true
LockPersonality=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
SystemCallArchitectures=native
EOF
sudo systemctl daemon-reload
sudo systemctl restart internet-dokon
```
Nima **ataylab yozilmadi**: `MemoryDenyWriteExecute` (Node.js/V8 buziladi), `ProtectHome=true` (kod uy papkada, o'qish kerak), `ProtectSystem=strict` (yozish yo'llarini aniq sanash kerak), `UMask` (rasm yuklashda nginx fayllarni o'qiy olishi kerak).
Rasm yuklash chiqqanda yuklash papkasiga yozish ruxsati kerak bo'ladi: `ReadWritePaths=<yuklash papkasi>` `[TO'LDIRING: papka yo'li rasm yuklash reliziga qarab]`; usiz yuklash xato beradi. Standart yo'l `/var/lib/dokon/uploads`: drop-in'ga `ReadWritePaths=/var/lib/dokon/uploads` qo'shing, so'ng `sudo systemctl daemon-reload && sudo systemctl restart internet-dokon`.
Eslatma: `ProtectHome=read-only` tufayli backend uy papkasiga yoza olmaydi. Hozirgi backend faqat o'qiydi deb kutiladi (kod, `.env`); xizmat ishga tushmasa `journalctl` da sababni ko'ring va orqaga qaytaring.

**Tekshirish:**
```bash
systemctl is-active internet-dokon                        # active
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/categories    # 200
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/api/categories    # 200
sudo journalctl -u internet-dokon -n 20 --no-pager        # "Permission denied" yoki "Read-only" xatolari bo'lmasin
sudo systemd-analyze security internet-dokon | tail -1    # umumiy baho yaxshilanadi
```
**Orqaga qaytarish:**
```bash
sudo rm /etc/systemd/system/internet-dokon.service.d/hardening.conf
sudo systemctl daemon-reload && sudo systemctl restart internet-dokon
```
Repoda tekshirilgan narsa: yuqoridagi direktivalar `systemd-analyze verify` dan xatosiz o'tdi (systemd 255). Haqiqiy ishga tushirish sinovi serverda.

---

## 12. MySQL mustahkamlash

**Nima uchun:** (1) ilova `root` bilan emas, faqat o'z bazasiga huquqli foydalanuvchi bilan ulansin; (2) baza tashqaridan ochiq bo'lmasin; (3) `root` tashqaridan kira olmasin.

### 12.1. Hozirgi holat
```bash
sudo mysql -e "SELECT user, host, plugin FROM mysql.user ORDER BY user, host;"
sudo mysql -e "SHOW VARIABLES LIKE 'bind_address';"
sudo ss -ltnp | grep -E ':3306\b'
```
Kutilgan: `root` faqat `localhost` (yoki `127.0.0.1`/`::1`) hostida; `bind_address = 127.0.0.1`; `3306` faqat `127.0.0.1` da. `%` hostli foydalanuvchi yoki `0.0.0.0:3306`/`*:3306` bo'lsa, xavf. Serverdagi boshqa ilovalar bazaga tashqaridan ulanadimi `[TO'LDIRING]`: bilmasdan o'zgartirmang.

### 12.2. Alohida ilova foydalanuvchisi
Ilova hozir qaysi foydalanuvchi bilan ulanishi `backend/.env` ichida (`DB_USER`); uni ochib ko'rsatish shart emas, shunchaki `root` EMAS ekanini tekshiring.
```bash
# Parolni o'zingiz o'ylab toping (bo'sh joy, ' " \ # $ belgilari BO'LMASIN, deploy.sh shuni talab qiladi). Uzun tasodifiy: openssl rand -hex 24
sudo mysql <<'EOF'
CREATE USER IF NOT EXISTS 'dokon_app'@'localhost' IDENTIFIED BY 'YANGI_PAROLNI_YOZING';
GRANT ALL PRIVILEGES ON internet_dokon.* TO 'dokon_app'@'localhost';
FLUSH PRIVILEGES;
EOF
```
`ALL PRIVILEGES ON internet_dokon.*` (faqat shu baza, `*.*` emas): `deploy.sh` migratsiyalar uchun jadval yaratish/o'zgartirishni ham shu `.env` foydalanuvchisi bilan qiladi, shuning uchun DDL huquqi kerak. Kelajakda migratsiya va ilovani ikki foydalanuvchiga ajratish mumkin.
Keyin `backend/.env` ichida `DB_USER` va `DB_PASSWORD` ni **qo'lda** yangilang (`nano backend/.env`), so'ng:
```bash
sudo systemctl restart internet-dokon
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/categories      # 200
./scripts/backup-db.sh                                                              # yangi foydalanuvchi bilan backup ishlashi kerak
```
Agar backup `Access denied ... PROCESS privilege ... tablespaces` desa: `scripts/backup-db.sh` dagi `mysqldump` ga `--no-tablespaces` qo'shing (yoki `sudo mysql -e "GRANT PROCESS ON *.* TO 'dokon_app'@'localhost';"`).
Hammasi ishlagach (bir necha kun kuzatib), eski keng huquqli foydalanuvchini o'chirish mumkin: `sudo mysql -e "DROP USER '<eski>'@'localhost';"` `[TO'LDIRING: eski foydalanuvchi nomi]`. Boshqa ilovalar uni ishlatayotgan bo'lsa, tegmang.
**Orqaga qaytarish:** `.env` dagi eski `DB_USER`/`DB_PASSWORD` ni qaytarib, `sudo systemctl restart internet-dokon`.

### 12.3. Tashqaridan yopiq (bind-address)
Agar 12.1 da `0.0.0.0` chiqsa va tashqi ulanish kerak bo'lmasa:
```bash
sudo grep -rn 'bind-address' /etc/mysql/        # qaysi fayl (odatda /etc/mysql/mysql.conf.d/mysqld.cnf)
sudo cp -a /etc/mysql/mysql.conf.d/mysqld.cnf /etc/mysql/mysql.conf.d/mysqld.cnf.bak
sudoedit /etc/mysql/mysql.conf.d/mysqld.cnf     # bind-address = 127.0.0.1
sudo systemctl restart mysql                    # MariaDB bo'lsa: mariadb
```
(Fayl yo'li MySQL/MariaDB va versiyaga qarab farq qiladi: `[TO'LDIRING: grep natijasi]`.)
**Tekshirish:** `sudo ss -ltnp | grep 3306` > `127.0.0.1:3306`; sayt ishlaydi.
**Orqaga qaytarish:** `.bak` ni joyiga qaytarib, `sudo systemctl restart mysql`.

### 12.4. root tashqaridan
`sudo mysql -e "SELECT user,host FROM mysql.user WHERE user='root';"`: faqat `localhost` bo'lishi kerak. `root@%` bo'lsa: `sudo mysql -e "DROP USER 'root'@'%';"` (avval boshqa ilova uni ishlatmasligini tekshiring `[TO'LDIRING]`).

---

## 13. Off-server backup (boshqa joyga shifrlangan nusxa)

**Nima uchun:** backup serverning o'zida bo'lsa, server o'chib ketsa (yoki buzilsa) u ham yo'qoladi. Boshqa joyda (boshqa server/uy kompyuteri) nusxa kerak. Backup ichida foydalanuvchilar ma'lumotlari bor, shuning uchun **shifrlangan** bo'lsin.

Dizayn: `scripts/backup-offsite.sh` eng so'nggi backup'ni `age` bilan **ochiq kalit** orqali shifrlaydi va `rsync` (ssh orqali) bilan yuboradi. Maxfiy kalit faqat sizning kompyuteringizda: server buzilsa ham, nusxalarni o'qib bo'lmaydi. (Yuborish serverdan boshlanadi; server buzilsa hujumchi ssh-kalit bilan nusxalarni o'chirishi mumkin. Eng xavfsizi teskarisi: uy kompyuteringiz `rsync` bilan serverdan **tortib oladi**. Qaysi biri qulay `[TO'LDIRING]`.)

**Tayyorgarlik (sizning kompyuteringizda):**
```bash
sudo apt install -y age            # yoki: brew install age
age-keygen -o ~/age-kalit.txt      # "Public key: age1..." chiqadi: shu OCHIQ kalitni nusxalang
# ~/age-kalit.txt MAXFIY kalit: parol menejeri/flesh-xotiraga zaxiralang. Yo'qolsa, backup'larni hech kim ocha olmaydi!
```
Manzil tomoni: backup qabul qiladigan joyda alohida foydalanuvchi va papka `[TO'LDIRING: qabul qiluvchi server/kompyuter, foydalanuvchi, papka]`.

**Serverda:**
```bash
sudo apt install -y age rsync
# Faqat shu vazifa uchun alohida SSH kalit (parolsiz); ochiq qismini qabul qiluvchi tomonga authorized_keys ga qo'shing
ssh-keygen -t ed25519 -f ~/.ssh/offsite_backup -N '' -C 'sakuramori-backup'
ssh-copy-id -i ~/.ssh/offsite_backup.pub <qabul-user>@<qabul-host>
ssh -i ~/.ssh/offsite_backup <qabul-user>@<qabul-host> true      # parolsiz kirsin (host kaliti birinchi marta so'raladi: yes)

# Qo'lda sinov:
cd ~/internet-dokon
OFFSITE_DEST='<qabul-user>@<qabul-host>:<papka>/' AGE_RECIPIENT='age1...' SSH_KEY=~/.ssh/offsite_backup ./scripts/backup-offsite.sh

# Cron (backup 03:30 da tugaydi, 04:00 da yuboramiz). crontab -e ga qo'shing:
# 0 4 * * * umask 077; OFFSITE_DEST='<qabul-user>@<qabul-host>:<papka>/' AGE_RECIPIENT='age1...' SSH_KEY="$HOME/.ssh/offsite_backup" "$HOME/internet-dokon/scripts/backup-offsite.sh" >> "$HOME/backups/internet-dokon/offsite.log" 2>&1
```
**Tekshirish (sizning kompyuteringizda):**
```bash
ls -l <papka>/                                   # *.sql.gz.age fayli bor
age -d -i ~/age-kalit.txt <fayl>.sql.gz.age | gunzip | head -5      # "-- MySQL dump" kabi matn chiqsa, shifr yechiladi
```
Skript lokal papkada (`OFFSITE_DEST=/tmp/dest/`) va MariaDB bilan sinalgan: shifrlash, yuborish va yechish ishladi. Haqiqiy ssh-manzilga yuborish serverda tekshiriladi.
Qabul qiluvchi tomonda eski nusxalarni tozalash: masalan 60 kundan eskilarini `find <papka> -name '*.age' -mtime +60 -delete` (cron, qabul qiluvchi mashinada).
**Orqaga qaytarish:** cron qatorini o'chirish; `~/.ssh/offsite_backup` ni va qabul tomondagi `authorized_keys` qatorini o'chirish.

---

## 14. TIKLASH MASHQI (restore drill): backup haqiqatan ishlashini isbotlash

**Nima uchun:** sinalmagan backup, backup emas. Mashqni bir marta qilib, qancha vaqt ketishini va backup yaroqliligini bilib oling. Tiklash **alohida vaqtinchalik bazaga** qilinadi: ishlayotgan `internet_dokon` ga TEGILMAYDI.

```bash
# 1. Eng so'nggi backup
F=$(ls -t ~/backups/internet-dokon/internet_dokon-*.sql.gz | head -1); echo "$F"; ls -l "$F"
gzip -t "$F" && echo "gzip butun"

# 2. Vaqtinchalik baza (nomida "restore_test" bor, asosiy bazadan farq qiladi)
sudo mysql -e "CREATE DATABASE internet_dokon_restore_test CHARACTER SET utf8mb4;"

# 3. Tiklash (dump ichida CREATE DATABASE/USE yo'q, shuning uchun aynan shu bazaga tushadi)
gunzip -c "$F" | sudo mysql internet_dokon_restore_test && echo "tiklandi"

# 4. Tekshiruv: jadvallar soni va qatorlar (ikkala bazada solishtiring)
cat > /tmp/restore-verify.sql <<'SQL'
SELECT 'jadvallar' AS tekshiruv, COUNT(*) AS soni FROM information_schema.tables WHERE table_schema = DATABASE();
SELECT 'users' AS jadval, COUNT(*) AS soni FROM users
UNION ALL SELECT 'products', COUNT(*) FROM products
UNION ALL SELECT 'categories', COUNT(*) FROM categories
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'order_items', COUNT(*) FROM order_items;
SELECT MAX(created_at) AS oxirgi_buyurtma FROM orders;
SELECT MAX(created_at) AS oxirgi_foydalanuvchi FROM users;
SELECT COUNT(*) AS yetim_order_items FROM order_items oi LEFT JOIN orders o ON o.id = oi.order_id WHERE o.id IS NULL;
SQL
echo "=== TIKLANGAN ==="; sudo mysql internet_dokon_restore_test < /tmp/restore-verify.sql
echo "=== ASOSIY (solishtirish) ==="; sudo mysql internet_dokon < /tmp/restore-verify.sql

# 5. Tozalash (vaqtinchalik bazani o'chirish)
sudo mysql -e "DROP DATABASE internet_dokon_restore_test;"
rm -f /tmp/restore-verify.sql
```
**Muvaffaqiyat mezoni:** 3-qadam xatosiz; jadvallar soni teng (hozirgi sxemada 6 ta + `deploy_migrations`, jami 7 bo'lishi mumkin: `[TO'LDIRING: sizda necha]`); `users/products/orders` sonlari backup olingandan beri o'zgarishlar hisobiga yaqin (tiklangani biroz kam bo'lishi normal); `oxirgi_buyurtma` kecha-bugungi sana; `yetim_order_items` = 0.
Mashq vaqti: `[TO'LDIRING: necha soniya/daqiqa ketdi]`. Sinov (MariaDB 10.11, haqiqiy sxema bilan) shu tartibda xatosiz o'tgan.
**Haqiqiy falokatda** (asosiy bazani tiklash): avval hozirgi holatning nusxasini oling (`./scripts/backup-db.sh`), xizmatni to'xtating (`sudo systemctl stop internet-dokon`), so'ng `gunzip -c <fayl> | sudo mysql internet_dokon` (bo'sh bazaga; to'la bazaga tiklasangiz jadvallar `DROP TABLE IF EXISTS` bilan qayta yaratiladi), keyin `sudo systemctl start internet-dokon`.
**Orqaga qaytarish (mashq uchun):** vaqtinchalik bazani `DROP DATABASE` qilish (5-qadam). Asosiy baza o'zgarmaydi.

---

## 15. Uptime monitoring (sayt o'chsa xabar kelsin)

**Nima uchun:** sayt tunda o'chib qolsa, buni foydalanuvchilardan oldin o'zingiz bilishingiz kerak. Tashqi xizmat serverdan **tashqarida** turadi, shuning uchun server butunlay o'chsa ham xabar beradi.

1. Bepul tashqi xizmat tanlang (masalan UptimeRobot, Better Stack, cron-job.org). Tarif va chegaralarini o'zingiz tekshiring `[TO'LDIRING: tanlangan xizmat]`.
2. HTTP(s) monitor yarating: URL `https://sakuramori.uz/api/health` (bu yo'lni parallel branch qo'shyapti). U `main` ga kirguncha: `https://sakuramori.uz/api/categories` (200 qaytaradi va bazani ham tekshiradi).
3. Interval: 5 daqiqa (bepul rejada odatda shunday). Xabar: email, imkon bo'lsa Telegram.
4. Ikkinchi monitor: `https://sakuramori.uz/` (nginx va statik fayllar ishlayaptimi).

**Tekshirish:** monitorni yaratgach "Up" holatini ko'ring. Sinov: `sudo systemctl stop internet-dokon`, 5-10 daqiqada xabar kelishi kerak, so'ng `sudo systemctl start internet-dokon`.
**Orqaga qaytarish:** monitorni to'xtatish/o'chirish.
Qo'shimcha: sertifikat tugash muddatini ham kuzating (ko'p xizmatlar buni beradi).

---

## 16. Yakuniy tekshiruv ro'yxati

```bash
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication'     # no / no
sudo ufw status | head -12                                          # faqat SSH + Nginx Full
sudo fail2ban-client status sshd | head -5
systemctl is-active unattended-upgrades nginx internet-dokon
sudo certbot renew --dry-run 2>&1 | tail -2
sudo ss -ltnp | grep -E ':5000\b|:3306\b'                           # ikkalasi 127.0.0.1
stat -c '%a' ~/internet-dokon/backend/.env                          # 600
ls -l ~/backups/internet-dokon | head -5                            # -rw------- fayllar
curl -sI https://sakuramori.uz | grep -i -E '^(HTTP|server|x-frame|strict)'
```
Release (yangilash) buyrug'i: `DEPLOY.md` dagi "Keyingi deploylar" bo'limi.
