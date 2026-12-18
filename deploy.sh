#!/usr/bin/env bash
# deploy.sh: internet_dokon ni serverda o'rnatish va yangilash. Qayta ishga tushirish xavfsiz (idempotent).
#
# Birinchi deploy (backend/.env yo'q): ma'lumotlarni so'raydi, .env ni yaratadi, bazani sozlaydi.
# Keyingi deploylar (.env bor):
#   - .env dagi MAVJUD qatorlarga tegmaydi; faqat yetishmayotgan kalitlarni oxiriga qo'shadi;
#   - baza bo'sh bo'lsa sxema yuklanadi, aks holda faqat yangi migratsiyalar qo'llanadi;
#   - systemd xizmatini (internet-dokon) yaratadi yoki yangilaydi va qayta ishga tushiradi;
#   - kunlik backup cron'ini bir marta qo'shadi.
#
# Ishlatish:
#   ./deploy.sh                 savollar bilan
#   ./deploy.sh --yes           savolsiz (birinchi deployda muhit o'zgaruvchilari kerak)
#   ./deploy.sh --nginx         nginx blokini /etc/nginx ga o'zi ulaydi (deploy/nginx/sakuramori.uz.conf shablonidan)
#   ./deploy.sh --local-test    lokal sinov: systemd --user, root talab qilinmaydi; crontab va unit
#                               o'zgarishdan oldingi holatiga skript oxirida qaytariladi. pm2 va nginx'ga tegilmaydi.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
ENV_FILE="$BACKEND/.env"
CONFIG_JS="$ROOT/frontend/js/config.js"
APP_NAME="internet-dokon"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/internet-dokon}"
BACKUP_SCRIPT="$ROOT/scripts/backup-db.sh"
NGINX_TEMPLATE="$ROOT/deploy/nginx/sakuramori.uz.conf"
# nginx root: standart repo/frontend. Tavsiya: FRONTEND_DIR=/var/www/sakuramori (scripts/publish-frontend.sh nashr qiladi,
# shunda nginx foydalanuvchining uy papkasiga kirishi shart emas).
if [ -z "${FRONTEND_DIR:-}" ]; then
    if [ -d /var/www/sakuramori ]; then FRONTEND_DIR=/var/www/sakuramori; else FRONTEND_DIR="$ROOT/frontend"; fi
fi
CRON_MARK="# internet-dokon-backup"
REQUIRED_NODE_MAJOR=22

INTERACTIVE=1
LOCAL_TEST=0
NGINX_AUTO=0
ROLLBACK=0
RESTORE_DB=0
NO_PULL=0
NO_FRONTEND=0
STATE_FILE="$BACKUP_DIR/.deploy-state"

usage() {
    cat <<'USAGE'
deploy.sh: internet-dokon ni serverda o'rnatish, yangilash va orqaga qaytarish.

Ishlatish: ./deploy.sh [parametrlar]

  (parametrsiz)     To'liq yangilash, har qadam oldingisi muvaffaqiyatli bo'lsagina bajariladi:
                    git pull -> DB zaxirasi -> paketlar -> migratsiyalar -> qayta ishga tushirish -> tekshiruv -> frontend nashri.
                    Zaxira migratsiyadan OLDIN olinadi; olinmasa deploy to'xtaydi.
  --no-pull         git pull qilmaydi (kod allaqachon yangilangan).
  --no-frontend     Frontend nashrini (publish-frontend.sh) o'tkazib yuboradi.
  --yes             Savolsiz (birinchi deployda kerakli muhit o'zgaruvchilari berilishi shart).
  --nginx           nginx blokini /etc/nginx ga ulaydi (mavjud farqli faylni bosib yozmaydi).
  --local-test      Lokal sinov (systemd --user, root kerak emas, crontab/unit oxirida qaytariladi).
  --rollback        Orqaga qaytarish: kodni oldingi deploy commit'iga qaytaradi, orders.phone/address ga
                    vaqtincha standart '-' qo'yadi (eski kod buyurtma qabul qila olishi uchun), servisni
                    qayta ishga tushiradi. Ma'lumotlar saqlanadi (yangi ustunlar qoladi).
                    Commit holati: deploy oxirida yoziladigan fayl (BACKUP_DIR/.deploy-state);
                    u yo'q bo'lsa: ROLLBACK_COMMIT=<sha> ./deploy.sh --rollback
  --restore-db      Faqat --rollback bilan: bazani oxirgi deploy oldidagi zaxiradan TO'LIQ tiklaydi.
                    OGOHLANTIRISH: zaxiradan keyingi buyurtmalar/foydalanuvchilar yo'qoladi.
  -h, --help        Shu yordamni ko'rsatadi.

Muhit: BACKUP_DIR (standart ~/backups/internet-dokon), FRONTEND_DIR, ROLLBACK_COMMIT.
  FRONTEND_DIR faqat /var/www/sakuramori yoki repo/frontend; boshqasi faqat ALLOW_FRONTEND_DIR=<aynan shu yo'l> bilan
                    (u holda frontend avtomatik nashr qilinmaydi).
  ALLOW_UPLOAD_DIR=<yo'l>  .env dagi UPLOAD_DIR standart (/var/lib/dokon/uploads) bo'lmasa, aynan shu yo'lning tasdig'i.
Rollbackdan keyin frontend ham eski bo'lishi kerak bo'lsa: ./scripts/publish-frontend.sh
Oldinga qaytish: git checkout <asosiy branch> && ./deploy.sh
USAGE
}

for arg in "$@"; do
    case "$arg" in
        --yes) INTERACTIVE=0 ;;
        --local-test) LOCAL_TEST=1 ;;
        --nginx) NGINX_AUTO=1 ;;
        --rollback) ROLLBACK=1 ;;
        --no-pull) NO_PULL=1 ;;
        --no-frontend) NO_FRONTEND=1 ;;
        --restore-db) RESTORE_DB=1 ;;
        -h|--help) usage; exit 0 ;;
        *) printf 'Noma'\''lum parametr: %s\n\n' "$arg" >&2; usage >&2; exit 1 ;;
    esac
done
[ "$RESTORE_DB" = 0 ] || [ "$ROLLBACK" = 1 ] || { echo "XATO: --restore-db faqat --rollback bilan ishlatiladi." >&2; exit 1; }

# root bilan ishga tushirish TAQIQLANGAN (istisno yo'q): backend xizmati, git fayllari, .env va zaxiralar root
# egaligiga o'tib qoladi. Oddiy foydalanuvchi bilan ishga tushiring; kerakli joyda skript sudo ni o'zi chaqiradi.
# git pull dan OLDIN tekshiriladi, aks holda repo fayllari root nomidan yozilib qolardi.
if [ "$(id -u)" -eq 0 ]; then
    echo "XATO: deploy.sh ni root (yoki sudo) bilan ishga tushirmang. Oddiy foydalanuvchi bilan: ./deploy.sh" >&2
    exit 1
fi

# --- 0. git pull (faqat fast-forward). Skript o'zi o'zgarishi mumkin, shuning uchun yangilangach o'zini qayta ishga tushiradi ---
if [ "$ROLLBACK" = 0 ] && [ "$NO_PULL" = 0 ] && [ -z "${DEPLOY_PULLED:-}" ] && [ -d "$ROOT/.git" ]; then
    printf '==> git pull (--ff-only)\n'
    if ! git -C "$ROOT" pull --ff-only; then
        echo "XATO: git pull muvaffaqiyatsiz (lokal o'zgarishlar yoki shoxlar ajralgan). Deploy to'xtatildi, hech narsa o'zgarmadi." >&2
        exit 1
    fi
    export DEPLOY_PULLED=1
    exec bash "$ROOT/deploy.sh" "$@"
fi

say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m  %s\n' "$*" >&2; }
die()  { printf '\033[1;31mXATO:\033[0m %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' o'rnatilmagan. $2"; }

# FRONTEND_DIR ruxsat ro'yxati: nginx root shu yerga qaratiladi va publish-frontend.sh u yerga --delete bilan yozadi.
# Ruxsat: /var/www/sakuramori yoki repo ichidagi frontend. Boshqa yo'l faqat ALLOW_FRONTEND_DIR=<aynan shu yo'l> bilan.
validate_frontend_dir() {
    [[ "$FRONTEND_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] && [[ "$FRONTEND_DIR" != *..* ]] \
        || die "FRONTEND_DIR noto'g'ri: '$FRONTEND_DIR' (mutlaq yo'l; faqat harf, raqam, . _ / -; '..' bo'lmasin)"
    case "$FRONTEND_DIR" in
        /var/www/sakuramori|"$ROOT/frontend") return 0 ;;
    esac
    [ "${ALLOW_FRONTEND_DIR:-}" = "$FRONTEND_DIR" ] \
        || die "FRONTEND_DIR ruxsat etilmagan: $FRONTEND_DIR (ruxsat: /var/www/sakuramori yoki $ROOT/frontend). Aniq kerak bo'lsa: ALLOW_FRONTEND_DIR=$FRONTEND_DIR"
    warn "FRONTEND_DIR standart emas (ALLOW_FRONTEND_DIR bilan tasdiqlangan): $FRONTEND_DIR"
}
FRONTEND_DIR="${FRONTEND_DIR%/}"
validate_frontend_dir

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

ask_yn() { # ask_yn "savol": y/ha bo'lsa 0 qaytaradi
    local a
    read -r -p "$1 [y/N]: " a
    [[ "$a" =~ ^[YyHh]$ ]]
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

# systemd boshqaruvi: local-test'da user xizmati, aks holda tizim xizmati (root kerak)
sctl() {
    if [ "$LOCAL_TEST" = 1 ]; then systemctl --user "$@"; else $SUDO systemctl "$@"; fi
}

# Vaqtinchalik MySQL klient sozlamasi (parol buyruq argumentiga tushmaydi)
MYCNF=""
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

# --- local-test: o'zgarishdan oldingi holatni saqlash va qaytarish ---
SNAP_DIR=""
SERVICE_FILE=""
snapshot_system() {
    SNAP_DIR="$(mktemp -d)"
    if crontab -l >/dev/null 2>&1; then crontab -l > "$SNAP_DIR/crontab"; else : > "$SNAP_DIR/crontab.none"; fi
    if [ -f "$SERVICE_FILE" ]; then cp "$SERVICE_FILE" "$SNAP_DIR/unit"; else : > "$SNAP_DIR/unit.none"; fi
}
restore_system() {
    [ -n "$SNAP_DIR" ] || return 0
    say "Local test: crontab va systemd unit oldingi holatiga qaytarilmoqda"
    if [ -f "$SNAP_DIR/crontab.none" ]; then crontab -r >/dev/null 2>&1 || true; else crontab "$SNAP_DIR/crontab"; fi
    systemctl --user disable --now "$APP_NAME" >/dev/null 2>&1 || true
    if [ -f "$SNAP_DIR/unit" ]; then cp "$SNAP_DIR/unit" "$SERVICE_FILE"; else rm -f "$SERVICE_FILE"; fi
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    rm -rf "$SNAP_DIR"
    SNAP_DIR=""
}
cleanup() {
    [ -n "$MYCNF" ] && rm -f "$MYCNF"
    if [ "$LOCAL_TEST" = 1 ]; then restore_system; fi
    return 0
}
trap cleanup EXIT

# --- 1. Talablar ---
need node "Node.js $REQUIRED_NODE_MAJOR o'rnating (masalan nvm bilan)."
need npm "Node.js bilan birga o'rnatiladi."
need mysql "sudo apt install mysql-client"
need mysqldump "sudo apt install mysql-client"
need openssl "sudo apt install openssl"
need curl "sudo apt install curl"
need ss "sudo apt install iproute2"
need crontab "sudo apt install cron"
need systemctl "Bu server systemd bilan ishlashi kerak."
SUDO=""
if [ "$LOCAL_TEST" = 0 ] && [ "$(id -u)" -ne 0 ]; then
    need sudo "systemd xizmati uchun root huquqi kerak."
    SUDO="sudo"
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge "$REQUIRED_NODE_MAJOR" ] || die "Node $REQUIRED_NODE_MAJOR+ kerak (hozir: $(node -v))."

if [ "$LOCAL_TEST" = 1 ]; then
    SERVICE_FILE="$HOME/.config/systemd/user/$APP_NAME.service"
    WANTED_BY="default.target"
    warn "LOCAL TEST rejimi: systemd --user, crontab va unit skript oxirida qaytariladi."
else
    SERVICE_FILE="/etc/systemd/system/$APP_NAME.service"
    WANTED_BY="multi-user.target"
fi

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
    if [ "$(stat -c %a "$ENV_FILE")" != "600" ]; then
        chmod 600 "$ENV_FILE"
        warn ".env ruxsati 600 emas edi: 600 ga tuzatildi (parol va JWT_SECRET faqat egasiga ko'rinadi)."
    fi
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
# Qayta deployda APP_DOMAIN so'ralmaydi: .env, so'ng CORS_ORIGINS xostidan, oxirida standart
if [ -z "${APP_DOMAIN:-}" ]; then
    APP_DOMAIN="$(env_get APP_DOMAIN)"
    if [ -z "$APP_DOMAIN" ]; then
        APP_DOMAIN="$(env_get CORS_ORIGINS | cut -d, -f1 | sed -E 's#^https?://##; s#[:/].*$##')"
    fi
    APP_DOMAIN="${APP_DOMAIN:-sakuramori.uz}"
fi
[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || die "Baza nomi faqat harf, raqam va _ bo'lishi mumkin"
[[ "$APP_PORT" =~ ^[0-9]+$ ]] || die "PORT raqam bo'lishi kerak"
write_mycnf
MYSQL=(mysql --defaults-extra-file="$MYCNF")
mysql_q() { "${MYSQL[@]}" -N -e "$1"; }

# --- 2b. Rasmlar papkasi (UPLOAD_DIR). Faqat server rejimida; mavjud fayllarga tegilmaydi ---
# Bu yerda sudo bilan mkdir/chown/chmod qilinadi, shuning uchun yo'l QAT'IY tekshiriladi (UPLOAD_DIR=/etc kabi
# xato yoki symlink orqali tizim papkasining egasi almashib ketmasin).
# >>> upload-dir funksiyalari (alohida sinov shu ikki marker orasini o'qiydi; markerlarni o'zgartirmang)
UP_DEFAULT="/var/lib/dokon/uploads"   # standart (va yagona tasdiqsiz ruxsat etilgan) yo'l
UP_ROOT_OWNER="root"                  # ota papka egasi (muhitdan o'qilmaydi)

# upload_dir_check YO'L: faqat matnni tekshiradi (diskka tegmaydi). Ruxsat bo'lsa 0, aks holda sababini stderr ga yozadi.
upload_dir_check() {
    local p="$1"
    if ! [[ "$p" =~ ^/[A-Za-z0-9._/-]+$ ]]; then
        echo "UPLOAD_DIR mutlaq yo'l bo'lishi va faqat harf, raqam, . _ / - dan iborat bo'lishi kerak: '$p'" >&2; return 1
    fi
    case "$p" in
        */|*//*|*/.*) echo "UPLOAD_DIR da '//', oxirida '/' yoki nuqta bilan boshlanadigan qism ('.', '..', '.ssh') bo'lmasin: $p" >&2; return 1 ;;
    esac
    [ "$p" = "$UP_DEFAULT" ] && return 0
    # Standartdan boshqa yo'l: faqat aynan shu yo'lning aniq tasdig'i bilan
    if [ "${ALLOW_UPLOAD_DIR:-}" != "$p" ]; then
        echo "UPLOAD_DIR standart emas: $p (standart: $UP_DEFAULT)." >&2
        echo "      Ishonchingiz komil bo'lsa, aynan shu yo'lni tasdiqlang: ALLOW_UPLOAD_DIR=$p ./deploy.sh" >&2
        return 1
    fi
    # Tasdiq bilan ham: tizim papkalari va ularning ichi rad etiladi
    local d
    for d in /bin /boot /dev /etc /lib /lib32 /lib64 /libx32 /proc /root /run /sbin /snap /sys /usr /tmp \
             /var/log /var/spool /var/cache /var/backups /var/mail /var/www /var/tmp; do
        case "$p" in
            "$d"|"$d"/*) echo "UPLOAD_DIR tizim papkasi yoki uning ichida bo'lishi mumkin emas: $p ($d)" >&2; return 1 ;;
        esac
    done
    # Kamida 3 qism (masalan /srv/dokon/uploads): /, /var, /var/lib, /home, /opt, /srv, /home/<user>, /opt/<x> rad etiladi
    if [ "$(printf '%s' "$p" | tr -cd '/' | wc -c)" -lt 3 ]; then
        echo "UPLOAD_DIR juda yuqori daraja (kamida 3 qism kerak, masalan /srv/dokon/uploads): $p" >&2; return 1
    fi
    # /var/lib/<xizmat> (masalan /var/lib/mysql) boshqa xizmatlarniki: faqat /var/lib/<x>/<y> va chuqurroq
    case "$p" in
        /var/lib/*/*) ;;
        /var/lib/*) echo "UPLOAD_DIR /var/lib/<xizmat> bo'lishi mumkin emas (boshqa xizmatlarniki): $p" >&2; return 1 ;;
    esac
    return 0
}

# upload_dir_no_symlinks YO'L: yo'lning birorta qismi (mavjud bo'lsa) symlink bo'lsa 1 qaytaradi
upload_dir_no_symlinks() {
    local p="$1" cur="" part
    local -a parts
    IFS=/ read -r -a parts <<< "${p#/}"
    for part in "${parts[@]}"; do
        cur="$cur/$part"
        if $SUDO test -L "$cur"; then
            echo "UPLOAD_DIR yo'lida symlink bor: $cur (xavfsizlik uchun to'xtatildi; haqiqiy papka bo'lsin)" >&2; return 1
        fi
    done
    return 0
}

# upload_dir_prepare YO'L EGA GURUH: papkani xavfsiz tayyorlaydi. Guruh faqat papka YANGI yaratilganda qo'yiladi:
# mavjud papkada guruh www-data (setgid usuli, DEPLOY.md) bo'lishi mumkin, uni qayta yozsak nginx rasmlarni o'qiy olmaydi.
upload_dir_prepare() {
    local p="$1" owner="$2" group="$3" parent st mode cur_owner created=0
    upload_dir_check "$p" || return 1
    upload_dir_no_symlinks "$p" || return 1
    parent="$(dirname "$p")"
    if [ "$p" = "$UP_DEFAULT" ]; then
        # Ota papka (/var/lib/dokon) faqat root'niki, 711: boshqa hech kim ichida nom almashtira yoki symlink qo'ya
        # olmaydi; backend va nginx ichiga kira oladi (x), lekin ro'yxatni ko'ra olmaydi.
        $SUDO install -d -o "$UP_ROOT_OWNER" -g "$UP_ROOT_OWNER" -m 711 "$parent" || return 1
    else
        $SUDO mkdir -p "$parent" || return 1
    fi
    upload_dir_no_symlinks "$p" || return 1
    # Ota papka root'niki va guruh/boshqalar yoza olmasligi shart (aks holda tekshiruvdan keyin papkani almashtirish mumkin)
    st="$($SUDO stat -c '%U %a' "$parent")" || return 1
    mode="${st#* }"
    if [ "${st%% *}" != "$UP_ROOT_OWNER" ] || (( 8#$mode & 8#022 )); then
        echo "Ota papka $parent egasi $UP_ROOT_OWNER emas yoki boshqalar yoza oladi ($st). Qo'lda tuzating (DEPLOY.md)." >&2
        return 1
    fi
    if ! $SUDO test -e "$p"; then
        $SUDO mkdir "$p" || return 1
        created=1
    elif [ "$p" != "$UP_DEFAULT" ]; then
        # Standart bo'lmagan MAVJUD papka boshqa birovniki bo'lsa egasini o'zgartirmaymiz (masalan boshqa xizmat papkasi)
        cur_owner="$($SUDO stat -c '%U' "$p")" || return 1
        if [ "$cur_owner" != "$owner" ]; then
            echo "$p allaqachon bor va egasi $cur_owner ($owner emas). Egasini o'zgartirmadim: qo'lda tekshiring." >&2
            return 1
        fi
    fi
    # stat symlink ortidan bormaydi: aynan haqiqiy papka bo'lishi shart. %f = fayl turi va ruxsat (hex), tilga
    # bog'liq emas (%F esa server tiliga qarab "directory"/"каталог" chiqaradi). 0170000 = tur bitlari, 0040000 = papka.
    st="$($SUDO stat -c '%f' "$p")" || return 1
    if ! [[ "$st" =~ ^[0-9a-f]+$ ]] || (( (16#$st & 8#170000) != 8#040000 )); then
        echo "$p haqiqiy papka emas (symlink, fayl yoki boshqa tur). To'xtatildi." >&2; return 1
    fi
    # chown -h: symlink bo'lsa ham ortidan bormaydi; faqat papkaning o'ziga (rekursiv emas).
    # chmod 750: egasi va guruh; mavjud setgid bitini saqlaydi (GNU chmod papkada 4 xonali bo'lmagan sonda saqlaydi).
    if [ "$created" = 1 ]; then
        $SUDO chown -h "$owner:$group" "$p" || return 1
    else
        $SUDO chown -h "$owner" "$p" || return 1
    fi
    $SUDO chmod 750 "$p" || return 1
    return 0
}
# <<< upload-dir funksiyalari

if [ "$LOCAL_TEST" = 0 ]; then
    env_ensure UPLOAD_DIR "$UP_DEFAULT"
    UPLOAD_DIR_PATH="$(env_get UPLOAD_DIR)"; UPLOAD_DIR_PATH="${UPLOAD_DIR_PATH:-$UP_DEFAULT}"
    upload_dir_prepare "$UPLOAD_DIR_PATH" "$(id -un)" "$(id -gn)" \
        || die "Rasmlar papkasi tayyorlanmadi: $UPLOAD_DIR_PATH (yuqoridagi sababni o'qing; hech narsa o'zgartirilmadi yoki faqat papka yaratildi)."
    say "Rasmlar papkasi: $UPLOAD_DIR_PATH (nginx o'qishi uchun DEPLOY.md dagi setgid yoki ACL buyrug'ini bir marta bajaring)"
fi

# --- ROLLBACK (--rollback): kodni oldingi deploy commit'iga qaytarish ---
state_get() { grep -m1 -E "^$1=" "$STATE_FILE" 2>/dev/null | cut -d= -f2- || true; }

health_wait() {
    local ok=0
    for _ in $(seq 1 15); do
        if curl -fsS "http://127.0.0.1:$APP_PORT/" >/dev/null 2>&1; then ok=1; break; fi
        sleep 1
    done
    [ "$ok" = 1 ]
}

do_rollback() {
    local target current dirty ans dump
    target="${ROLLBACK_COMMIT:-$(state_get PREV_COMMIT)}"
    [ -n "$target" ] || die "Qaytiladigan commit noma'lum. Ko'rsating: ROLLBACK_COMMIT=<sha> ./deploy.sh --rollback"
    git -C "$ROOT" rev-parse --verify --quiet "$target^{commit}" >/dev/null || die "Commit topilmadi: $target (git fetch qiling)"
    dirty="$(git -C "$ROOT" status --porcelain --untracked-files=no)"
    [ -z "$dirty" ] || die "Repoda saqlanmagan o'zgarishlar bor (git status). Avval ularni commit/stash qiling."
    current="$(git -C "$ROOT" rev-parse --short HEAD)"
    dump=""
    if [ "$RESTORE_DB" = 1 ]; then
        dump="$(state_get PRE_BACKUP)"
        [ -n "$dump" ] && [ -s "$dump" ] || die "Tiklash uchun zaxira fayli topilmadi ($STATE_FILE: PRE_BACKUP)."
    fi
    say "Rollback: $current -> $(git -C "$ROOT" rev-parse --short "$target")"
    [ -z "$dump" ] || warn "BAZA zaxiradan TIKLANADI ($dump): undan keyingi ma'lumotlar YO'QOLADI."
    if [ "$INTERACTIVE" = 1 ]; then
        read -r -p "Davom etamizmi? [y/N] " ans
        [ "$ans" = "y" ] || [ "$ans" = "Y" ] || die "Bekor qilindi."
    fi

    say "Rollback oldidan joriy holat zaxiralanmoqda (rollbackning o'zini ham qaytarish mumkin bo'lsin)"
    mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
    BACKUP_PLAINTEXT=1 BACKUP_DIR="$BACKUP_DIR" "$BACKUP_SCRIPT" || die "Zaxira olinmadi: rollback to'xtatildi."

    # Avval kodni almashtiramiz: bu qadam xato bersa servis va baza o'zgarmay qoladi
    git -C "$ROOT" checkout --quiet "$target" || die "git checkout muvaffaqiyatsiz: hech narsa o'zgarmadi."
    sctl stop "$APP_NAME" || true
    if [ -n "$dump" ]; then
        say "Baza tiklanmoqda"
        gunzip -c "$dump" | "${MYSQL[@]}" "$DB_NAME"
    else
        # Eski kod orders ga phone/address yozmaydi: ustunlarga vaqtincha standart qiymat
        local cols
        cols="$(mysql_q "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='$DB_NAME' AND table_name='orders' AND column_name IN ('phone','address')")"
        if [ "$cols" = "2" ]; then
            mysql_q "ALTER TABLE \`$DB_NAME\`.orders ALTER COLUMN phone SET DEFAULT '-', ALTER COLUMN address SET DEFAULT '-'"
            say "orders.phone/address ga standart '-' qo'yildi"
        fi
    fi
    (cd "$BACKEND" && npm ci --omit=dev --ignore-scripts) || { warn "npm ci xato berdi; servis ishga tushirilmoqda urinib ko'riladi"; }
    sctl start "$APP_NAME"
    if health_wait; then say "Backend javob beryapti (rollback tugadi)"; else
        sctl status "$APP_NAME" --no-pager -n 20 || true
        die "Rollbackdan keyin backend javob bermadi. Loglar: journalctl -u $APP_NAME -n 50"
    fi
    printf 'DEPLOYED_COMMIT=%s\nPREV_COMMIT=\nPRE_BACKUP=%s\nTIME=%s\n' \
        "$(git -C "$ROOT" rev-parse HEAD)" "${dump:-}" "$(date '+%F %T')" > "$STATE_FILE"
    warn "Git hozir 'detached HEAD' holatida. Frontend ham qaytarilsin: ./scripts/publish-frontend.sh"
    warn "Oldinga qaytish: git checkout <branch> && ./deploy.sh"
}
# DIQQAT: do_rollback git checkout qiladi (deploy.sh fayli o'zgaradi). Bash skriptni o'qib bo'lgach ham
# davom etmasligi uchun chaqiruv va exit BIR qatorda turishi shart.
if [ "$ROLLBACK" = 1 ]; then do_rollback; exit 0; fi

# --- 3. Paketlar ---
say "npm paketlarini o'rnatish"
# --ignore-scripts: paketlarning preinstall/postinstall skriptlari ishga tushmaydi (zararli paket server'da kod
# bajara olmasin). Hozirgi production paketlarida install skripti yo'q (faqat dev'dagi fsevents, u o'rnatilmaydi).
(cd "$BACKEND" && npm ci --omit=dev --ignore-scripts)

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

PREV_DEPLOYED="$(state_get DEPLOYED_COMMIT)"
# Xuddi shu commit qayta deploy qilinsa, oldingi (haqiqiy) rollback nishoni saqlanib qoladi
if [ "$PREV_DEPLOYED" = "$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)" ]; then PREV_DEPLOYED="$(state_get PREV_COMMIT)"; fi
if [ "$HAS_USERS" = "0" ]; then
    say "Baza bo'sh: schema.sql va seed.sql qo'llanadi"
    # schema/seed ichidagi 'internet_dokon' nomi tanlangan baza nomiga almashtiriladi
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/schema.sql" | "${MYSQL[@]}"
    sed "s/internet_dokon/$DB_NAME/g" "$BACKEND/sql/seed.sql" | "${MYSQL[@]}"
    mysql_q "$MIGRATIONS_TABLE_SQL"
    # schema.sql allaqachon hamma migratsiyani o'z ichiga oladi: hammasini "qo'llangan" deb belgilaymiz
    mark_all_migrations_applied
else
    if [ "$ROLLBACK" = 0 ]; then
        # Migratsiyadan OLDIN zaxira: olinmasa deploy to'xtaydi (set -e emas, aniq tekshiruv)
        say "Deploy oldidan zaxira olinmoqda"
        mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
        # BACKUP_PLAINTEXT=1: --rollback --restore-db bu faylni serverda (maxfiy age kalitisiz) tiklashi kerak
        BACKUP_PLAINTEXT=1 BACKUP_DIR="$BACKUP_DIR" "$BACKUP_SCRIPT" || die "Zaxira olinmadi: deploy to'xtatildi (baza o'zgartirilmadi)."
        PRE_BACKUP="$(ls -t "$BACKUP_DIR"/"$DB_NAME"-*.sql.gz 2>/dev/null | head -1)"
        [ -n "$PRE_BACKUP" ] && [ -s "$PRE_BACKUP" ] || die "Zaxira fayli topilmadi: deploy to'xtatildi."
        say "Zaxira: $PRE_BACKUP"
    fi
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

# --- 5. Frontend API manzili (repodagi config.js o'zi tanlaydi; faqat API_BASE berilsa yoki eski bo'sh qiymat turgan bo'lsa yoziladi) ---
if [ -n "${API_BASE:-}" ] || grep -q "window.DOKON_API_BASE = ''" "$CONFIG_JS" 2>/dev/null; then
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
say "systemd xizmati: $APP_NAME"
[ "$LOCAL_TEST" = 1 ] && snapshot_system
# pm2 bilan eski ishga tushirilgan jarayon bo'lsa, u portni band qilmasligi uchun o'chiramiz (faqat server uchun)
if [ "$LOCAL_TEST" = 0 ] && command -v pm2 >/dev/null 2>&1 && pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    warn "pm2 dagi eski '$APP_NAME' jarayoni o'chirildi (systemd bilan almashtirildi)"
    pm2 delete "$APP_NAME" >/dev/null
    pm2 save >/dev/null 2>&1 || true
fi
if port_busy "$APP_PORT" && ! sctl is-active --quiet "$APP_NAME"; then
    die "Port $APP_PORT boshqa jarayon tomonidan band. 'sudo ss -tlnp | grep :$APP_PORT' bilan tekshiring."
fi

NODE_BIN="$(command -v node)"
UNIT_TMP="$(mktemp)"
{
    echo "[Unit]"
    echo "Description=internet_dokon backend (Node.js)"
    echo "After=network-online.target mysql.service mariadb.service"
    echo "Wants=network-online.target"
    echo
    echo "[Service]"
    echo "Type=simple"
    [ "$LOCAL_TEST" = 1 ] || echo "User=$(id -un)"
    echo "WorkingDirectory=$BACKEND"
    echo "EnvironmentFile=$ENV_FILE"
    echo "ExecStart=$NODE_BIN server.js"
    echo "Restart=on-failure"
    echo "RestartSec=5"
    echo "NoNewPrivileges=true"
    echo
    echo "[Install]"
    echo "WantedBy=$WANTED_BY"
} > "$UNIT_TMP"
if ! cmp -s "$UNIT_TMP" "$SERVICE_FILE" 2>/dev/null; then
    say "systemd unit yoziladi: $SERVICE_FILE"
    mkdir -p "$(dirname "$SERVICE_FILE")"
    if [ "$LOCAL_TEST" = 1 ]; then
        install -m 644 "$UNIT_TMP" "$SERVICE_FILE"
    else
        $SUDO install -m 644 "$UNIT_TMP" "$SERVICE_FILE"
    fi
    sctl daemon-reload
fi
rm -f "$UNIT_TMP"
sctl enable "$APP_NAME" >/dev/null 2>&1 || true
sctl restart "$APP_NAME"

# --- 7. Tekshiruv ---
say "Backend tekshirilmoqda: http://127.0.0.1:$APP_PORT/"
ok=0
for _ in $(seq 1 15); do
    if curl -fsS "http://127.0.0.1:$APP_PORT/" >/dev/null 2>&1; then ok=1; break; fi
    sleep 1
done
if [ "$ok" = 1 ]; then
    say "Backend javob beryapti"
    # Rollback uchun holat: oldingi deploy commit'i va shu deploy oldidagi zaxira
    mkdir -p "$BACKUP_DIR"
    printf 'DEPLOYED_COMMIT=%s\nPREV_COMMIT=%s\nPRE_BACKUP=%s\nTIME=%s\n' \
        "$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)" "${PREV_DEPLOYED:-}" "${PRE_BACKUP:-}" "$(date '+%F %T')" > "$STATE_FILE"
    chmod 600 "$STATE_FILE"
    # Frontend: nginx repo/frontend dan emas, alohida papkadan (FRONTEND_DIR) xizmat qilsa, shu yerga nashr qilinadi
    if [ "$NO_FRONTEND" = 0 ] && [ "$FRONTEND_DIR" != "$ROOT/frontend" ] && [ "$FRONTEND_DIR" != /var/www/sakuramori ]; then
        # ALLOW_FRONTEND_DIR bilan tasdiqlangan boshqa papka: publish-frontend.sh u yerga --delete bilan yozmaydi (o'z ro'yxati bor)
        warn "Frontend avtomatik nashr qilinmadi: $FRONTEND_DIR standart emas. Qo'lda nusxalang yoki FRONTEND_DIR=/var/www/sakuramori ishlating."
    elif [ "$NO_FRONTEND" = 0 ] && [ "$FRONTEND_DIR" = /var/www/sakuramori ]; then
        say "Frontend nashr qilinmoqda: $FRONTEND_DIR"
        # Skript butunlay sudo bilan EMAS: u o'zi faqat kerakli buyruqlarni (mkdir, rsync) nishon yozilmasa sudo bilan
        # ko'taradi. Nusxa, ?v= yangilash (bump-version.sh) va tekshiruvlar oddiy foydalanuvchi nomidan bajariladi.
        TARGET="$FRONTEND_DIR" "$ROOT/scripts/publish-frontend.sh" || die "Frontend nashri muvaffaqiyatsiz (backend yangilangan). Qayta urinish: TARGET=$FRONTEND_DIR ./scripts/publish-frontend.sh"
    elif [ "$FRONTEND_DIR" = "$ROOT/frontend" ]; then
        say "Frontend: nginx repo/frontend dan xizmat qiladi, alohida nashr kerak emas"
    fi
else
    sctl status "$APP_NAME" --no-pager -n 20 || true
    die "Backend javob bermadi. Loglar: journalctl $([ "$LOCAL_TEST" = 1 ] && echo --user) -u $APP_NAME -n 50"
fi

# --- 8. Kunlik backup (cron) ---
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
# umask 077: backup.log ham faqat egasiga ochiq bo'ladi
CRON_LINE="30 3 * * * umask 077; BACKUP_DIR=\"$BACKUP_DIR\" \"$BACKUP_SCRIPT\" >> \"$BACKUP_DIR/backup.log\" 2>&1 $CRON_MARK"
CURRENT_CRON="$(crontab -l 2>/dev/null || true)"
if printf '%s\n' "$CURRENT_CRON" | grep -qxF "$CRON_LINE"; then
    say "backup cron allaqachon o'rnatilgan"
else
    # faqat o'z qatorimizni almashtiramiz, boshqa cron qatorlariga tegmaymiz
    { printf '%s\n' "$CURRENT_CRON" | grep -vF "$CRON_MARK" | grep -v '^$' || true; echo "$CRON_LINE"; } | crontab -
    say "backup cron qo'shildi: har kuni 03:30 (saqlash: $BACKUP_DIR)"
fi
say "Birinchi backup tekshiruvi"
BACKUP_DIR="$BACKUP_DIR" "$BACKUP_SCRIPT" || warn "Backup xatolik berdi. Qo'lda ko'ring: $BACKUP_SCRIPT"

# --- 9. Nginx ---
# Shablonga sed bilan qo'yiladigan qiymatlarni tekshirish: noto'g'ri belgi (| ; { } bo'sh joy, yangi qator) nginx
# konfiguratsiyasiga yangi direktiva qo'shib yuborishi yoki sed ifodasini buzishi mumkin.
validate_nginx_vars() {
    [[ "$APP_DOMAIN" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] \
        || die "APP_DOMAIN noto'g'ri: '$APP_DOMAIN' (faqat kichik harf, raqam, nuqta va chiziqcha; masalan sakuramori.uz)"
    validate_frontend_dir
    [[ "$APP_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$APP_PORT" -le 65535 ] \
        || die "PORT noto'g'ri: '$APP_PORT' (1 dan 65535 gacha butun son)"
}

install_nginx() {
    local rendered
    validate_nginx_vars
    rendered="$(mktemp)"
    sed -e "s|sakuramori\.uz|$APP_DOMAIN|g" \
        -e "s|__FRONTEND_DIR__|$FRONTEND_DIR|g" \
        -e "s|__APP_PORT__|$APP_PORT|g" "$NGINX_TEMPLATE" > "$rendered"
    if [ "$LOCAL_TEST" = 1 ]; then
        say "Local test: nginx konfiguratsiyasi render qilindi (o'rnatilmadi):"
        cat "$rendered"
        rm -f "$rendered"
        return 0
    fi
    command -v nginx >/dev/null 2>&1 || { warn "nginx topilmadi. Namuna: $rendered"; return 1; }
    [ -d /etc/nginx/sites-available ] || { warn "sites-available yo'q. Namunani qo'lda ulang: $rendered"; return 1; }
    local target="/etc/nginx/sites-available/$APP_DOMAIN" link="/etc/nginx/sites-enabled/$APP_DOMAIN"
    # boshqa blokda shu domen bormi? (boshqa saytlarga tegmaslik uchun)
    if grep -rls "server_name.*$APP_DOMAIN" /etc/nginx 2>/dev/null | grep -vxF "$target" | grep -q .; then
        warn "nginx da $APP_DOMAIN uchun boshqa blok bor. Avtomatik ulanmadi; qo'lda tekshiring."
        return 1
    fi
    if [ -f "$target" ] && ! cmp -s "$rendered" "$target"; then
        warn "$target allaqachon bor va farq qiladi. Qo'shib yubormadim: qo'lda tekshiring."
        return 1
    fi
    # Shablon include qiladigan snippet'lar (sarlavhalar va proxy sozlamalari). Mavjud farqli faylni bosib yozmaydi.
    local snip_src snip_dst
    $SUDO mkdir -p /etc/nginx/snippets
    for snip_src in headers proxy; do
        snip_dst="/etc/nginx/snippets/sakuramori-$snip_src.conf"
        if [ -f "$snip_dst" ] && ! cmp -s "$ROOT/deploy/nginx/$snip_src.conf.snippet" "$snip_dst"; then
            warn "$snip_dst allaqachon bor va farq qiladi. Bosib yozmadim: diff bilan solishtirib, qo'lda yangilang."
            return 1
        fi
        [ -f "$snip_dst" ] || $SUDO install -m 644 "$ROOT/deploy/nginx/$snip_src.conf.snippet" "$snip_dst"
    done
    $SUDO install -m 644 "$rendered" "$target"
    $SUDO ln -sfn "$target" "$link"
    if $SUDO nginx -t >/dev/null 2>&1; then
        $SUDO systemctl reload nginx
        say "nginx ulandi: $APP_DOMAIN -> 127.0.0.1:$APP_PORT"
    else
        $SUDO rm -f "$link"
        warn "nginx -t xato berdi: ulanish olib tashlandi. 'sudo nginx -t' bilan qarang."
        return 1
    fi
    rm -f "$rendered"
}

if [ "$NGINX_AUTO" = 1 ] || { [ "$INTERACTIVE" = 1 ] && [ "$LOCAL_TEST" = 0 ] && ask_yn "nginx blokini hozir ulaymi ($APP_DOMAIN)?"; }; then
    install_nginx || true
elif [ "$LOCAL_TEST" = 1 ]; then
    install_nginx || true
fi

# --- Yakuniy yo'l-yo'riq ---
cat <<EOF

============================================================
Backend tayyor: 127.0.0.1:$APP_PORT (faqat server ichida).
Namuna nginx konfiguratsiyasi: $NGINX_TEMPLATE

Qo'lda qolgan qadamlar:
1) DNS: $APP_DOMAIN A yozuvi shu serverning IP'siga yo'naltirilgan bo'lsin.
   Tekshirish: getent hosts $APP_DOMAIN
2) nginx ulanmagan bo'lsa: deploy.sh --nginx (yoki shablonni /etc/nginx/sites-available/$APP_DOMAIN ga nusxalab,
   deploy/nginx/{headers,proxy}.conf.snippet ni /etc/nginx/snippets/sakuramori-{headers,proxy}.conf ga o'rnatib,
   sites-enabled ga symlink qiling, so'ng: sudo nginx -t && sudo systemctl reload nginx)
3) HTTPS: sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx -d $APP_DOMAIN
4) Frontend o'qiladigan bo'lsin: namei -m $ROOT/frontend/index.html
5) CORS_ORIGINS da https://$APP_DOMAIN bo'lishi shart (hozir: $(env_get CORS_ORIGINS))

Keyingi deploy: ./deploy.sh   |   Loglar: journalctl -u $APP_NAME -f   |   Backup: $BACKUP_DIR
============================================================
EOF
