#!/usr/bin/env bash
# publish-frontend.sh: frontend/ ni nusxalaydi, nusxada `?v=` ni yangilaydi va nginx papkasiga rsync qiladi.
# Repo (git) papkasi O'ZGARMAYDI, shuning uchun serverda `git pull` hech qachon bloklanmaydi.
#
# Ishlatish (serverda, repo ichida):
#   ./scripts/publish-frontend.sh                    standart nishon: /var/www/sakuramori
#   ./scripts/publish-frontend.sh -n                 quruq sinov (rsync --dry-run, hech narsa yozilmaydi)
#   VERSION=42 ./scripts/publish-frontend.sh         aniq ?v= qiymati (standart: tarkib hash'i)
#   ALLOW_TARGET=/tmp/sinov ./scripts/publish-frontend.sh /tmp/sinov
#                                                    boshqa nishon: faqat ALLOW_TARGET AYNAN shu yo'lga teng bo'lsa
#
# Himoya: `--delete` nishondagi ortiqcha fayllarni o'chiradi, shuning uchun nishon qat'iy cheklangan:
#   - standart nishon /var/www/sakuramori: tasdiqsiz ruxsat;
#   - /var/www/ ostidagi BOSHQA har qanday papka (boshqa saytlar): HAR DOIM rad etiladi, tasdiq bilan ham;
#   - sinov uchun faqat /tmp/<papka>: faqat ALLOW_TARGET=<aynan shu yo'l> bilan; boshqa har qanday joy rad etiladi;
#   - yo'lda symlink (standart nishonning o'zi symlink bo'lsa ham), '.', '..', '//': rad etiladi;
#   - bo'sh, "/", nisbiy yo'l, tizim papkalari, repo yoki repo/frontend ning o'zi: rad etiladi.
# /uploads/ (rasm yuklash) `--delete` dan himoyalangan.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/frontend"
DRY=0
ARG_SET=0
ARG_TARGET=""
for a in "$@"; do
    case "$a" in
        -n|--dry-run) DRY=1 ;;
        -h|--help) sed -n '2,18p' "${BASH_SOURCE[0]}"; exit 0 ;;
        -*) echo "XATO: noma'lum parametr: $a" >&2; exit 1 ;;
        *) ARG_TARGET="$a"; ARG_SET=1 ;;
    esac
done
# Bo'sh qiymat ("" yoki TARGET=) standartga TUSHMAYDI: rad etiladi.
DEFAULT_TARGET="/var/www/sakuramori"
if [ "$ARG_SET" = 1 ]; then TARGET="$ARG_TARGET"; else TARGET="${TARGET-$DEFAULT_TARGET}"; fi

# --- Himoya tekshiruvlari ---
[ -n "$TARGET" ] || { echo "XATO: nishon papka bo'sh" >&2; exit 1; }
case "$TARGET" in /*) ;; *) echo "XATO: nishon mutlaq yo'l bo'lishi kerak: $TARGET" >&2; exit 1 ;; esac
TARGET="${TARGET%/}"
[ -n "$TARGET" ] || { echo "XATO: nishon '/' bo'lishi mumkin emas" >&2; exit 1; }
REAL_TARGET="$(readlink -m "$TARGET")"
# Yo'lda symlink, '.', '..' yoki '//' bo'lmasin: aks holda tekshiruvlar bir yo'lni, rsync esa boshqasini ko'radi
# (masalan /var/www/sakuramori -> /srv/boshqa symlink bo'lsa, "standart" deb o'tib ketardi).
[ "$REAL_TARGET" = "$TARGET" ] || { echo "XATO: nishon yo'lida symlink yoki '.', '..', '//' bor: $TARGET -> $REAL_TARGET. Haqiqiy yo'lni yozing." >&2; exit 1; }
[ ! -L "$DEFAULT_TARGET" ] || { echo "XATO: standart nishon $DEFAULT_TARGET symlink. Xavfsizlik uchun rad etildi: haqiqiy papka bo'lsin." >&2; exit 1; }
case "$REAL_TARGET" in
    /|/bin|/boot|/dev|/etc|/home|/lib|/lib64|/opt|/proc|/root|/run|/sbin|/srv|/sys|/usr|/var|/var/www)
        echo "XATO: xavfli nishon: $REAL_TARGET" >&2; exit 1 ;;
esac
# Nishon ruxsati: standart nishon tasdiqsiz; /var/www/<boshqa sayt> hech qachon; qolgani faqat aniq tasdiq bilan.
if [ "$REAL_TARGET" != "$DEFAULT_TARGET" ]; then
    case "$REAL_TARGET" in
        /var/www/*)
            echo "XATO: $REAL_TARGET boshqa saytga tegishli bo'lishi mumkin. /var/www ichida faqat $DEFAULT_TARGET ga nashr qilinadi." >&2
            exit 1 ;;
    esac
    # Standartdan boshqa nishon: faqat /tmp/<nom> ostida (sinov uchun) va faqat aynan shu yo'lning tasdig'i bilan
    case "$REAL_TARGET" in
        /tmp/?*) ;;
        *) echo "XATO: nishon standart emas: $REAL_TARGET. Faqat $DEFAULT_TARGET yoki sinov uchun /tmp/<papka> (ALLOW_TARGET bilan) mumkin." >&2
           exit 1 ;;
    esac
    if [ "${ALLOW_TARGET:-}" != "$REAL_TARGET" ]; then
        echo "XATO: nishon standart emas: $REAL_TARGET. --delete u yerdagi ortiqcha fayllarni o'chiradi." >&2
        echo "      Ishonchingiz komil bo'lsa, aynan shu yo'lni tasdiqlang: ALLOW_TARGET=$REAL_TARGET $0 $REAL_TARGET" >&2
        exit 1
    fi
fi
case "$REAL_TARGET" in /home|/home/*|/root|/root/*|/etc|/etc/*|/usr|/usr/*|/bin|/bin/*|/sbin|/sbin/*|/lib|/lib/*|/boot|/boot/*|/proc|/proc/*|/sys|/sys/*|/dev|/dev/*)
    echo "XATO: xavfli nishon: $REAL_TARGET" >&2; exit 1 ;;
esac
[ "$(printf '%s' "$REAL_TARGET" | tr -cd '/' | wc -c)" -ge 2 ] || { echo "XATO: nishon juda yuqori daraja: $REAL_TARGET" >&2; exit 1; }
[ "$REAL_TARGET" != "$(readlink -f "$SRC")" ] || { echo "XATO: nishon repo/frontend ning o'zi bo'lmasligi kerak" >&2; exit 1; }
[ "$REAL_TARGET" != "$(readlink -f "$ROOT")" ] || { echo "XATO: nishon repo ildizi bo'lmasligi kerak" >&2; exit 1; }
[ -f "$SRC/index.html" ] || { echo "XATO: $SRC/index.html topilmadi" >&2; exit 1; }
[ "$REAL_TARGET" != "$(dirname "$(readlink -f "$ROOT")")" ] || { echo "XATO: nishon repo ota papkasi bo'lmasligi kerak" >&2; exit 1; }
command -v rsync >/dev/null 2>&1 || { echo "XATO: rsync o'rnatilmagan (sudo apt install rsync)" >&2; exit 1; }

# --- Vaqtinchalik nusxa ---
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -a "$SRC/." "$TMP/"
rm -f "$TMP/README.md"

echo "==> Nusxada ?v= yangilanmoqda"
if [ -n "${VERSION:-}" ]; then
    "$ROOT/scripts/bump-version.sh" -d "$TMP" "$VERSION"
else
    "$ROOT/scripts/bump-version.sh" -d "$TMP"
fi

# --- Nishon papkani (himoyalardan keyin) yaratish ---
if [ "$DRY" != 1 ]; then mkdir -p "$REAL_TARGET" 2>/dev/null || sudo mkdir -p "$REAL_TARGET"; fi

# --- rsync (nishon yozilmasa sudo bilan) ---
RSYNC=(rsync)
if [ -e "$REAL_TARGET" ] && [ ! -w "$REAL_TARGET" ] && [ "$(id -u)" -ne 0 ]; then RSYNC=(sudo rsync); fi
OPTS=(-rl --checksum --delete --no-owner --no-group --chmod=D755,F644 --filter='P /uploads/' --itemize-changes)
[ "$DRY" = 1 ] && OPTS+=(--dry-run)

echo "==> rsync: $TMP/ -> $REAL_TARGET/ $([ "$DRY" = 1 ] && echo '(QURUQ SINOV)')"
"${RSYNC[@]}" "${OPTS[@]}" "$TMP/" "$REAL_TARGET/"
echo "==> Tayyor. Tekshirish: curl -sI https://sakuramori.uz/ | head -1"
