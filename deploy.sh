#!/usr/bin/env bash
# deploy.sh: serverda loyihani o'rnatish va yangilash (qayta ishga tushirsa xavfsiz).
#
# Birinchi deploy (backend/.env yo'q): kerakli ma'lumotlarni so'raydi, .env ni o'zi yaratadi
#   (JWT_SECRET ni tasodifiy yaratadi), bazani yaratadi (schema + seed), paketlarni o'rnatadi, serverni ishga tushiradi.
# Keyingi deploy (.env bor): .env ga TEGMAYDI, paketlarni yangilaydi, yangi migratsiyalarni qo'llaydi, serverni qayta ishga tushiradi.
#
# Ishlatish:   ./deploy.sh                 (savollar bilan)
#              ./deploy.sh --yes           (savolsiz: qiymatlar muhit o'zgaruvchilaridan)
# Savolsiz rejim uchun muhit o'zgaruvchilari (faqat birinchi deploy):
#   DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME CORS_ORIGINS API_BASE APP_PORT
# Parollar ekranga chiqarilmaydi va buyruq argumentlariga yozilmaydi.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
ENV_FILE="$BACKEND/.env"
INTERACTIVE=1
[ "${1:-}" = "--yes" ] && INTERACTIVE=0

say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m  %s\n' "$*" >&2; }
die()  { printf '\033[1;31mXATO:\033[0m %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' o'rnatilmagan. $2"; }

# ask VAR "savol" "standart" [secret]: VAR allaqachon berilgan bo'lsa so'ramaydi
ask() {
    local var="$1" prompt="$2" default="${3:-}" secret="${4:-}" val
    if [ -n "${!var:-}" ]; then return; fi
    if [ "$INTERACTIVE" = 0 ]; then
        [ -n "$default" ] || die "$var berilmagan (--yes rejimida muhit o'zgaruvchisi kerak)"
        printf -v "$var" '%s' "$default"; return
    fi
    if [ -n "$secret" ]; then
        read -r -s -p "$prompt: " val; echo
    else
        read -r -p "$prompt${default:+ [$default]}: " val
    fi
    val="${val:-$default}"
    [ -n "$val" ] || die "$var bo'sh bo'lmasligi kerak"
    printf -v "$var" '%s' "$val"
}

# --- 1. Talablar ---
need node "Node.js 20+ o'rnating (https://nodejs.org)."
need npm "Node.js bilan birga o'rnatiladi."
need mysql "MySQL klientini o'rnating (masalan: sudo apt install mysql-client)."
need openssl "JWT_SECRET yaratish uchun kerak."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node 20+ kerak (hozir: $(node -v))."

# MySQL parolini vaqtinchalik (600) faylda saqlaymiz; chiqishda o'chiriladi
MYCNF=""
cleanup() { [ -n "$MYCNF" ] && rm -f "$MYCNF"; return 0; }
trap cleanup EXIT

write_mycnf() { # DB_HOST DB_PORT DB_USER DB_PASSWORD o'zgaruvchilaridan
    MYCNF="$(mktemp)"
    chmod 600 "$MYCNF"
    {
        echo "[client]"
        echo "host=$DB_HOST"
        echo "port=$DB_PORT"
        echo "user=$DB_USER"
        echo "password=\"$DB_PASSWORD\""
    } > "$MYCNF"
}

FIRST_DEPLOY=0
if [ ! -f "$ENV_FILE" ]; then
    FIRST_DEPLOY=1
    say "Birinchi deploy: backend/.env yaratiladi"
    ask DB_HOST "MySQL manzili" "localhost"
    ask DB_PORT "MySQL porti" "3306"
    ask DB_USER "MySQL foydalanuvchi" ""
    ask DB_PASSWORD "MySQL paroli (ko'rinmaydi)" "" secret
    ask DB_NAME "Baza nomi" "internet_dokon"
    ask CORS_ORIGINS "Frontend manzili (masalan https://dokon.uz)" ""
    ask API_BASE "Frontend uchun API manzili (bitta domen bo'lsa /api)" "/api"
    ask APP_PORT "Backend porti" "5000"
    # .env va my.cnf da muammo tug'diradigan belgilar: \ " ' # $ bo'sh joy, yangi qator
    case "$DB_PASSWORD" in
        *[\\\"\'\#\$\ ]*|*$'\n'*) die "Parolda \\ \" ' # \$ bo'sh joy yoki yangi qator bo'lmasligi kerak (.env uchun). Boshqa parol qo'ying." ;;
    esac

    write_mycnf
    say "MySQL ulanishini tekshirish"
    mysql --defaults-extra-file="$MYCNF" -e "SELECT 1" >/dev/null || die "MySQL ga ulanib bo'lmadi: ma'lumotlarni tekshiring"

    JWT_SECRET="$(openssl rand -hex 48)"
    ( umask 077
    {
        echo "PORT=$APP_PORT"
        echo "DB_HOST=$DB_HOST"
        echo "DB_PORT=$DB_PORT"
        echo "DB_USER=$DB_USER"
        echo "DB_PASSWORD=$DB_PASSWORD"
        echo "DB_NAME=$DB_NAME"
        echo "JWT_SECRET=$JWT_SECRET"
        echo "JWT_EXPIRES_IN=7d"
        echo "CORS_ORIGINS=$CORS_ORIGINS"
        echo "NODE_ENV=production"
        echo "TRUST_PROXY=1"
    } > "$ENV_FILE" )
    chmod 600 "$ENV_FILE"
    unset JWT_SECRET
    say "backend/.env yaratildi (ruxsat 600, qiymatlar ekranga chiqarilmadi)"
else
    say "backend/.env mavjud: tegilmaydi (birinchi deploy emas)"
    # Baza ma'lumotlari migratsiya uchun kerak: .env ni source qilmaymiz, faqat DB_* qatorlarini o'qiymiz
    for k in DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME PORT; do
        v="$(grep -E "^${k}=" "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '\r' || true)"
        v="${v#\"}"; v="${v%\"}"   # qo'lda yozilgan qo'shtirnoqlarni olib tashlaymiz
        printf -v "$k" '%s' "$v"
    done
    grep -q "^TRUST_PROXY=" "$ENV_FILE" || warn "TRUST_PROXY .env da yo'q: nginx ortida bo'lsangiz TRUST_PROXY=1 qo'shing (aks holda limitlar hammaga umumiy bo'ladi)"
    DB_HOST="${DB_HOST:-localhost}"; DB_PORT="${DB_PORT:-3306}"; APP_PORT="${PORT:-5000}"
    [ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || die ".env da DB_USER yoki DB_NAME yo'q"
    write_mycnf
fi

[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || die "Baza nomi faqat harf, raqam va _ bo'lishi mumkin"
MYSQL=(mysql --defaults-extra-file="$MYCNF")

# --- 2. Paketlar ---
say "npm paketlarini o'rnatish"
(cd "$BACKEND" && npm ci --omit=dev)

# --- 3. Baza ---
say "Baza holatini tekshirish"
mysql_q() { "${MYSQL[@]}" -N -e "$1"; }
# Xato bo'lsa to'xtaydi (mavjud bazani "bo'sh" deb o'ylab schema'ni qayta ishga tushirmaslik uchun)
HAS_USERS="$(mysql_q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME' AND table_name='users'")" \
    || die "Baza holatini o'qib bo'lmadi (MySQL xatosi)"

if [ "$HAS_USERS" = "0" ]; then
    say "Baza bo'sh: schema.sql va seed.sql qo'llanadi"
    # schema/seed ichidagi 'internet_dokon' nomi tanlangan baza nomiga almashtiriladi
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/schema.sql" | "${MYSQL[@]}"
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/seed.sql" | "${MYSQL[@]}"
    mysql_q "CREATE TABLE IF NOT EXISTS \`$DB_NAME\`.deploy_migrations (name VARCHAR(190) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
    # schema.sql allaqachon hamma migratsiyani o'z ichiga oladi: hammasini "qo'llangan" deb belgilaymiz
    for f in "$BACKEND"/sql/migration_*.sql; do
        [ -e "$f" ] && mysql_q "INSERT IGNORE INTO \`$DB_NAME\`.deploy_migrations (name) VALUES ('$(basename "$f")')"
    done
else
    say "Baza mavjud: yangi migratsiyalar qidirilmoqda"
    mysql_q "CREATE TABLE IF NOT EXISTS \`$DB_NAME\`.deploy_migrations (name VARCHAR(190) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
    # Faqat sanali (migration_20...) fayllar avtomatik qo'llanadi; eskilari (sotuvchi roli) qo'lda
    for f in "$BACKEND"/sql/migration_20*.sql; do
        [ -e "$f" ] || continue
        name="$(basename "$f")"
        done_cnt="$(mysql_q "SELECT COUNT(*) FROM \`$DB_NAME\`.deploy_migrations WHERE name='$name'")"
        if [ "$done_cnt" = "0" ]; then
            say "Migratsiya: $name"
            "${MYSQL[@]}" "$DB_NAME" < "$f"
            mysql_q "INSERT INTO \`$DB_NAME\`.deploy_migrations (name) VALUES ('$name')"
        fi
    done
fi

# --- 4. Frontend sozlamasi (faqat birinchi deploy) ---
if [ "$FIRST_DEPLOY" = 1 ]; then
    CONFIG_JS="$ROOT/frontend/js/config.js"
    say "frontend/js/config.js: API manzili = $API_BASE"
    safe_api="${API_BASE//\'/}"
    cat > "$CONFIG_JS" <<EOF
// Production backend manzili (deploy.sh yozgan)
window.DOKON_API_BASE = '$safe_api';
EOF
    warn "config.js o'zgardi. Agar bu repoga commit qilinmasligi kerak bo'lsa: git update-index --assume-unchanged frontend/js/config.js"
fi

# --- 5. Serverni ishga tushirish ---
say "Serverni ishga tushirish"
if command -v pm2 >/dev/null 2>&1; then
    if pm2 describe internet-dokon >/dev/null 2>&1; then
        pm2 reload internet-dokon --update-env
    else
        (cd "$BACKEND" && pm2 start server.js --name internet-dokon)
    fi
    pm2 save >/dev/null 2>&1 || true
else
    warn "pm2 topilmadi. Doimiy ishlashi uchun: npm i -g pm2 && ./deploy.sh  (yoki systemd xizmati yarating)."
    warn "Hozircha qo'lda: cd backend && node server.js"
fi

# --- 6. Tekshiruv ---
sleep 2
if command -v curl >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:${APP_PORT}/" >/dev/null 2>&1; then
    say "Backend javob beryapti: http://127.0.0.1:${APP_PORT}/"
else
    warn "Backend hali javob bermadi (pm2 ishlatilmagan bo'lishi mumkin). Loglar: pm2 logs internet-dokon"
fi

cat <<EOF

Tayyor. Qolgan qadamlar (qo'lda):
  1. HTTPS va /api ni backendga yo'naltirish (nginx/Caddy), batafsil: DEPLOY.md
  2. frontend/ papkasini statik hostingga qo'ying
  3. Admin foydalanuvchi: ro'yxatdan o'ting, so'ng bazada role='admin' qiling
EOF
