# AGENT_SETUP.md: muhitni 10 daqiqada sozlash (AI agentlar va yangi dasturchilar uchun)

Bu fayl yangi kompyuterda (yoki yangi agent sessiyasida) loyihani ishga tushirish uchun.
Avval `CLAUDE.md` va `docs/TASKS.md` ni o'qing. Qadamlarni tartib bilan bajaring, har qadamdan keyin tekshiruvni ishga tushiring.
Izoh va xabarlar o'zbek tilida bo'lishi kerak.

## 0. Qat'iy qoidalar (sozlash paytida ham amal qiladi)
- `backend/.env` ni **o'qimang, ekranga chiqarmang, commit qilmang**. Uni faqat YOZISH mumkin (`cp`, `sed -i`). Parolni qaytadan yaratib ikkala joyga yozing, `.env` dan o'qimang.
- Parol, kalit, token ni hech qayerga (chat, log, commit, README) yozmang.
- `git add -A`, `git add .`, `git add -u`, `git commit -a` taqiqlangan: fayllarni nomma-nom qo'shing.
- `git push` va `--force` faqat loyiha egasi aytganda. Repo egasiga tegishli, biz yordam beryapmiz.
- `sudo` kerak bo'lsa: foydalanuvchidan so'rang. Parol faylini o'zingiz topib o'qimang, foydalanuvchi aniq yo'l ko'rsatib ruxsat bergan bo'lsagina ishlating.

## 1. Nimalar kerak (tekshirish)
```bash
for c in node npm git curl jq mysql; do printf "%-6s" $c; command -v $c || echo "YO'Q"; done
node -v        # 22 (npm test uchun 22.9 yoki yangiroq)
systemctl is-active mysql     # active bo'lishi kerak
ls backend/node_modules >/dev/null 2>&1 && echo "node_modules bor" || echo "node_modules YO'Q"
ls backend/.env >/dev/null 2>&1 && echo ".env bor" || echo ".env YO'Q"
```
Yetishmayotgan narsani **to'xtab foydalanuvchiga** ayting, ro'yxat bilan (nima, nega kerak, qaysi buyruq bilan o'rnatiladi).

## 2. MySQL o'rnatish (sudo kerak, foydalanuvchi ruxsatida)
```bash
sudo apt-get install -y mysql-server
sudo systemctl enable --now mysql
```

## 3. Baza va alohida foydalanuvchi
`schema.sql` hech narsani o'chirmaydi (`CREATE DATABASE IF NOT EXISTS`). Baza ichida ma'lumot bo'lsa ham xavfsiz, lekin avval `SHOW DATABASES;` bilan ko'ring.
```bash
sudo mysql < backend/sql/schema.sql
PW=$(openssl rand -hex 16)
printf "CREATE USER IF NOT EXISTS 'dokon_dev'@'localhost' IDENTIFIED BY '%s'; ALTER USER 'dokon_dev'@'localhost' IDENTIFIED BY '%s'; GRANT ALL PRIVILEGES ON internet_dokon.* TO 'dokon_dev'@'localhost'; FLUSH PRIVILEGES;\n" "$PW" "$PW" | sudo mysql
```
`root` ishlatmang. `dokon_dev` huquqi faqat `internet_dokon` bazasiga.

### 3a. Testlar uchun alohida baza (`internet_dokon_test`)
Testlar asosiy `internet_dokon` bazasiga tegmasligi kerak. Test runner `DB_NAME` nomi `_test` bilan tugamasa yoki `NODE_ENV=production` bo'lsa, ishga tushmaydi va xato chiqaradi.
```bash
sudo mysql -e "CREATE DATABASE IF NOT EXISTS internet_dokon_test; CREATE USER IF NOT EXISTS 'dokon_test'@'localhost' IDENTIFIED BY 'PAROLNI_YOZING'; GRANT ALL PRIVILEGES ON internet_dokon_test.* TO 'dokon_test'@'localhost'; FLUSH PRIVILEGES;"
sed -e 's/internet_dokon;/internet_dokon_test;/' backend/sql/schema.sql | sudo mysql
sed -e 's/internet_dokon;/internet_dokon_test;/' backend/sql/seed.sql | sudo mysql
```
Testlarni ishga tushirish (`.env` ga tegmasdan, muhit o'zgaruvchilari bilan):
```bash
cd backend && DB_NAME=internet_dokon_test DB_USER=dokon_test DB_PASSWORD='PAROLNI_YOZING' npm test
```
Eslatma: `DB_NAME` boshqa nom bo'lsa (masalan `internet_dokon`), testlar darhol to'xtaydi. Bu xavfsizlik uchun kerak.

Eslatma: `sudo -S` bilan ishlaganda `sudo` ning stdin'i parolga band bo'ladi, shuning uchun `sudo mysql < fayl` ishlamaydi. Avval `sudo -S -p '' -v` bilan sessiyani ochib, keyin `sudo -n mysql < fayl` ishlating (ikkalasi bitta buyruqda bo'lsin).

## 4. `.env` yaratish (faqat yozish)
Xuddi shu terminal sessiyasida `PW` o'zgaruvchisi bilan:
```bash
cd backend
[ -e .env ] && echo ".env bor, tegmang" || {
  umask 077
  sed -e "s|^PORT=.*|PORT=5000|" -e "s|^DB_HOST=.*|DB_HOST=localhost|" -e "s|^DB_PORT=.*|DB_PORT=3306|" \
      -e "s|^DB_USER=.*|DB_USER=dokon_dev|" -e "s|^DB_PASSWORD=.*|DB_PASSWORD=$PW|" -e "s|^DB_NAME=.*|DB_NAME=internet_dokon|" \
      -e "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" -e "s|^JWT_EXPIRES_IN=.*|JWT_EXPIRES_IN=7d|" .env.example > .env
}
git check-ignore -q .env && echo ".env gitignore'da: OK" || echo "XATO: .env gitignore'da emas, to'xtang!"
```
`.env` allaqachon bor bo'lsa, parolni **o'zgartirmang** (ishlayotgan sozlamani buzasiz). Parol noma'lum bo'lsa foydalanuvchiga ayting.

Migratsiyalar uchun parolni repodan tashqarida saqlash (ixtiyoriy, `.env` ni o'qimaslik uchun):
```bash
umask 077; mkdir -p ~/.config
printf "[client]\nuser=dokon_dev\npassword=%s\nhost=localhost\ndatabase=internet_dokon\n" "$PW" > ~/.config/dokon-mysql.cnf
mysql --defaults-extra-file=$HOME/.config/dokon-mysql.cnf -e "SOURCE backend/sql/migration_XXXX.sql"
```

## 5. Paketlar va tekshiruv
```bash
cd backend && npm install --no-audit --no-fund
(node server.js > /tmp/backend-test.log 2>&1 & echo $! > /tmp/backend-test.pid); sleep 3
curl -s -m 5 -w "\nHTTP %{http_code}\n" http://localhost:5000/api/categories      # [] va HTTP 200 kutiladi
kill $(cat /tmp/backend-test.pid)
```
Kutilgan log: `MySQL pool yaratildi.` va `Server 5000-portda ishga tushdi`. `ECONNREFUSED` yoki `Access denied` bo'lsa: MySQL ishlayaptimi va `.env` dagi `DB_USER`/`DB_PASSWORD` to'g'rimi tekshiring (parolni ekranga chiqarmasdan).

## 6. Frontend
```bash
cd frontend && python3 -m http.server 8080      # http://localhost:8080
```

## 7. Foydalanuvchi qiladigan narsa: ruxsat qoidalari
Agent o'ziga ruxsat qoidalarini yoza olmaydi (tizim buni rad etadi). Foydalanuvchi Claude Code ichida `/permissions` ni ochib quyidagilarni qo'shadi:
- **Allow:** `Bash(node:*)`, `Bash(npm install:*)`, `Bash(npm run:*)`, `Bash(npx:*)`, `Bash(git status:*)`, `Bash(git diff:*)`, `Bash(git log:*)`, `Bash(git branch:*)`, `Bash(git checkout:*)`, `Bash(git switch:*)`, `Bash(git worktree:*)`, `Bash(git merge:*)`, `Bash(git add:*)`, `Bash(git commit:*)`, `Bash(curl:*localhost*)`, `Bash(mysql --defaults-extra-file=*)`
- **Deny:** `Bash(git add -A:*)`, `Bash(git add .:*)`, `Bash(git add -u:*)`, `Bash(git commit -a:*)`, `Bash(git push:*)`, `Bash(git reset --hard:*)`, `Bash(git clean:*)`, `Read(**/.env)`

`.claude/settings.local.json` ni **commit qilmang** (shaxsiy sozlama).

## 8. Tayyor bo'lganda foydalanuvchiga hisobot
Qisqa jadval: nima o'rnatildi, nima tekshirildi (HTTP kodlari), nima yetishmaydi. Maxfiy qiymatlarni yozmang.
