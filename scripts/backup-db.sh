#!/usr/bin/env bash
# backup-db.sh: MySQL bazasining gzip nusxasini oladi va eski nusxalarni o'chiradi.
# Ma'lumot ulanish sozlamalarini backend/.env dan o'qiydi (parol ekranga chiqmaydi, buyruq argumentiga tushmaydi).
# Ishlatish: ./scripts/backup-db.sh   (cron: deploy.sh o'rnatadi, har kuni 03:30)
#
# Rasmlar: .env dagi UPLOAD_DIR (bo'lmasa production'da /var/lib/dokon/uploads) papkasi ham uploads-*.tar.gz qilib saqlanadi.
#
# Sozlamalar (ixtiyoriy): BACKUP_DIR (standart: ~/backups/internet-dokon), KEEP_DAYS (standart: 14)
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

MYCNF="$(mktemp)"
OUT="$BACKUP_DIR/${DB_NAME}-$(date +%Y%m%d-%H%M%S).sql.gz"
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
mysqldump --defaults-extra-file="$MYCNF" --single-transaction --routines --triggers "$DB_NAME" \
    | gzip > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"

find "$BACKUP_DIR" -maxdepth 1 -name "${DB_NAME}-*.sql.gz" -mtime +"$KEEP_DAYS" -delete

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

echo "$(date '+%F %T') backup tayyor: $OUT ($(du -h "$OUT" | cut -f1))"
