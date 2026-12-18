# OPS.md: server xavfsizligi va ishonchliligi (qadamma-qadam)

Bu qo'llanma VPS (Interserver) uchun. Har bir bo'lim: **Nima uchun**, **Buyruqlar**, **Tekshirish**, **Orqaga qaytarish**.
Buyruqlarni serverda siz o'zingiz bajarasiz. Hech narsani ko'r-ko'rona nusxalamang: avval "Nima uchun" ni o'qing.

Belgilar:
- `[TO'LDIRING: ...]` degani: bu ma'lumot repoda yo'q, serverda o'zingiz tekshirib, o'rniga yozasiz.
- Repoda tasdiqlangan: domen `sakuramori.uz`, backend `127.0.0.1:5000`, xizmat nomi `internet-dokon`, backup `~/backups/internet-dokon` (cron 03:30, 14 kun), nginx fayli odatda `/etc/nginx/sites-available/sakuramori.uz`.
- Serverda boshqa ilovalar ham bor (docs/TASKS.md: nginx 80/443, portlar 3000, 8000, 8790, 8888). Ularga zarar bermang: ufw va nginx global o'zgarishlarini ehtiyotkorlik bilan qiling.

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
10. systemd sandbox, 11-bo'lim (faqat 18.2 `dokon` foydalanuvchisi va `/opt` dan keyin)
11. MySQL alohida foydalanuvchi, 12-bo'lim
12. Monitoring, 15-bo'lim
13. Keyinroq: CSP, HSTS, uzoq kesh, www yo'naltirish, limit_req (7-bo'limning oxiri)
14. Yetim rasmlarni tozalash, 17-bo'lim
15. Xavfsizlik: keyingi qadamlar (`dokon` foydalanuvchisi, `/opt`, sandbox, GitHub), 18-bo'lim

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

- `disable_symlinks on from=$document_root`: frontend papkasidagi symlink orqali tashqi faylni (masalan `.env`) berib yubormaslik.
- Yashirin (`/.git`, `/.env`) va ichki fayllar (`.md .sql .sh .env .bak .log .conf .yml .lock`): 404. `/.well-known/` (certbot) ochiq qoladi.

Repoda (sinalgan: nginx 1.24 da vaqtinchalik papkada `nginx -t` va curl bilan):
- `deploy/nginx/headers.conf.snippet` -> `/etc/nginx/snippets/sakuramori-headers.conf`: barcha xavfsizlik sarlavhalari bitta joyda (HSTS ham, 7.5).
- `deploy/nginx/proxy.conf.snippet` -> `/etc/nginx/snippets/sakuramori-proxy.conf`: `/api` uchun proxy sarlavhalari va vaqt chegaralari (7.7).
- `deploy/nginx/hardening.conf.snippet` -> `/etc/nginx/snippets/sakuramori-hardening.conf`: server darajasidagi qism (headers'ni o'zi include qiladi).

```bash
cd ~/internet-dokon
sudo install -m 644 deploy/nginx/headers.conf.snippet   /etc/nginx/snippets/sakuramori-headers.conf
sudo install -m 644 deploy/nginx/proxy.conf.snippet     /etc/nginx/snippets/sakuramori-proxy.conf
sudo install -m 644 deploy/nginx/hardening.conf.snippet /etc/nginx/snippets/sakuramori-hardening.conf
sudoedit "$SITE"
#   HTTPS server { } blokining ichiga, `root`/`index` qatorlaridan keyin, location'lardan oldin QO'SHING:
#       include snippets/sakuramori-hardening.conf;
#   Blokdagi ESKI qatorlarni o'chiring (takrorlansa sarlavha ikki marta chiqadi yoki nginx -t xato beradi):
#   add_header X-Content-Type-Options/Referrer-Policy/X-Frame-Options/Permissions-Policy/Strict-Transport-Security,
#   server_tokens, gzip*, `location ~* \.html$`.
sudo nginx -t && sudo systemctl reload nginx
```

**Muhim (add_header merosi):** nginx'da `location` ichida bitta `add_header` yozilsa, server darajasidagi BARCHA `add_header`'lar o'sha location'da jimgina yo'qoladi. Shuning uchun: o'z `add_header`'i bor har location ichida `include snippets/sakuramori-headers.conf;` ham yozilgan (masalan `/uploads/`). Yangi location qo'shsangiz va unga `add_header` yozsangiz, shu include'ni unutmang. `expires` add_header emas, u merosni buzmaydi.

**Tekshirish:**
```bash
curl -sI https://sakuramori.uz/ | grep -i -E '^(server|x-frame|x-content|referrer|permissions|cache-control|strict)'
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/.git/config      # 404
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/README.md        # 404
curl -sI -H 'Accept-Encoding: gzip' https://sakuramori.uz/js/api.js | grep -i content-encoding     # gzip
```
Kutilgan: `Server: nginx` (versiyasiz), sarlavhalar bor, `Content-Encoding: gzip`. Brauzerda saytni ochib, sahifalar va login ishlashini ko'ring.

**Orqaga qaytarish:** umumiy (yuqorida) yoki `include` qatorini o'chirib, `nginx -t && reload`.

### 7.2. Content-Security-Policy: avval FAQAT Report-Only

**Nima uchun:** CSP brauzerga "faqat shu manbalardan kod/rasm yuklan" deydi; XSS zararini kamaytiradi. Noto'g'ri yozilsa sayt buziladi, shuning uchun avval **Report-Only**: hech narsani to'smaydi, faqat brauzer konsolida "bunday bo'lardi" deb ko'rsatadi.

Frontend inline `<script>`, `onclick=`, `style=` va Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) ishlatadi, shuning uchun `'unsafe-inline'` kerak. Mahsulot rasmlari tashqi `https:` URL bo'lishi mumkin (`http://` manzilni backend qabul qilmaydi).

HTTPS blokka qo'shing (bitta uzun qator):
```nginx
add_header Content-Security-Policy-Report-Only "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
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

Shart: HTTPS to'liq ishlaydi, sertifikat yangilanishi (6-bo'lim) tekshirilgan. HSTS endi `snippets/sakuramori-headers.conf` ichida, `max-age=300` bilan (7.1 da o'rnatilgan bo'lsa, allaqachon yoqilgan; HTTP javobida brauzerlar uni e'tiborsiz qoldiradi). Server blokiga alohida `add_header Strict-Transport-Security` yozmang (ikki marta chiqadi).
Bir necha kun muammosiz ishlasa, `/etc/nginx/snippets/sakuramori-headers.conf` dagi qiymatni bosqichma-bosqich oshiring (repodagi `deploy/nginx/headers.conf.snippet` ni ham shunga moslang): `max-age=86400` (1 kun), keyin `2592000` (30 kun), yakunda `31536000`. Har bosqichdan keyin `sudo nginx -t && sudo systemctl reload nginx`. `includeSubDomains` va `preload` ni **qo'shmang** (boshqa subdomenlar HTTPS'siz bo'lishi mumkin: `[TO'LDIRING]`).
**Tekshirish:** `curl -sI https://sakuramori.uz | grep -i strict`.
**Orqaga qaytarish:** snippet'dagi qatorni o'chirish (yoki `max-age=0`: brauzerlar eslab qolganini unutadi); brauzer eslab qolgan muddat tugaguncha kutiladi (shuning uchun qisqa muddatdan boshlaymiz).

### 7.6. client_max_body_size

Shablonda `client_max_body_size 200k;` bor, backend JSON limiti ham 100kb. Bu oddiy JSON so'rovlar uchun yetarli va katta so'rov bilan serverni to'ldirishni to'xtatadi. Rasm yuklash uchun faqat `location = /api/uploads` da `4m` (butun saytga emas): 7.7-bo'lim. Lokal sinov: 300 KB tana `/api/products` ga `413`, `/api/uploads` ga o'tadi; 5 MB `/api/uploads` ga `413`.
Tekshirish: `sudo nginx -T | grep client_max_body_size`.

### 7.7. `/uploads/` (rasm yuklash)

Rasm yuklash `main` da bor. Repodagi `deploy/nginx/uploads-location.conf.snippet` (yangi shablon `sakuramori.uz.conf` ham xuddi shunday) quyidagilarni beradi:
- `location ^~ /uploads/`: faqat `^/uploads/[0-9a-f]{32}\.(jpg|png|webp)$` shaklidagi nomlar (boshqasi 404), faqat 3 MIME turi (`default_type application/octet-stream`), `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-site`, `expires 30d`. `^~` tufayli hech qaysi regex location (masalan kesh regexlari, 7.4) bu qoidalarni chetlab o'tolmaydi.
- `location = /api/uploads`: tana 4 MB gacha, `limit_req` + `limit_conn 5`.
- `location ^~ /api/auth/` (7.9) va `location ^~ /api/`: `limit_req 20r/s burst 40`, `limit_conn 20`, javob `429`.
- Proxy sozlamalari `snippets/sakuramori-proxy.conf` da: `Connection ""`, `proxy_connect_timeout 5s`, `proxy_read_timeout 30s`, `X-Forwarded-For $remote_addr` (nega: snippet izohida; qisqasi, nginx yagona proksi va `TRUST_PROXY=1`, soxta XFF backend'ga umuman o'tmaydi).

**Zonalar qayerga:** `limit_req_zone`, `limit_conn_zone` va `map` faqat `http { }` darajasida bo'lishi mumkin. `sites-enabled/` dagi fayl `nginx.conf` ning `http { }` ichiga ulanadi, shuning uchun ularni **sayt faylining eng tepasiga, `server {` dan oldin (tashqarida)** yozing. Aniq qatorlar snippet tepasidagi izohda. Eski `/etc/nginx/conf.d/sakuramori-limit.conf` bo'lsa, o'chiring (bir xil zona nomi ikki marta = `nginx -t` xatosi).

```bash
cd ~/internet-dokon
sudo cp -a "$SITE" "$SITE.bak-$(date +%Y%m%d)"
sudo install -m 644 deploy/nginx/headers.conf.snippet /etc/nginx/snippets/sakuramori-headers.conf
sudo install -m 644 deploy/nginx/proxy.conf.snippet   /etc/nginx/snippets/sakuramori-proxy.conf
sudoedit "$SITE"
#   1) faylning eng tepasiga (server { dan oldin): snippet izohidagi limit_req_zone / limit_conn_zone / map qatorlari
#   2) HTTPS server { } ichida eski location /api/, /api/auth/, = /api/uploads, /uploads/ bloklarini snippet'dagilar bilan ALMASHTIRING
sudo nginx -t && sudo systemctl reload nginx
```
**Tekshirish:**
```bash
curl -sI https://sakuramori.uz/uploads/<mavjud-rasm>.png | grep -i -E 'content-type|content-security|cross-origin|nosniff'
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/uploads/boshqa-nom.png     # 404
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/api/categories            # 200
```
**Orqaga qaytarish:** `sudo cp -a "$SITE.bak-<sana>" "$SITE" && sudo nginx -t && sudo systemctl reload nginx`.
Eslatma: `publish-frontend.sh` nishon papkadagi `/uploads/` ni `--delete` dan himoya qiladi.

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

Endi bu shablon va `uploads-location.conf.snippet` ning bir qismi (`location ^~ /api/auth/`, 7.7 dagi tartib bilan qo'shiladi). Zona `sakuramori_auth` 20r/m, `burst=10`, javob 429. (20, 10 emas: mobil operatorlarning CGNAT'i tufayli yuzlab abonent bitta tashqi IP bilan chiqadi; 10r/m halol foydalanuvchilarni ham to'sib qo'yishi mumkin edi.)
**Muhim:** zona kaliti `map` orqali tanlanadi: faqat `POST /api/auth/login|register|forgot-request` va `PUT /api/auth/password` hisoblanadi (katta-kichik harfga befarq, `~*`: Express `/api/auth/LOGIN` ni ham login deb taniydi, shuning uchun `LOGIN` yozib limitni chetlab o'tib bo'lmaydi). `/api/auth/me` (har sahifada chaqiriladi) va admin qidiruvi (`/api/auth/users?q=`, har tugma bosilganda) qattiq limitga tushmaydi, aks holda oddiy foydalanish 429 bilan buzilardi. Ular baribir umumiy `sakuramori_api` (20r/s) bilan cheklangan.
**Tekshirish:** `for i in $(seq 1 14); do curl -s -o /dev/null -w "%{http_code} " -XPOST https://sakuramori.uz/api/auth/login; done` > 11-so'rovdan keyin `429` (lokal sinovda shunday bo'ldi). `/api/auth/me` ni 25 marta so'rasangiz `429` chiqmasligi kerak. Diqqat: login sinovi sizni ham bir daqiqaga bloklaydi.
**Orqaga qaytarish:** `location ^~ /api/auth/` blokini olib tashlash (so'rovlar `location ^~ /api/` ga tushadi).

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

## 11. systemd xizmatini mustahkamlash (sandbox drop-in)

**Nima uchun:** backend buzilsa ham (masalan kutubxonadagi teshik orqali), hujumchi tizimning qolgan qismiga (boshqa fayllar, yadro sozlamalari, tashqi tarmoq) tegolmasin.

`deploy.sh` yaratadigan unit (`/etc/systemd/system/internet-dokon.service`) hozir: `User=<deploy qilgan foydalanuvchi>`, `WorkingDirectory=<repo>/backend`, `EnvironmentFile=<repo>/backend/.env`, `Restart=on-failure`, `NoNewPrivileges=true`. Boshqa himoya yo'q. Himoya alohida **drop-in** faylda turadi (asosiy faylni `deploy.sh` qayta yozishi mumkin, drop-in saqlanadi).

**Yangi drop-in: `deploy/systemd/10-sandbox.conf`** (repoda shablon, hech qayerga avtomatik o'rnatilmaydi). U eski tavsiyani (`hardening.conf`, `ProtectHome=read-only`, `ProtectSystem=full`) **almashtiradi**. Nega:
- Eski variantda xizmat sizning (login qiladigan, `sudo` huquqli) foydalanuvchingiz nomidan ishlardi va butun uy papkangizni (SSH kalitlari, zaxiralar, boshqa loyihalar) **o'qiy olardi**. `read-only` faqat yozishni to'sardi.
- Yangisi: alohida huquqsiz `dokon` foydalanuvchisi; `ProtectHome=true` (uy papkalar umuman ko'rinmaydi); `ProtectSystem=strict` (butun tizim faqat o'qish, yozish faqat `/var/lib/dokon/uploads`); `InaccessiblePaths` (boshqa saytlar `/var/www`, sertifikat kalitlari `/etc/letsencrypt`, `/var/backups`, `/srv`, `/mnt`, `/media`, `/root` umuman ko'rinmaydi); `ProtectProc=invisible` + `ProcSubset=pid` (`/proc` da boshqa jarayonlar va tizim sozlamalari ko'rinmaydi); `RemoveIPC=true`; `IPAddressDeny=any` + faqat localhost (buzilgan backend tashqariga ma'lumot chiqara olmaydi yoki boshqa serverlarga hujum qila olmaydi); `SocketBindDeny=any` + `SocketBindAllow=tcp:5000` (faqat o'z portini ocha oladi; `.env` dagi `PORT` bilan bir xil bo'lishi SHART); syscall filtri; xotira/jarayon chegaralari (`MemoryMax=512M`, `TasksMax=100`); `UMask=0027`; `StartLimit` (cheksiz qayta ishga tushish halqasi yo'q).
- `MemoryDenyWriteExecute` ataylab yo'q: Node.js (V8 JIT) usiz ishlamaydi.

**Shart (shusiz o'rnatmang, xizmat ishga tushmaydi):** `dokon` foydalanuvchisi yaratilgan, kod `/opt/internet-dokon` da (guruh `dokon`, setgid, 18.2), `.env` egasi deploy foydalanuvchisi, `600` (`dokon` EMAS: systemd uni root sifatida o'qiydi, 18.2), rasmlar papkasi `dokon:www-data 2750` (DEPLOY.md, setgid usuli), node uy papkasidan tashqarida (`/usr/bin/node`; nvm bilan o'rnatilgan bo'lsa ko'rinmaydi). Tartib: 18-bo'lim "Xavfsizlik: keyingi qadamlar". O'rnatish, tekshirish va orqaga qaytarish buyruqlari faylning tepasidagi izohda; qisqasi:
```bash
sudo systemd-analyze security internet-dokon | tail -1               # oldingi baho (yozib qo'ying)
sudo rm -f /etc/systemd/system/internet-dokon.service.d/hardening.conf   # eski drop-in bo'lsa (ikkalasi birga turmasin)
sudo install -d -m 755 /etc/systemd/system/internet-dokon.service.d
sudo install -m 644 /opt/internet-dokon/deploy/systemd/10-sandbox.conf /etc/systemd/system/internet-dokon.service.d/10-sandbox.conf
sudo systemd-analyze verify /etc/systemd/system/internet-dokon.service
sudo systemctl daemon-reload && sudo systemctl restart internet-dokon
```
**Tekshirish:**
```bash
systemctl is-active internet-dokon                                       # active
systemctl show internet-dokon -p User -p WorkingDirectory                # User=dokon, /opt/internet-dokon/backend
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/categories    # 200
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/api/categories    # 200
sudo journalctl -u internet-dokon -n 30 --no-pager        # "Permission denied", "Read-only file system", SIGSYS bo'lmasin
sudo systemd-analyze security internet-dokon | tail -1    # baho sezilarli pasayishi kerak (repoda offline sinovda 1.3 "OK")
```
Va sotuvchi sifatida bitta rasm yuklab, u saytda ochilishini tekshiring (yozish ruxsati va `UMask` ishlayotganini tasdiqlaydi).
**Orqaga qaytarish:**
```bash
sudo rm /etc/systemd/system/internet-dokon.service.d/10-sandbox.conf
sudo systemctl daemon-reload && sudo systemctl restart internet-dokon
```
Repoda tekshirilgan narsa: drop-in `systemd-analyze verify` dan xatosiz o'tdi (yangi kalitlar ham tanildi) va `systemd-analyze security --offline` bahosi 1.1 (systemd 255). Haqiqiy ishga tushirish sinovi serverda (dokon foydalanuvchisi bilan). Ishga tushmasa, jurnalga qarab avval `ProcSubset=pid`, keyin `InaccessiblePaths` qatorini vaqtincha olib tashlab sinang (eng ko'p ehtimolli sabablar).

#### Lokal portlarni cheklash (ixtiyoriy, faqat hujjat: HOZIR QO'LLAMANG)
`IPAddressAllow=127.0.0.0/8 ::1` faqat **manzilni** cheklaydi: buzilgan backend shu serverdagi boshqa lokal xizmatlarga (3000, 8000, 8790, 8888 portlaridagi ilovalar, MySQL'ning boshqa bazalari va h.k.) ulana oladi. `SocketBindAllow` faqat port **ochishni** cheklaydi, ulanishni emas. systemd'da chiquvchi ulanishni port bo'yicha cheklaydigan oddiy kalit yo'q, shuning uchun buni nftables qiladi: `dokon` foydalanuvchisi faqat MySQL portiga (3306) yangi TCP ulanish ocha olsin. Backend'ning o'z porti (5000) ga nginx'dan keladigan ulanishlar bunga tegmaydi (ular "yangi chiquvchi" emas).
```
# /etc/nftables.d/dokon-egress.nft (namuna). Faqat 18.2 dagi `dokon` foydalanuvchisi bor bo'lsa ishlaydi.
table inet dokon_egress {
    chain output {
        type filter hook output priority filter; policy accept;
        # dokon nomidan yangi TCP ulanish: faqat 3306 (MySQL). Qolgani darhol rad (tcp reset).
        meta skuid "dokon" meta l4proto tcp tcp dport != 3306 ct state new reject with tcp reset
    }
}
```
Qo'llashdan oldin: (1) MySQL unix soket orqali emas, TCP (`DB_HOST=127.0.0.1`/`localhost`) bilan ulanishini va portini tekshiring; (2) ufw ham nftables ustida ishlaydi, alohida jadval unga tegmaydi, lekin avval `sudo nft list ruleset` ni saqlab qo'ying; (3) sinov: `sudo nft -c -f <fayl>` (faqat sintaksis), so'ng `sudo nft -f <fayl>`, sayt va `/api/categories` ishlashini tekshiring; (4) doimiy qilish: `/etc/nftables.conf` ga `include` qatori va `systemctl enable nftables`. Orqaga qaytarish: `sudo nft delete table inet dokon_egress`.
Diqqat: `deploy.sh` hozircha unit'ga `User=$(id -un)` va repo yo'llarini yozadi; drop-in ularni `dokon` va `/opt` ga almashtiradi. `deploy.sh` ni `dokon`/`/opt` ga moslash keyingi bosqich (18-bo'lim).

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

### 12.2. Foydalanuvchilarni ajratish: ilova (`dokon_app`) va migratsiya/backup
Ilova hozir qaysi foydalanuvchi bilan ulanishi `backend/.env` ichida (`DB_USER`); uni ochib ko'rsatish shart emas, shunchaki `root` EMAS ekanini tekshiring.

**Maqsad:** ikki xil foydalanuvchi.
- `dokon_app`: faqat ilova uchun, **faqat `SELECT, INSERT, UPDATE, DELETE`**. Backend buzilsa (masalan SQL injection), hujumchi jadvallarni o'chira (`DROP`), o'zgartira (`ALTER`) yoki boshqa bazalarga tega olmaydi.
- Migratsiya va backup uchun alohida foydalanuvchi (masalan `dokon_admin`): `ALL PRIVILEGES ON internet_dokon.*` (faqat shu baza, `*.*` emas). `deploy.sh` migratsiyalarni (`CREATE TABLE`, `ALTER TABLE`, `deploy_migrations` jadvali, rollback'dagi `ALTER`) va `backup-db.sh` dump'ni shu huquq bilan qiladi.

```bash
# Parollarni o'zingiz yarating (bo'sh joy, ' " \ # $ belgilari BO'LMASIN, deploy.sh shuni talab qiladi): openssl rand -hex 24
# Parolni buyruq tarixiga tushirmaslik uchun sudo mysql ichida interaktiv yozing.
sudo mysql
```
```sql
-- Ilova foydalanuvchisi: faqat ma'lumot o'qish/yozish
CREATE USER 'dokon_app'@'localhost' IDENTIFIED BY '[PAROL]';
GRANT SELECT, INSERT, UPDATE, DELETE ON internet_dokon.* TO 'dokon_app'@'localhost';
-- Migratsiya va backup foydalanuvchisi (faqat shu baza)
CREATE USER 'dokon_admin'@'localhost' IDENTIFIED BY '[BOSHQA_PAROL]';
GRANT ALL PRIVILEGES ON internet_dokon.* TO 'dokon_admin'@'localhost';
SHOW GRANTS FOR 'dokon_app'@'localhost';
```
Agar backup `Access denied ... PROCESS privilege ... tablespaces` desa: `scripts/backup-db.sh` dagi `mysqldump` ga `--no-tablespaces` qo'shing (yoki `GRANT PROCESS ON *.* TO 'dokon_admin'@'localhost';`).

> **OGOHLANTIRISH: `.env` dagi `DB_USER` ni hozir `dokon_app` ga o'zgartirmang** (`backend/.env.example` ham shuning uchun hozirgi ishlaydigan nomni, `DB_USER=internet_dokon`, ko'rsatadi). `deploy.sh` (migratsiyalar, `--rollback`) va `scripts/backup-db.sh` (dump, cron) **xuddi shu** `backend/.env` dagi `DB_USER`/`DB_PASSWORD` bilan ulanadi. `dokon_app` da DDL huquqi yo'q: keyingi deployda migratsiya `CREATE command denied` / `ALTER command denied` bilan to'xtaydi (zaxira olingan bo'ladi, lekin deploy chala qoladi).
> **Keyingi bosqich (kod hali moslanmagan):** `deploy.sh` va `backup-db.sh` ga migratsiya/backup uchun alohida ulanish ma'lumotlarini (masalan root'ga tegishli 600 ruxsatli alohida fayl, `DB_ADMIN_USER`/`DB_ADMIN_PASSWORD`) o'qishni o'rgatish kerak. Shundan keyingina `.env` da `DB_USER=dokon_app` bo'ladi. Ungacha `.env` dagi foydalanuvchi `dokon_admin` (yoki hozirgi, faqat `internet_dokon.*` ga huquqli foydalanuvchi) bo'lib turadi.

**Oraliq variant (kod o'zgarishisiz, ixtiyoriy, serverda sinab ko'ring):** `.env` da `dokon_admin` qoladi (deploy.sh va backup uchun), backend esa systemd orqali `dokon_app` ni oladi. systemd keyingi `EnvironmentFile` dagi qiymatni ustun qo'yadi, `dotenv` esa mavjud muhit o'zgaruvchilarini bosib yozmaydi.
```bash
sudo install -d -m 700 /etc/internet-dokon
sudo install -m 600 /dev/null /etc/internet-dokon/db-app.env
sudoedit /etc/internet-dokon/db-app.env          # ikki qator: DB_USER=dokon_app  va  DB_PASSWORD=[PAROL]
sudo install -d -m 755 /etc/systemd/system/internet-dokon.service.d
printf '[Service]\nEnvironmentFile=/etc/internet-dokon/db-app.env\n' | sudo tee /etc/systemd/system/internet-dokon.service.d/20-db-app.conf
sudo systemctl daemon-reload && sudo systemctl restart internet-dokon
```
(Nomi `20-`: `10-sandbox.conf` dan KEYIN o'qilishi kerak, chunki u `EnvironmentFile=` ro'yxatini tozalaydi.)
**Tekshirish:**
```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/categories      # 200
sudo mysql -e "SELECT user, host FROM information_schema.processlist WHERE db='internet_dokon';"   # dokon_app ulanishlari ko'rinsin
./scripts/backup-db.sh                                                              # backup .env dagi dokon_admin bilan ishlaydi
```
Saytda ro'yxatdan o'tish, buyurtma berish va (sotuvchi bilan) mahsulot qo'shishni sinang.
Hammasi ishlagach (bir necha kun kuzatib), eski keng huquqli foydalanuvchini o'chirish mumkin: `sudo mysql -e "DROP USER '<eski>'@'localhost';"` `[TO'LDIRING: eski foydalanuvchi nomi]`. Boshqa ilovalar uni ishlatayotgan bo'lsa, tegmang.
**Orqaga qaytarish:** `sudo rm /etc/systemd/system/internet-dokon.service.d/20-db-app.conf && sudo systemctl daemon-reload && sudo systemctl restart internet-dokon` (backend yana `.env` dagi foydalanuvchi bilan ishlaydi).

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

**Kalitni cheklash (muhim):** serverdagi parolsiz kalit server buzilsa hujumchi qo'liga tushadi. Shuning uchun `ssh-copy-id` ISHLATMANG: u kalitga qabul qiluvchi tomonda to'liq shell beradi (hujumchi u yerdagi barcha nusxalarni o'chirishi yoki boshqa narsa qilishi mumkin). Uchta xavfsizroq usul (biri yetarli):
1. **Eng xavfsizi, pull usuli (TAVSIYA, birinchi tanlov):** qabul qiluvchi mashina (uy kompyuteringiz) cron bilan serverdan `rsync` orqali *o'zi tortib oladi*. Server qabul tomonga umuman kira olmaydi. Server tomonda o'sha kalit `authorized_keys` da `restrict,from="<uy-IP>",command="rrsync -ro ~/backups/internet-dokon"` bilan cheklanadi (faqat o'qish). Bu holda `backup-offsite.sh` kerak emas, shifrlash `backup-db.sh` da (DEPLOY.md "Backup shifrlash").
2. **Push, faqat bitta papkaga yozish (rrsync):** qabul tomonda `authorized_keys` ga kalitni qo'lda, cheklov bilan yozing (pastda). `rrsync` (rsync paketida: `/usr/bin/rrsync` yoki `/usr/share/doc/rsync/scripts/rrsync`) kalitga faqat shu papkaga rsync qilishga ruxsat beradi: shell yo'q, port yo'naltirish yo'q, boshqa papka yo'q.
3. **Append-only / snapshot (push usulida ham albatta qo'shing):** `-no-del` faqat o'chirishni to'sadi; bir xil nomli faylni qayta yozish baribir mumkin. Shuning uchun qabul tomonda: papkani `sudo chattr +a` qilish (yangi fayl qo'shiladi, mavjudini o'chirish/almashtirish mumkin emas), yoki fayl tizimi snapshot'lari (btrfs/zfs, kunlik), yoki faqat qo'shishga ruxsat beradigan ombor (`restic`/`borg` ning append-only rejimi), yoki qabul tomondagi cron kelgan fayllarni qabul foydalanuvchisi yoza olmaydigan papkaga ko'chirib turishi. Shunda hujumchi eski nusxalarni o'chira ham, buza ham olmaydi.

**Serverda:**
```bash
sudo apt install -y age rsync
# Faqat shu vazifa uchun alohida SSH kalit (parolsiz)
ssh-keygen -t ed25519 -f ~/.ssh/offsite_backup -N '' -C 'sakuramori-backup'
cat ~/.ssh/offsite_backup.pub      # shu qatorni qabul tomonga QO'LDA, cheklov bilan qo'shasiz (pastda)
```
**Qabul qiluvchi tomonda** (`<qabul-user>` ning `~/.ssh/authorized_keys` ga bitta qator; `<server-IP>` va papkani o'zingiznikiga almashtiring):
```
restrict,from="<server-IP>",command="/usr/bin/rrsync -wo -no-del /srv/backups/sakuramori" ssh-ed25519 AAAA... sakuramori-backup
```
(`-wo` = faqat yozish; `-no-del` = rsync'ning `--delete`/`--remove-*` parametrlari rad etiladi, ya'ni buzilgan server kalit bilan eski nusxalarni rsync orqali o'chira olmaydi. Opsiyalar papkadan OLDIN yoziladi; versiyangiz qo'llashini `rrsync -h` bilan tekshiring (rsync 3.2.4+ dagi Python rrsync'da bor). rrsync yo'li `which rrsync` bilan tekshiring. Bu holda `OFFSITE_DEST` dagi papka rrsync papkasiga nisbatan: `<qabul-user>@<qabul-host>:./`.)
```bash
# Serverda sinov (host kaliti birinchi marta so'raladi: yes). Shell ochilmasligi kerak:
ssh -i ~/.ssh/offsite_backup <qabul-user>@<qabul-host> true      # rrsync rad etadi: shu to'g'ri, kalit cheklangan

# Qo'lda sinov:
cd ~/internet-dokon
OFFSITE_DEST='<qabul-user>@<qabul-host>:./' AGE_RECIPIENT='age1...' SSH_KEY=~/.ssh/offsite_backup ./scripts/backup-offsite.sh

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
Eslatma: `backup-db.sh` o'zi shifrlayotgan bo'lsa (DEPLOY.md "Backup shifrlash"), `backup-offsite.sh` tayyor `.sql.gz.age` faylni qayta shifrlamasdan yuboradi.
**Orqaga qaytarish:** cron qatorini o'chirish; `~/.ssh/offsite_backup` ni va qabul tomondagi `authorized_keys` qatorini o'chirish.

---

## 14. TIKLASH MASHQI (restore drill): backup haqiqatan ishlashini isbotlash

**Nima uchun:** sinalmagan backup, backup emas. Mashqni bir marta qilib, qancha vaqt ketishini va backup yaroqliligini bilib oling. Tiklash **alohida vaqtinchalik bazaga** qilinadi: ishlayotgan `internet_dokon` ga TEGILMAYDI.

```bash
# 1. Eng so'nggi backup (ochiq .sql.gz; kunlik nusxalar shifrlangan bo'lsa (.age) pastdagi eslatmaga qarang)
F=$(ls -t ~/backups/internet-dokon/internet_dokon-*.sql.gz | head -1); echo "$F"; ls -l "$F"
gzip -t "$F" && echo "gzip butun"

# 2. Vaqtinchalik baza (nomida "restore_test" bor, asosiy bazadan farq qiladi)
sudo mysql -e "CREATE DATABASE internet_dokon_restore_test CHARACTER SET utf8mb4;"

# 3. Tiklash (dump ichida CREATE DATABASE/USE yo'q, shuning uchun aynan shu bazaga tushadi)
gunzip -c "$F" | sudo mysql internet_dokon_restore_test && echo "tiklandi"

# 4. Tekshiruv: jadvallar soni va qatorlar (ikkala bazada solishtiring)
# mktemp: oldindan aniq nomli /tmp fayl ishlatmaymiz (boshqa foydalanuvchi o'sha nom bilan symlink qo'yib qo'yishi mumkin)
VERIFY_SQL="$(mktemp)"
cat > "$VERIFY_SQL" <<'SQL'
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
echo "=== TIKLANGAN ==="; sudo mysql internet_dokon_restore_test < "$VERIFY_SQL"
echo "=== ASOSIY (solishtirish) ==="; sudo mysql internet_dokon < "$VERIFY_SQL"

# 5. Tozalash (vaqtinchalik bazani o'chirish)
sudo mysql -e "DROP DATABASE internet_dokon_restore_test;"
rm -f "$VERIFY_SQL"
```
Shifrlangan nusxa (`.sql.gz.age`) bilan mashq: kompyuteringizda `age -d -i ~/age-kalit.txt <fayl>.sql.gz.age > /tmp/x.sql.gz` (maxfiy kalit serverga chiqmaydi), so'ng `.sql.gz` ni serverga `scp` qilib, yuqoridagi tartibda tiklang va keyin o'chiring.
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

---

## 17. Yetim rasmlarni tozalash (`cleanup-orphan-uploads.js`)

**Nima uchun:** sotuvchi rasm yuklab, mahsulotni saqlamasa yoki keyin rasmni almashtirsa, eski fayl `/var/lib/dokon/uploads` da hech qaysi mahsulotga bog'lanmagan holda ("yetim") qoladi va diskni to'ldiradi.

Skript (backend kodi bilan keladi): `backend/scripts/cleanup-orphan-uploads.js`. **Standart rejim quruq sinov (dry-run):** faqat nimani o'chirishini ko'rsatadi, hech narsa o'chirmaydi. O'chirish faqat `--apply` bilan.

1. Avval backup (rasmlar arxivi ham olinadi): `./scripts/backup-db.sh`
2. Quruq sinov, ro'yxatni ko'zdan kechiring (haqiqiy mahsulot rasmi ro'yxatda bo'lmasligi kerak; bir-ikkitasini saytda tekshiring):
```bash
cd ~/internet-dokon/backend && node scripts/cleanup-orphan-uploads.js
```
3. Ro'yxat to'g'ri bo'lsa, o'chirish:
```bash
cd ~/internet-dokon/backend && node scripts/cleanup-orphan-uploads.js --apply
```
4. Tekshirish: saytda bir nechta mahsulot sahifasini ochib, rasmlar ko'rinishini tekshiring; `du -sh /var/lib/dokon/uploads` kamaygan bo'ladi.

**Avtomatlashtirish (bir necha marta qo'lda muvaffaqiyatli yuritgandan KEYIN):** haftasiga bir marta, kunlik backup'dan keyin. Masalan `crontab -e`:
```
0 5 * * 0 cd "$HOME/internet-dokon/backend" && node scripts/cleanup-orphan-uploads.js --apply >> "$HOME/backups/internet-dokon/cleanup.log" 2>&1
```
(`dokon` foydalanuvchisiga o'tgandan keyin uni `dokon` nomidan, masalan systemd timer bilan yurgizish kerak bo'ladi: fayllar egasi `dokon`.) Avval bir necha hafta faqat dry-run'ni cron'ga qo'yib, logni kuzatish ham mumkin.
**Orqaga qaytarish:** noto'g'ri o'chirilgan rasmni kunlik arxivdan tiklash: `tar -xzf ~/backups/internet-dokon/uploads-<sana>.tar.gz -C /var/lib/dokon/uploads ./<fayl>`.

---

## 18. Xavfsizlik: keyingi qadamlar (egasi keyinroq bajaradi)

Bular katta o'zgarishlar: har birini alohida kunda, VPS snapshot olib, ikkinchi SSH sessiya ochiq holda qiling. Tavsiya etilgan tartib quyida. `[FOYDALANUVCHI]` = hozir deploy qiladigan login foydalanuvchingiz.

### 18.1. Uy papkasini yopish: `chmod 750 ~`
**Nima uchun:** hozir boshqa tizim foydalanuvchilari (masalan `www-data`, boshqa ilovalar) uy papkangizdagi fayllar ro'yxatini va ochiq fayllarni o'qiy olishi mumkin.
**Shart:** nginx frontend'ni uy papkadan EMAS, `/var/www/sakuramori` dan beradi: `sudo nginx -T 2>/dev/null | grep -E '^\s*root '` (uy papka yo'li chiqmasin). Aks holda sayt 403 beradi.
```bash
ls -ld ~ && chmod 750 ~ && ls -ld ~       # drwxr-x---
curl -s -o /dev/null -w '%{http_code}\n' https://sakuramori.uz/     # 200
```
**Orqaga qaytarish:** `chmod 755 ~`.

### 18.2. `dokon` tizim foydalanuvchisi va kodni `/opt` ga ko'chirish
**Nima uchun:** backend hozir sizning (`sudo` huquqli, SSH kalitli) foydalanuvchingiz nomidan ishlaydi. Backend buzilsa, hujumchi sizning huquqlaringizni oladi. Alohida, login'siz `dokon` foydalanuvchisi faqat o'z ishini qila oladi.
```bash
sudo useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin dokon
id dokon
# Kod: egasi [FOYDALANUVCHI] (git pull va deploy shu foydalanuvchi bilan), dokon faqat guruh orqali O'QIYDI.
# 2750: setgid (2) tufayli ichida yaratiladigan HAR yangi fayl va papka avtomatik `dokon` guruhida bo'ladi
# (git clone, git pull, npm ci ham). Shusiz yangi fayllar sizning guruhingizda qoladi va dokon ularni o'qiy olmaydi.
sudo install -d -o [FOYDALANUVCHI] -g dokon -m 2750 /opt/internet-dokon
umask 027                                             # yangi fayllar: egasi rw, guruh r, boshqalar hech narsa
git clone <repo-manzili> /opt/internet-dokon          # bo'sh papkaga klon
#   (yoki: rsync -a --no-group --exclude node_modules --exclude backend/.env ~/internet-dokon/ /opt/internet-dokon/)
sudo chgrp -hR dokon /opt/internet-dokon              # ehtiyot uchun: guruh hamma joyda dokon (-h: symlink ortidan bormaydi)
chmod -R g+rX,o-rwx /opt/internet-dokon               # guruh o'qiydi va papkalarga kiradi, boshqalar hech narsa
install -m 600 ~/internet-dokon/backend/.env /opt/internet-dokon/backend/.env   # egasi [FOYDALANUVCHI], 600 (pastga qarang)
sudo -u dokon find /opt/internet-dokon/backend ! -readable -print | head   # faqat backend/.env chiqishi kerak
# Rasmlar papkasi: egasi dokon, guruh www-data, setgid (DEPLOY.md "Mahsulot rasmlari", A usul)
sudo install -d -o root  -g root     -m 711  /var/lib/dokon          # ota papka faqat root'niki (deploy.sh ham shunday qiladi)
sudo install -d -o dokon -g www-data -m 2750 /var/lib/dokon/uploads
sudo find /var/lib/dokon/uploads -xdev -mindepth 1 -maxdepth 1 -type f ! -type l -exec chown -h dokon:www-data {} +   # symlink ortidan bormaydi
```
**Har `git pull`/deploydan keyin servis o'qiy olmay qolish xavfi:** setgid papka yangi fayllarga `dokon` guruhini beradi, lekin ruxsatni umask belgilaydi. Shell'ingizda `umask 077` bo'lsa yoki kimdir fayllarni setgid'siz papkaga ko'chirsa, yangi fayllar (masalan `npm ci` dan keyingi `node_modules`) `dokon` uchun yopiq bo'ladi va xizmat `EACCES` / `Cannot find module` bilan yiqiladi (`journalctl -u internet-dokon`). Shuning uchun:
- deploy'ni `umask 027` bilan yurgizing: `cd /opt/internet-dokon && (umask 027 && ./deploy.sh)`;
- pull'dan keyin tekshiring: `find /opt/internet-dokon ! -group dokon -print -quit` hech narsa chiqarmasin; chiqsa: `sudo chgrp -hR dokon /opt/internet-dokon && chmod -R g+rX,o-rwx /opt/internet-dokon && chmod 600 /opt/internet-dokon/backend/.env`;
- `sudo -u dokon find /opt/internet-dokon/backend ! -readable -print | head` faqat `backend/.env` ni ko'rsatsin.

`.env` haqida (yagona to'g'ri variant): `backend/.env` egasi **`[FOYDALANUVCHI]` (deploy foydalanuvchisi), ruxsati `600`**, `dokon` uni o'qiy OLMAYDI. systemd `EnvironmentFile` ni **root** sifatida o'qib, qiymatlarni jarayonga beradi, shuning uchun `dokon` faylni o'zi o'qishi shart emas (yaxshi: buzilgan backend parolni fayldan o'qiy olmaydi, faqat o'z muhitidagini biladi). `deploy.sh` (migratsiya) va `backup-db.sh` (cron) deploy foydalanuvchisi nomidan ishlaydi va faylni o'qiydi; `deploy.sh` har deployda ruxsatni 600 ga qaytaradi. `.env` ni `dokon` ga bermang va guruhga ochmang (`chmod -R g+rX` dan keyin yana `chmod 600`). Backend'dagi `dotenv` fayl o'qilmasa xato bermaydi (dotenv 16), lekin buni serverda tekshiring: xizmat ishga tushib, `/api/categories` 200 qaytarsin.
Node: `command -v node` `/usr/bin/node` bo'lsin (NodeSource paketi). nvm bilan o'rnatilgan bo'lsa, sandbox'da (`ProtectHome=true`) ko'rinmaydi.
Keyin systemd sandbox drop-in'ni o'rnating: 11-bo'lim (`deploy/systemd/10-sandbox.conf`).
**Orqaga qaytarish:** drop-in'ni o'chirish (11-bo'lim), xizmat yana eski yo'l va foydalanuvchi bilan ishlaydi; rasmlar papkasini qaytarish: `sudo chown -h [FOYDALANUVCHI]:www-data /var/lib/dokon/uploads && sudo find /var/lib/dokon/uploads -xdev -mindepth 1 -maxdepth 1 -type f ! -type l -exec chown -h [FOYDALANUVCHI]:www-data {} +`.

**MUHIM: `deploy.sh` ni moslash (keyingi bosqich, hali qilinmagan).** `/opt` va `dokon` ga o'tgandan keyin `deploy.sh` ni ishga tushirishdan OLDIN kodni moslash kerak:
- 2b qadami rasmlar papkasining egasini har deployda `$(id -un)` ga (ya'ni `[FOYDALANUVCHI]` ga) qaytaradi: `dokon` yoza olmay qoladi. Egasini `dokon` qilib qoldiradigan qilish kerak.
- Unit'ga `User=$(id -un)` va repo yo'llarini yozadi (drop-in ularni bosib o'tadi, lekin chalkashlik bo'lmasligi uchun moslash kerak).
- `backup-db.sh` rasmlar arxivini `[FOYDALANUVCHI]` nomidan oladi: `dokon:www-data 640` fayllarni o'qiy olmaydi. Yechim: `sudo setfacl -m u:[FOYDALANUVCHI]:rx /var/lib/dokon/uploads && sudo setfacl -d -m u:[FOYDALANUVCHI]:r /var/lib/dokon/uploads` yoki backup'ni boshqa foydalanuvchi nomidan yurgizish.
Shu uch narsa hal bo'lmaguncha 18.2 ni boshlamang.

### 18.3. Baza foydalanuvchilarini ajratish
Ilova uchun faqat `SELECT, INSERT, UPDATE, DELETE` huquqli `dokon_app`, migratsiya va backup uchun alohida foydalanuvchi: 12.2-bo'lim.

### 18.4. GitHub: 2FA va `main` branch himoyasi
**Nima uchun:** server `git pull` bilan GitHub'dan kod oladi. GitHub akkauntingiz buzilsa, hujumchi `main` ga zararli kod yozadi va keyingi `./deploy.sh` uni serverga o'zi o'rnatadi.
1. GitHub > Settings > Password and authentication > **Two-factor authentication** yoqing (TOTP ilova yoki passkey; SMS dan qoching). Tiklash kodlarini xavfsiz joyga saqlang.
2. Repo > Settings > Branches (yoki Rules > Rulesets) > `main` uchun: **force push taqiqlangan**, **o'chirish taqiqlangan**, imkon bo'lsa "Require a pull request before merging".
3. Serverdagi kalit faqat o'qishga: repo > Settings > Deploy keys da `Allow write access` belgilanMAgan bo'lsin (yoki HTTPS orqali faqat o'qish tokeni).
**Tekshirish:** GitHub'da boshqa brauzerdan kirishda 2FA kodi so'raladi; `git push --force` `main` ga rad etiladi (sinamasangiz ham bo'ladi, Settings'da ko'rinadi).

### 18.5. SSH: faqat kerakli foydalanuvchilar (`AllowUsers`)
**Nima uchun:** `dokon` kabi tizim foydalanuvchilari va boshqa ilovalar foydalanuvchilari SSH bilan umuman kira olmasin. 2-bo'limdagi oltin qoidalar (ikkinchi sessiya ochiq!) bu yerda ham amal qiladi.
```bash
# 2-bo'limdagi faylga bitta qator qo'shing ([FOYDALANUVCHI] o'rniga haqiqiy nom, bir nechta bo'lsa bo'sh joy bilan):
echo 'AllowUsers [FOYDALANUVCHI]' | sudo tee -a /etc/ssh/sshd_config.d/00-sakuramori-hardening.conf
sudo sshd -t && sudo sshd -T | grep -i '^allowusers' && sudo systemctl reload ssh
```
**Tekshirish:** YANGI terminalda `ssh -p <SSH_PORT> [FOYDALANUVCHI]@<server>` kirishi kerak.
**Orqaga qaytarish (1-sessiyada):** `AllowUsers` qatorini fayldan o'chirib, `sudo sshd -t && sudo systemctl reload ssh`.
