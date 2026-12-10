#!/usr/bin/env bash
# test-deploy-local.sh: deploy.sh ni lokal muhitda to'liq sinaydi.
#   - Repo nusxasi vaqtincha papkada ishlaydi: asosiy backend/.env va pm2 ga TEGILMAYDI.
#   - Test bazasi (internet_dokon_deploytest) yaratiladi va oxirida o'chiriladi.
#   - crontab va systemd --user unit sinovdan oldingi holatiga qaytariladi (tekshiriladi).
#   - Sinov: birinchi deploy, qayta deploy (idempotentlik), yetishmayotgan kalit, band port.
# Ishlatish: ./scripts/test-deploy-local.sh   (MySQL foydalanuvchi va parolni so'raydi)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_DB="internet_dokon_deploytest"
TEST_PORT=5077
UNIT="$HOME/.config/systemd/user/internet-dokon.service"
WORK="$(mktemp -d)"
APP="$WORK/app"
MYCNF="$WORK/mysql.cnf"
PIDF="$WORK/foreign.pid"
PASS=0
FAIL=0

ok()  { echo "PASS: $1"; PASS=$((PASS + 1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL + 1)); }
check() { local name="$1"; shift; if "$@"; then ok "$name"; else bad "$name"; fi; }

cleanup() {
    [ -f "$PIDF" ] && kill "$(cat "$PIDF")" 2>/dev/null || true
    if [ -f "$MYCNF" ]; then
        mysql --defaults-extra-file="$MYCNF" -e "DROP DATABASE IF EXISTS $TEST_DB" >/dev/null 2>&1 || true
    fi
    rm -rf "$WORK"
}
trap cleanup EXIT

# --- Sinovdan oldingi holat ---
CRON_BEFORE="$WORK/cron.before"
HAD_CRON=0
if crontab -l > "$CRON_BEFORE" 2>/dev/null; then HAD_CRON=1; fi
UNIT_EXISTED=0
[ -f "$UNIT" ] && UNIT_EXISTED=1

# --- MySQL ma'lumotlari (parol ekranga chiqmaydi) ---
if [ -n "${TEST_DB_USER:-}" ]; then
    # Avtomatik rejim: foydalanuvchi va parol muhit o'zgaruvchilaridan olinadi
    TDB_USER="$TEST_DB_USER"
    TDB_PASS="${TEST_DB_PASS:-}"
else
    read -r -p "Test MySQL foydalanuvchi: " TDB_USER
    read -r -s -p "Parol: " TDB_PASS; echo
fi
[ -n "$TDB_USER" ] || { echo "Foydalanuvchi bo'sh bo'lmasligi kerak"; exit 1; }
{
    echo "[client]"
    echo "host=localhost"
    echo "port=3306"
    echo "user=$TDB_USER"
    echo "password=\"$TDB_PASS\""
} > "$MYCNF"
chmod 600 "$MYCNF"

# --- Repo nusxasi (backend/.env va node_modules kiritilmaydi) ---
mkdir -p "$APP"
(cd "$ROOT" && tar --exclude='./.git' --exclude='./backend/node_modules' --exclude='./backend/.env' -cf - .) \
    | (cd "$APP" && tar -xf -)
check "nusxada asosiy backend/.env yo'q" test ! -f "$APP/backend/.env"

run_deploy() { # run_deploy LOG_NOMI [deploy.sh parametrlari...]
    local log="$1"; shift
    (cd "$APP" && \
        DB_HOST=localhost DB_PORT=3306 DB_USER="$TDB_USER" DB_PASSWORD="$TDB_PASS" \
        DB_NAME="$TEST_DB" APP_DOMAIN=sakuramori.uz APP_PORT="$TEST_PORT" \
        CORS_ORIGINS=https://sakuramori.uz BACKUP_DIR="$WORK/backups" \
        ./deploy.sh "$@" > "$WORK/$log" 2>&1)
}
sql_count() { mysql --defaults-extra-file="$MYCNF" -N -e "$1" 2>/dev/null; }

# --- 1. Birinchi deploy ---
echo "--- 1-sinov: birinchi deploy ---"
run_deploy run1.log --local-test --yes --nginx; rc=$?
check "1. birinchi deploy xatosiz tugadi" [ "$rc" -eq 0 ]
check "1. .env yaratildi, ruxsati 600" [ "$(stat -c %a "$APP/backend/.env" 2>/dev/null)" = "600" ]
check "1. .env da HOST=127.0.0.1 va NODE_ENV=production" \
    bash -c "grep -q '^HOST=127.0.0.1\$' '$APP/backend/.env' && grep -q '^NODE_ENV=production\$' '$APP/backend/.env'"
check "1. parol logga chiqmadi" bash -c "[ -z '$TDB_PASS' ] || ! grep -qF '$TDB_PASS' '$WORK/run1.log'"
check "1. test bazada jadvallar yaratildi (kategoriyalar)" [ "$(sql_count "SELECT COUNT(*) FROM $TEST_DB.categories")" -ge 1 ]
check "1. migratsiyalar qayd etildi" [ "$(sql_count "SELECT COUNT(*) FROM $TEST_DB.deploy_migrations")" -ge 1 ]
check "1. systemd unit yozildi" grep -q "systemd unit yoziladi" "$WORK/run1.log"
check "1. backend javob berdi (health check)" grep -q "Backend javob beryapti" "$WORK/run1.log"
check "1. backup cron qo'shildi" grep -q "backup cron qo'shildi" "$WORK/run1.log"
check "1. birinchi backup fayli yaratildi" bash -c "ls '$WORK'/backups/*.sql.gz >/dev/null 2>&1"
check "1. nginx render: proxy_pass 127.0.0.1:$TEST_PORT" grep -q "proxy_pass http://127.0.0.1:$TEST_PORT;" "$WORK/run1.log"
check "1. nginx render: server_name sakuramori.uz" grep -q "server_name sakuramori.uz;" "$WORK/run1.log"

# --- 2. Qayta deploy: .env va baza o'zgarmasligi kerak ---
echo "--- 2-sinov: qayta deploy (idempotentlik) ---"
ENV_SUM_BEFORE="$(sha256sum < "$APP/backend/.env")"
run_deploy run2.log --local-test --yes; rc=$?
check "2. qayta deploy xatosiz tugadi" [ "$rc" -eq 0 ]
check "2. .env o'zgarmadi" [ "$ENV_SUM_BEFORE" = "$(sha256sum < "$APP/backend/.env")" ]
check "2. mavjud migratsiyalar qayta qo'llanmadi" bash -c "! grep -q \"Migratsiya qo'llanmoqda\" '$WORK/run2.log'"
check "2. mavjud baza ma'lumotlari saqlandi" [ "$(sql_count "SELECT COUNT(*) FROM $TEST_DB.categories")" -ge 1 ]

# --- 3. Yetishmayotgan kalit qo'shilishi, mavjud qatorlar tegilmasligi ---
echo "--- 3-sinov: yetishmayotgan kalit ---"
sed -i '/^HOST=/d' "$APP/backend/.env"
cp "$APP/backend/.env" "$WORK/env.before"
run_deploy run3.log --local-test --yes; rc=$?
check "3. deploy xatosiz tugadi" [ "$rc" -eq 0 ]
check "3. yo'q bo'lgan HOST qo'shildi" grep -q "yangi kalit qo'shildi: HOST" "$WORK/run3.log"
check "3. mavjud qatorlar o'zgarmadi (faqat qo'shimcha)" \
    bash -c "[ -z \"\$(diff '$WORK/env.before' '$APP/backend/.env' | grep '^<')\" ]"

# --- 4. Band port: boshqa jarayon portni egallagan bo'lsa to'xtashi kerak ---
echo "--- 4-sinov: band port ---"
python3 -m http.server "$TEST_PORT" --bind 127.0.0.1 --directory "$WORK" >/dev/null 2>&1 &
echo $! > "$PIDF"
sleep 1
run_deploy run4.log --local-test --yes; rc=$?
check "4. band portda deploy to'xtadi (xato kodi)" [ "$rc" -ne 0 ]
check "4. xabar: port boshqa jarayon tomonidan band" grep -q "boshqa jarayon tomonidan band" "$WORK/run4.log"
kill "$(cat "$PIDF")" 2>/dev/null || true
rm -f "$PIDF"

# --- 5. Tiklanish: crontab, unit, xizmat va port sinovdan oldingi holatda bo'lishi kerak ---
echo "--- 5-sinov: tizim holatining tiklanishi ---"
if [ "$HAD_CRON" = 1 ]; then
    check "5. crontab oldingi holatga qaytdi" bash -c "crontab -l 2>/dev/null | cmp -s - '$CRON_BEFORE'"
else
    check "5. crontab yo'q holatga qaytdi (bo'sh emas, qo'shilgan qator yo'q)" bash -c "! crontab -l 2>/dev/null | grep -q 'internet-dokon-backup'"
fi
if [ "$UNIT_EXISTED" = 0 ]; then
    check "5. systemd unit o'chirildi" test ! -f "$UNIT"
fi
check "5. user xizmati to'xtatildi" bash -c "! systemctl --user is-active --quiet internet-dokon"
check "5. test port bo'shatildi" bash -c "! ss -Htln 'sport = :$TEST_PORT' | grep -q ."

# --- Test bazani o'chirish (tekshiruvdan keyin) ---
mysql --defaults-extra-file="$MYCNF" -e "DROP DATABASE IF EXISTS $TEST_DB" >/dev/null 2>&1
check "test bazasi o'chirildi" bash -c "! mysql --defaults-extra-file='$MYCNF' -N -e 'SHOW DATABASES' | grep -qx '$TEST_DB'"

echo
echo "Natija: $PASS o'tdi, $FAIL xato"
[ "$FAIL" -eq 0 ]
