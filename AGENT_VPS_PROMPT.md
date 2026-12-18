# VPS agenti uchun yo'naltiruvchi prompt (sakuramori.uz)

Sen VPS'ga kira oladigan agentsan. Bu hujjat buyruq emas, yo'nalish: nimaga qarash kerakligini va nimadan ehtiyot bo'lishni aytadi. Qaror egasi (foydalanuvchi) bilan birga qilinadi. Shubhang bo'lsa, o'zgartirish qilmay, topganingni yoz.

## Vaziyat
- Sayt (Node 22 + Express + MySQL + vanilla JS) serverda allaqachon ishlayapti. Yangi versiya `integrate2` branchida (yoki `main` ga qo'shilgan bo'lsa shu yerda), serverda hozir eski commit `bc42e40` ishlayotgan bo'lishi mumkin.
- Server boshqa loyihalar bilan bo'lishilgan: nginx (80/443) va 3000, 8000, 8790, 8888 portlari boshqa ilovalarniki. Ularga zarar yetmasligi hammasidan muhim.
- Nima qilingani: `docs/HISTORY.md`. Deploy: `DEPLOY.md`. Server xavfsizligi: `docs/OPS.md`. Faqat shu uchtasini o'qi, qolganini grep qilib qidirish shart emas.

## Birinchi bosqich: faqat o'qi (hech narsani o'zgartirma)
Quyidagilarni aniqlab, egasiga qisqa jadval qilib ko'rsat:
1. Hozir qaysi commit ishlayapti (`git rev-parse --short HEAD`), `systemctl status internet-dokon`, backend porti va `127.0.0.1` ga bog'langanmi (`ss -ltnp`). Backend portining tashqariga ochiq bo'lmasligi muhim.
2. `backend/.env`: faqat kalit NOMLARI va uzunliklari (qiymatlarni, ayniqsa parollar va JWT_SECRET ni ekranga chiqarma). `NODE_ENV=production`, `CORS_ORIGINS` to'g'rimi, `JWT_SECRET` uzun va tasodifiymi (qiymatsiz, faqat uzunlik).
3. Baza: `SHOW TABLES LIKE 'deploy_migrations'` bormi, qaysi migratsiyalar yozilgan. Agar jadval YO'Q bo'lsa, `./deploy.sh` yangi migratsiyalarni "qo'llangan" deb belgilab, o'tkazib yuboradi va sayt buziladi. Bunda avval `bc42e40` dan keyin qo'shilgan 4 migratsiyani qo'lda qo'llash kerak (`backend/sql/migration_20261216_*.sql` uchta fayl va `migration_20261217_reset_requests.sql`; izoh `DEPLOY.md` "Zaxira va orqaga qaytarish" bo'limida), bu qarorni egasi bilan kelish.
4. Rasmlar: `UPLOAD_DIR` (odatda `/var/lib/dokon/uploads`) mavjudmi, nginx uni o'qiy oladimi (tavsiya etilgan usul setgid: papka `<backend foydalanuvchisi>:www-data`, ruxsati 2750, fayllar 0640; tekshirish `stat -c '%A %U:%G' <papka>`, buyruqlar `DEPLOY.md` "Mahsulot rasmlari" bo'limida), nginx'da `/uploads/` bloki bormi. `usermod -aG` bilan `www-data` ni foydalanuvchi guruhiga QO'SHMA (nginx uy papkadagi fayllarni ham o'qiy boshlaydi) va `chmod o+x/o+r` qilma.
5. nginx: `sudo nginx -t`, saytga tegishli blok, `/api/` da `limit_req`/`limit_conn` yoqilganmi (yangi shablon: `deploy/nginx/sakuramori.uz.conf`), HTTPS sertifikat muddati. Boshqa saytlar bloklariga TEGMA.
6. Xavfsizlik: SSH sozlamalari (kalit bilan kirish, port), fail2ban holati, `ufw status`. ufw o'chiq bo'lsa ham yoqishni taklif qilma, avval egasiga ko'rsat: `docs/OPS.md` ning ufw bo'limidagi ogohlantirishni o'qi, noto'g'ri yoqilsa boshqa ilovalar va SSH uziladi.
7. Zaxira: `~/backups/internet-dokon` da yangi nusxalar bormi, cron qatori bormi, disk joyi yetarlimi.

## Ikkinchi bosqich: yangilash (faqat egasi "ha" degandan keyin)
Tartib, har qadamdan keyin natijani tekshir:
1. Qo'lda zaxira: `mysqldump --single-transaction --routines <DB> | gzip > ~/backups/pre-upgrade-$(date +%F-%H%M).sql.gz` (parolni buyruq qatoriga yozma, `~/.my.cnf` yoki `--defaults-extra-file` ishlat). Hozirgi commitni yozib qo'y.
2. `./deploy.sh --help` ni o'qi, so'ng `./deploy.sh`: u o'zi `git pull --ff-only`, zaxira, migratsiya, qayta ishga tushirish va frontend nashrini bajaradi (nginx savoliga "yo'q"). Bu skript yangi bo'lsa ham, birinchi marta qo'lda `git pull origin main` qilish kerak, chunki serverdagi eski deploy.sh pull qilmaydi. Skript zaxirani o'zi ham oladi va migratsiyalardan keyin servisni qayta ishga tushiradi.
3. Tekshiruv: `curl -s http://127.0.0.1:<PORT>/api/health`, `/api/products`, login, savat, buyurtma (telefon va manzil bilan), admin orqali vaqtinchalik parol, rasm yuklash.
4. `./scripts/publish-frontend.sh -n` (quruq sinov), keyin haqiqiysi. Brauzerda keshni yangilab qara.
5. nginx o'zgarishi kerak bo'lsa (limit_req, uploads bloki): avval `diff`, keyin `sudo nginx -t`, keyin `reload`. Bitta o'zgarish, bitta tekshiruv.

Muammo bo'lsa: `./deploy.sh --rollback` (ma'lumot saqlanadi). Bazani ham deploy oldidagi holatga qaytarish: `--rollback --restore-db` (keyingi buyurtmalar yo'qoladi, avval egasidan so'ra). Birinchi yangilanishda holat fayli bo'lmaydi: `ROLLBACK_COMMIT=bc42e40 ./deploy.sh --rollback`.

## Nimalarga tegma
- Boshqa loyihalarning servislari, pm2 yozuvlari, nginx saytlari, portlari.
- `backend/.env` ni chop etma, repoga yozma, loglarga tushirma.
- `git push`, `git reset --hard`, bazani `DROP`, `ufw enable`, `systemctl restart nginx/mysql` (kerak bo'lsa `reload`), egasining tasdig'isiz.
- GitHub tokenlarini saqlama (foydalanuvchi eskisini bekor qiladi).

## CI fayli
CI fayli `.github/workflows/test.yml` da: har pull request va `main` ga push'da backend testlarini `internet_dokon_test` bazasida ishga tushiradi. Uni o'zgartirib GitHub'ga yuborish uchun token `workflow` huquqiga ega bo'lishi kerak; huquq bo'lmasa, hisobotda yoz.

## Hisobot (qisqa, o'zbekcha)
1. Topilganlar: jadval (nima, holati, xavf darajasi).
2. Nima o'zgartirilgani (aniq buyruq va natija).
3. Sayt tekshiruvi natijasi.
4. Egasi hal qilishi kerak bo'lgan savollar (ro'yxat).
5. Ochiq qolgan ishlar (`docs/HISTORY.md` ning "Ochiq" qismidan).
