#!/usr/bin/env bash
# deploy.sh: internet_dokon ni serverda o'rnatish va yangilash. Qayta ishga tushirish xavfsiz (idempotent).
#
# Birinchi deploy (backend/.env yo'q): ma'lumotlarni so'raydi, .env ni yaratadi, bazani sozlaydi.
# Keyingi deploylar (.env bor):
#   - .env dagi MAVJUD qatorlarga tegmaydi; faqat yetishmayotgan kalitlarni oxiriga qo'shadi;
#   - baza bo'sh bo'lsa sxema yuklanadi, aks holda faqat yangi migratsiyalar qo'llanadi;
#   - systemd xizmatini (internet-dokon) yaratadi yoki yangilaydi va qayta ishga tushiradi;
#   - kunlik backup cron'ini bir marta qo'shadi.
# Nginx avtomatik o'zgartirilmaydi (server boshqa saytlarga ham xizmat qiladi): yo'l-yo'riq chiqariladi.
#
# Ishlatish:  ./deploy.sh          (savollar bilan)
#             ./deploy.sh --yes    (savolsiz; birinchi deployda muhit o'zgaruvchilari kerak)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
ENV_FILE="$BACKEND/.env"
CONFIG_JS="$ROOT/frontend/js/config.js"
SERVICE_NAME="internet-dokon"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
BACKUP_DIR="$HOME/backups/internet-dokon"
BACKUP_SCRIPT="$ROOT/scripts/backup-db.sh"
CRON_MARK="# internet-dokon-backup"
REQUIRED_NODE_MAJOR=22
INTERACTIVE=1
[ "${1:-}" = "--yes" ] && INTERACTIVE=0

say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m  %s\n' "$*" >&2; }
die()  { printf '\033[1;31mXATO:\033[0m %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' o'rnatilmagan. $2"; }

# ask VAR "savol" "standart" [secret]: VAR muhitda allaqachon berilgan bo'lsa so'ramaydi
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

# .env dan qiymat o'qiydi (faylni source qilmaymiz)
env_get() {
    local v
    v="$(grep -m1 -E "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d '\r')" || true
    v="${v#\"}"; v="${v%\"}"
    printf '%s' "$v"
}

# .env da kalit yo'q bo'lsa oxiriga qo'shadi; mavjud qiymatga TEGMAYDI
env_ensure() {
    grep -q -E "^$1=" "$ENV_FILE" && return 0
    if [ -s "$ENV_FILE" ] && [ -n "$(tail -c1 "$ENV_FILE")" ]; then echo >> "$ENV_FILE"; fi
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
    say ".env ga yangi kalit qo'shildi: $1"
}

# Port band bo'lsa 0 qaytaradi
port_busy() { ss -Htln "sport = :$1" 2>/dev/null | grep -q .; }

# Vaqtinchalik MySQL klient sozlamasi (parol buyruq argumentiga tushmaydi)
MYCNF=""
cleanup() { [ -n "$MYCNF" ] && rm -f "$MYCNF"; return 0; }
trap cleanup EXIT
write_mycnf() {
    rm -f "$MYCNF"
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

# --- 1. Talablar ---
need node "Node.js $REQUIRED_NODE_MAJOR o'rnating (masalan nvm bilan)."
need npm "Node.js bilan birga o'rnatiladi."
need mysql "sudo apt install mysql-client"
need mysqldump "sudo apt install mysql-client"
need openssl "sudo apt install openssl"
need curl "sudo apt install curl"
need ss "sudo apt install iproute2"
need systemctl "Bu server systemd bilan ishlashi kerak."
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
    need sudo "systemd xizmati uchun root huquqi kerak."
    SUDO="sudo"
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge "$REQUIRED_NODE_MAJOR" ] || die "Node $REQUIRED_NODE_MAJOR+ kerak (hozir: $(node -v))."

# --- 2. backend/.env ---
if [ ! -f "$ENV_FILE" ]; then
    say "Birinchi deploy: backend/.env yaratiladi"
    ask DB_HOST "MySQL manzili" "localhost"
    ask DB_PORT "MySQL porti" "3306"
    ask DB_USER "MySQL foydalanuvchi" ""
    ask DB_PASSWORD "MySQL paroli (ko'rinmaydi)" "" secret
    ask DB_NAME "Baza nomi" "internet_dokon"
    ask APP_DOMAIN "Sayt domeni" "sakuramori.uz"
    ask APP_PORT "Backend porti (faqat 127.0.0.1 da)" "5000"
    ask CORS_ORIGINS "Ruxsat etilgan frontend manzili" "https://$APP_DOMAIN"
    # .env va my.cnf da muammo tug'diradigan belgilar: \ " ' # $ bo'sh joy, yangi qator
    case "$DB_PASSWORD" in
        *[\\\"\'\#\$\ ]*|*$'\n'*) die "Parolda \\ \" ' # \$ bo'sh joy yoki yangi qator bo'lmasligi kerak (.env uchun)." ;;
    esac
    port_busy "$APP_PORT" && die "Port $APP_PORT band. 'sudo ss -tlnp' bilan tekshirib, boshqa port tanlang."

    write_mycnf
    say "MySQL ulanishini tekshirish"
    mysql --defaults-extra-file="$MYCNF" -e "SELECT 1" >/dev/null || die "MySQL ga ulanib bo'lmadi: ma'lumotlarni tekshiring"

    JWT_SECRET="$(openssl rand -hex 48)"
    ( umask 077
    {
        echo "PORT=$APP_PORT"
        echo "HOST=127.0.0.1"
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
    say "backend/.env mavjud: mavjud qiymatlarga tegilmaydi"
    [ "$(stat -c %a "$ENV_FILE")" = "600" ] || warn ".env ruxsati 600 emas. Tuzatish: chmod 600 backend/.env"
    for k in DB_HOST DB_USER DB_PASSWORD DB_NAME; do
        [ -n "$(env_get "$k")" ] || die "$k .env da yo'q yoki bo'sh. Qo'lda to'ldiring."
    done
    env_ensure DB_PORT 3306
    env_ensure PORT 5000
    env_ensure HOST 127.0.0.1
    env_ensure TRUST_PROXY 1
    env_ensure JWT_EXPIRES_IN 7d
    env_ensure NODE_ENV production
    if ! grep -q -E '^JWT_SECRET=' "$ENV_FILE"; then
        env_ensure JWT_SECRET "$(openssl rand -hex 48)"
    fi
    [ "$(env_get NODE_ENV)" = "production" ] || warn "NODE_ENV=production emas: server production xavfsizlik tekshiruvlarisiz ishlaydi."
    [ "$(env_get HOST)" = "127.0.0.1" ] || warn "HOST 127.0.0.1 emas: backend tashqi interfeysga ochiq bo'lishi mumkin."
    [ -n "$(env_get TRUST_PROXY)" ] || warn "TRUST_PROXY bo'sh: nginx ortida bo'lsangiz TRUST_PROXY=1 qo'ying (limitlar to'g'ri ishlashi uchun)."
    [ -n "$(env_get CORS_ORIGINS)" ] || die "CORS_ORIGINS bo'sh. .env ga frontend manzilini yozing, masalan: CORS_ORIGINS=https://sakuramori.uz"
    JWT_CURRENT="$(env_get JWT_SECRET)"
    [ "${#JWT_CURRENT}" -ge 32 ] || die "JWT_SECRET 32 belgidan qisqa. Uni qo'lda yangilang (eski tokenlar bekor bo'ladi)."
fi

DB_HOST="$(env_get DB_HOST)"
DB_PORT="$(env_get DB_PORT)"; DB_PORT="${DB_PORT:-3306}"
DB_USER="$(env_get DB_USER)"
DB_PASSWORD="$(env_get DB_PASSWORD)"
DB_NAME="$(env_get DB_NAME)"
APP_PORT="$(env_get PORT)"; APP_PORT="${APP_PORT:-5000}"
[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || die "Baza nomi faqat harf, raqam va _ bo'lishi mumkin"
[[ "$APP_PORT" =~ ^[0-9]+$ ]] || die "PORT raqam bo'lishi kerak"
write_mycnf
MYSQL=(mysql --defaults-extra-file="$MYCNF")
mysql_q() { "${MYSQL[@]}" -N -e "$1"; }

# --- 3. Paketlar ---
say "npm paketlarini o'rnatish"
(cd "$BACKEND" && npm ci --omit=dev)

# --- 4. Baza ---
say "Baza holatini tekshirish"
MIGRATIONS_TABLE_SQL="CREATE TABLE IF NOT EXISTS \`$DB_NAME\`.deploy_migrations (name VARCHAR(190) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
HAS_USERS="$(mysql_q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME' AND table_name='users'")" \
    || die "Baza holatini o'qib bo'lmadi (MySQL xatosi)"

mark_all_migrations_applied() {
    for f in "$BACKEND"/sql/migration_*.sql; do
        [ -e "$f" ] && mysql_q "INSERT IGNORE INTO \`$DB_NAME\`.deploy_migrations (name) VALUES ('$(basename "$f")')"
    done
    return 0
}

if [ "$HAS_USERS" = "0" ]; then
    say "Baza bo'sh: schema.sql va seed.sql qo'llanadi"
    # schema/seed ichidagi 'internet_dokon' nomi tanlangan baza nomiga almashtiriladi
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/schema.sql" | "${MYSQL[@]}"
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/seed.sql" | "${MYSQL[@]}"
    mysql_q "$MIGRATIONS_TABLE_SQL"
    # schema.sql allaqachon hamma migratsiyani o'z ichiga oladi: hammasini "qo'llangan" deb belgilaymiz
    mark_all_migrations_applied
else
    HAS_TRACKING="$(mysql_q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME' AND table_name='deploy_migrations'")"
    if [ "$HAS_TRACKING" = "0" ]; then
        warn "Baza birinchi marta shu skript bilan boshqarilmoqda: mavjud migratsiyalar qo'llangan deb belgilanadi."
        warn "Agar biror migratsiya qo'lda qo'llanmagan bo'lsa, uni hozir qo'lda qo'llang (sudo mysql $DB_NAME < fayl)."
        mysql_q "$MIGRATIONS_TABLE_SQL"
        mark_all_migrations_applied
    fi
    say "Yangi migratsiyalar qidirilmoqda"
    for f in "$BACKEND"/sql/migration_20*.sql; do
        [ -e "$f" ] || continue
        name="$(basename "$f")"
        done_cnt="$(mysql_q "SELECT COUNT(*) FROM \`$DB_NAME\`.deploy_migrations WHERE name='$name'")"
        if [ "$done_cnt" = "0" ]; then
            say "Migratsiya qo'llanmoqda: $name"
            "${MYSQL[@]}" "$DB_NAME" < "$f"
            mysql_q "INSERT INTO \`$DB_NAME\`.deploy_migrations (name) VALUES ('$name')"
        fi
    done
fi

# --- 5. Frontend API manzili (faqat hali sozlanmagan bo'lsa) ---
if grep -q "window.DOKON_API_BASE = ''" "$CONFIG_JS" 2>/dev/null; then
    API_BASE_VALUE="${API_BASE:-/api}"
    say "frontend/js/config.js: API manzili = $API_BASE_VALUE"
    safe_api="${API_BASE_VALUE//\'/}"
    cat > "$CONFIG_JS" <<EOF
// Production backend manzili (deploy.sh yozgan)
window.DOKON_API_BASE = '$safe_api';
EOF
    warn "config.js o'zgardi. Git'ga commit qilmaslik uchun: git update-index --assume-unchanged frontend/js/config.js"
fi

# --- 6. Servis (systemd) ---
say "systemd xizmati: $SERVICE_NAME"
# pm2 bilan eski ishga tushirilgan jarayon bo'lsa, u portni band qilmasligi uchun o'chiramiz
if command -v pm2 >/dev/null 2>&1 && pm2 describe "$SERVICE_NAME" >/dev/null 2>&1; then
    warn "pm2 dagi eski '$SERVICE_NAME' jarayoni o'chirildi (systemd bilan almashtirildi)"
    pm2 delete "$SERVICE_NAME" >/dev/null
    pm2 save >/dev/null 2>&1 || true
fi
if port_busy "$APP_PORT" && ! systemctl is-active --quiet "$SERVICE_NAME"; then
    die "Port $APP_PORT boshqa jarayon tomonidan band. 'sudo ss -tlnp | grep :$APP_PORT' bilan tekshiring."
fi

NODE_BIN="$(command -v node)"
UNIT_TMP="$(mktemp)"
cat > "$UNIT_TMP" <<EOF
[Unit]
Description=internet_dokon backend (Node.js)
After=network-online.target mysql.service mariadb.service
Wants=network-online.target

[Service]
Type=simple
User=$(id -un)
WorkingDirectory=$BACKEND
EnvironmentFile=$ENV_FILE
ExecStart=$NODE_BIN server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
if ! cmp -s "$UNIT_TMP" "$SERVICE_FILE" 2>/dev/null; then
    say "systemd unit yoziladi: $SERVICE_FILE"
    $SUDO install -m 644 "$UNIT_TMP" "$SERVICE_FILE"
    $SUDO systemctl daemon-reload
fi
rm -f "$UNIT_TMP"
$SUDO systemctl enable "$SERVICE_NAME" >/dev/null 2>&1 || true
$SUDO systemctl restart "$SERVICE_NAME"

# --- 7. Tekshiruv ---
say "Backend tekshirilmoqda: http://127.0.0.1:$APP_PORT/"
ok=0
for _ in $(seq 1 15); do
    if curl -fsS "http://127.0.0.1:$APP_PORT/" >/dev/null 2>&1; then ok=1; break; fi
    sleep 1
done
if [ "$ok" = 1 ]; then
    say "Backend javob beryapti"
else
    $SUDO journalctl -u "$SERVICE_NAME" -n 40 --no-pager || true
    die "Backend javob bermadi. Loglarni ko'ring: sudo journalctl -u $SERVICE_NAME -f"
fi

# --- 8. Kunlik backup (cron) ---
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
need crontab "sudo apt install cron"
CRON_LINE="30 3 * * * \"$BACKUP_SCRIPT\" >> \"$BACKUP_DIR/backup.log\" 2>&1 $CRON_MARK"
CURRENT_CRON="$(crontab -l 2>/dev/null || true)"
if printf '%s\n' "$CURRENT_CRON" | grep -qxF "$CRON_LINE"; then
    say "backup cron allaqachon o'rnatilgan"
else
    # faqat o'z qatorimizni almashtiramiz, boshqa cron qatorlariga tegmaymiz
    { printf '%s\n' "$CURRENT_CRON" | grep -vF "$CRON_MARK" | grep -v '^$' || true; echo "$CRON_LINE"; } | crontab -
    say "backup cron qo'shildi: har kuni 03:30 (saqlash: $BACKUP_DIR)"
fi
say "Birinchi backup tekshiruvi"
"$BACKUP_SCRIPT" || warn "Backup xatolik berdi. Qo'lda ko'ring: $BACKUP_SCRIPT"

# --- 9. Nginx va HTTPS (qo'lda) ---
cat <<EOF

============================================================
Backend tayyor: 127.0.0.1:$APP_PORT (faqat server ichida).
Tashqariga chiqarish uchun nginx kerak. Quyidagilarni qo'lda bajaring:

1) DNS: $APP_DOMAIN A yozuvi shu serverning IP'siga yo'naltirilgan bo'lsin.
   Tekshirish: getent hosts $APP_DOMAIN     (IP: hostname -I)

2) nginx bloki (boshqa saytlarga tegmasdan). /etc/nginx/sites-available/$APP_DOMAIN fayli:

server {
    listen 80;
    server_name $APP_DOMAIN;
    root $ROOT/frontend;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        client_max_body_size 200k;
    }

    location / {
        try_files \$uri \$uri/ =404;
    }
}

   Yoqish:  sudo ln -s /etc/nginx/sites-available/$APP_DOMAIN /etc/nginx/sites-enabled/
            sudo nginx -t && sudo systemctl reload nginx

3) HTTPS (sertifikat): sudo apt install certbot python3-certbot-nginx
                      sudo certbot --nginx -d $APP_DOMAIN

4) Frontend fayllari nginx uchun ochiq bo'lsin: namei -m $ROOT/frontend/index.html
   (katalog yo'llari 755 bo'lishi kerak, aks holda 403 chiqadi)

5) Sertifikatdan keyin tekshiring: https://$APP_DOMAIN va https://$APP_DOMAIN/api/products
   CORS_ORIGINS da https://$APP_DOMAIN bo'lishi shart (hozir: $(env_get CORS_ORIGINS)).
   Sertifikatdan oldin HTTP orqali sinasangiz, CORS_ORIGINS ga http://$APP_DOMAIN ni vergul bilan qo'shing.

Keyingi deploy: ./deploy.sh (mavjud .env va baza ma'lumotlariga tegmaydi).
Loglar: sudo journalctl -u $SERVICE_NAME -f
Backup: $BACKUP_DIR
============================================================
EOF
