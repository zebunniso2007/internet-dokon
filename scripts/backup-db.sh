#!/usr/bin/env bash
# backup-db.sh: MySQL bazasining gzip nusxasini oladi va eski nusxalarni o'chiradi.
# Ma'lumot ulanish sozlamalarini backend/.env dan o'qiydi (parol ekranga chiqmaydi, buyruq argumentiga tushmaydi).
# Ishlatish: ./scripts/backup-db.sh   (cron: deploy.sh o'rnatadi, har kuni 03:30)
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

echo "$(date '+%F %T') backup tayyor: $OUT ($(du -h "$OUT" | cut -f1))"
