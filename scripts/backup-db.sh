#!/usr/bin/env bash
# backup-db.sh: MySQL bazasining gzip nusxasini oladi va eski nusxalarni o'chiradi.
# Ma'lumot ulanish sozlamalarini backend/.env dan o'qiydi (parol ekranga chiqmaydi, buyruq argumentiga tushmaydi).
# Ishlatish: ./scripts/backup-db.sh   (cron: deploy.sh o'rnatadi, har kuni 03:30)
#
# Rasmlar: .env dagi UPLOAD_DIR (bo'lmasa production'da /var/lib/dokon/uploads) papkasi ham uploads-*.tar.gz qilib saqlanadi.
#
# Sozlamalar (ixtiyoriy): BACKUP_DIR (standart: ~/backups/internet-dokon), KEEP_DAYS (standart: 14)
#
# Shifrlash (ixtiyoriy, tavsiya etiladi): dump `age` bilan OCHIQ kalitga shifrlanadi -> <baza>-<sana>.sql.gz.age
#   AGE_RECIPIENT   age ochiq kaliti ("age1..."). Muhitda berilmasa, $BACKUP_DIR/age-recipient faylidan o'qiladi
#                   (cron qatorini deploy.sh boshqaradi, shuning uchun kalitni faylga yozish qulay).
#   Maxfiy kalit (age-keygen yaratgan fayl) serverda BO'LMASIN: faqat sizning kompyuteringizda. Shunda server
#   buzilsa ham eski nusxalarni o'qib bo'lmaydi. Ochish (kompyuteringizda): age -d -i kalit.txt fayl.sql.gz.age | gunzip
#   Kalit umuman sozlanmagan bo'lsa (AGE_RECIPIENT ham, age-recipient fayli ham yo'q): ochiq .sql.gz va OGOHLANTIRISH.
#   Sozlangan bo'lsa-yu shifrlab bo'lmasa (age yo'q, kalit noto'g'ri, age xato berdi): exit 1, hech qanday nusxa yozilmaydi.
#   BACKUP_PLAINTEXT=1  shifrlamaslik (deploy.sh migratsiya oldidagi zaxira uchun ishlatadi: `--rollback --restore-db`
#                   uni serverda maxfiy kalitsiz tiklashi kerak). Rasmlar arxivi (uploads-*.tar.gz) shifrlanmaydi:
#                   rasmlar saytda baribir ochiq.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/backend/.env"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/internet-dokon}"
KEEP_DAYS="${KEEP_DAYS:-14}"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

env_get() {
    local v
    v="$(grep -m1 -E "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d '\r')" || true
    v="${v#\"}"; v="${v%\"}"
    printf '%s' "$v"
}

DB_HOST="$(env_get DB_HOST)"
DB_PORT="$(env_get DB_PORT)"; DB_PORT="${DB_PORT:-3306}"
DB_USER="$(env_get DB_USER)"
DB_PASSWORD="$(env_get DB_PASSWORD)"
DB_NAME="$(env_get DB_NAME)"
[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || { echo "XATO: DB_NAME noto'g'ri yoki .env da yo'q" >&2; exit 1; }

# --- Shifrlash kerakmi? ---
ENCRYPT=0
if [ "${BACKUP_PLAINTEXT:-0}" = 1 ]; then
    echo "Eslatma: BACKUP_PLAINTEXT=1, nusxa shifrlanmaydi (deploy oldidagi zaxira)."
else
    # Shifrlash SOZLANGANMI: muhitda AGE_RECIPIENT bor yoki age-recipient fayli bor (bo'sh/buzuq bo'lsa ham).
    # Sozlangan bo'lsa-yu shifrlab bo'lmasa: fail-closed, ochiq nusxa YOZILMAYDI va exit 1 (cron logida xato ko'rinadi).
    AGE_CONFIGURED=0
    if [ -n "${AGE_RECIPIENT:-}" ]; then
        AGE_CONFIGURED=1
    elif [ -e "$BACKUP_DIR/age-recipient" ]; then
        AGE_CONFIGURED=1
        AGE_RECIPIENT="$(grep -m1 -E '^age1' "$BACKUP_DIR/age-recipient" 2>/dev/null | tr -d '[:space:]' || true)"
    fi
    if [ "$AGE_CONFIGURED" = 0 ]; then
        echo "OGOHLANTIRISH: AGE_RECIPIENT berilmagan: nusxa SHIFRLANMADI (DEPLOY.md 'Backup shifrlash')." >&2
    elif [[ ! "${AGE_RECIPIENT:-}" =~ ^age1[a-z0-9]+$ ]]; then
        echo "XATO: shifrlash sozlangan, lekin AGE_RECIPIENT ($BACKUP_DIR/age-recipient) 'age1...' ochiq kalitga o'xshamaydi. Nusxa OLINMADI (ochiq nusxa yozilmaydi)." >&2
        exit 1
    elif ! command -v age >/dev/null 2>&1; then
        echo "XATO: shifrlash sozlangan, lekin age o'rnatilmagan (sudo apt install age). Nusxa OLINMADI (ochiq nusxa yozilmaydi)." >&2
        exit 1
    else
        ENCRYPT=1
    fi
fi

MYCNF="$(mktemp)"
OUT="$BACKUP_DIR/${DB_NAME}-$(date +%Y%m%d-%H%M%S).sql.gz"
[ "$ENCRYPT" = 0 ] || OUT="$OUT.age"
cleanup() { rm -f "$MYCNF" "$OUT.tmp"; }
trap cleanup EXIT
chmod 600 "$MYCNF"
{
    echo "[client]"
    echo "host=$DB_HOST"
    echo "port=$DB_PORT"
    echo "user=$DB_USER"
    echo "password=\"$DB_PASSWORD\""
} > "$MYCNF"

# --single-transaction: InnoDB uchun qulf qo'ymasdan izchil nusxa
# pipefail: zanjirning istalgan qismi (mysqldump, gzip, age) xato bersa, fayl joyiga qo'yilmaydi
if [ "$ENCRYPT" = 1 ]; then
    mysqldump --defaults-extra-file="$MYCNF" --single-transaction --routines --triggers "$DB_NAME" \
        | gzip | age -r "$AGE_RECIPIENT" > "$OUT.tmp"
else
    mysqldump --defaults-extra-file="$MYCNF" --single-transaction --routines --triggers "$DB_NAME" \
        | gzip > "$OUT.tmp"
fi
mv "$OUT.tmp" "$OUT"

find "$BACKUP_DIR" -maxdepth 1 \( -name "${DB_NAME}-*.sql.gz" -o -name "${DB_NAME}-*.sql.gz.age" \) -mtime +"$KEEP_DAYS" -delete

# --- Yuklangan rasmlar (UPLOAD_DIR) nusxasi: faqat o'qiydi, papkaning o'ziga tegmaydi ---
UPLOAD_DIR_PATH="$(env_get UPLOAD_DIR)"
if [ -z "$UPLOAD_DIR_PATH" ]; then
    if [ "$(env_get NODE_ENV)" = "production" ]; then UPLOAD_DIR_PATH="/var/lib/dokon/uploads"
    else UPLOAD_DIR_PATH="$ROOT/backend/uploads"; fi
fi
if [ -d "$UPLOAD_DIR_PATH" ]; then
    UP_OUT="$BACKUP_DIR/uploads-$(date +%Y%m%d-%H%M%S).tar.gz"
    trap 'rm -f "$MYCNF" "$OUT.tmp" "$UP_OUT.tmp"' EXIT
    if tar -czf "$UP_OUT.tmp" -C "$UPLOAD_DIR_PATH" . ; then
        mv "$UP_OUT.tmp" "$UP_OUT"
        find "$BACKUP_DIR" -maxdepth 1 -name "uploads-*.tar.gz" -mtime +"$KEEP_DAYS" -delete
        echo "$(date '+%F %T') rasmlar nusxasi tayyor: $UP_OUT ($(du -h "$UP_OUT" | cut -f1))"
    else
        echo "OGOHLANTIRISH: rasmlar papkasini arxivlab bo'lmadi: $UPLOAD_DIR_PATH" >&2
    fi
else
    echo "Rasmlar papkasi yo'q (hali rasm yuklanmagan): $UPLOAD_DIR_PATH"
fi

echo "$(date '+%F %T') backup tayyor: $OUT ($(du -h "$OUT" | cut -f1))$([ "$ENCRYPT" = 1 ] && echo ', age bilan shifrlangan')"
