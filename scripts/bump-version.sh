#!/usr/bin/env bash
# bump-version.sh: frontend/*.html dagi barcha `?v=<raqam>` qiymatlarini yangisiga almashtiradi (kesh yangilash).
#
# Ishlatish:
#   scripts/bump-version.sh                  yangi qiymat = css/js/html tarkibining qisqa hash'i (o'zgarish bo'lmasa qiymat ham o'zgarmaydi)
#   scripts/bump-version.sh 42               aniq qiymat (faqat raqam)
#   scripts/bump-version.sh -d PAPKA [42]    boshqa frontend papkasi (standart: repo/frontend)
#   scripts/bump-version.sh -n [42]          quruq sinov: faqat nimani o'zgartirishini ko'rsatadi, fayllarga yozmaydi
#
# Idempotent: ikkinchi marta ishga tushirsa, o'zgarish bo'lmaydi.
# DIQQAT: bu skript fayllarni joyida o'zgartiradi. Serverdagi git papkada ISHLATMANG (git pull bloklanadi).
# Serverda `scripts/publish-frontend.sh` ishlating: u nusxada bumplaydi.
set -euo pipefail
export LC_ALL=C

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="$ROOT/frontend"
DRY=0
VERSION=""

while [ $# -gt 0 ]; do
    case "$1" in
        -n|--dry-run) DRY=1 ;;
        -d|--dir) shift; [ $# -gt 0 ] || { echo "XATO: -d dan keyin papka kerak" >&2; exit 1; }; DIR="$1" ;;
        -h|--help) sed -n '2,12p' "${BASH_SOURCE[0]}"; exit 0 ;;
        *[!0-9]*|"") echo "XATO: noma'lum parametr yoki versiya raqam emas: '$1'" >&2; exit 1 ;;
        *) VERSION="$1" ;;
    esac
    shift
done

[ -d "$DIR" ] || { echo "XATO: papka topilmadi: $DIR" >&2; exit 1; }
shopt -s nullglob
HTMLS=("$DIR"/*.html)
[ "${#HTMLS[@]}" -gt 0 ] || { echo "XATO: $DIR da *.html yo'q" >&2; exit 1; }

if [ -z "$VERSION" ]; then
    # Hash: fayl yo'llari + tarkib. HTML dagi ?v=... normallashtiriladi, shunda bump'ning o'zi hash'ni o'zgartirmaydi.
    HASH="$(
        cd "$DIR"
        {
            find css js -type f 2>/dev/null | sort | while IFS= read -r f; do
                printf 'F %s\n' "$f"; cat "$f"
            done
            for f in *.html; do
                printf 'F %s\n' "$f"; sed -E 's/\?v=[0-9]+/?v=0/g' "$f"
            done
        } | sha256sum | cut -c1-8
    )"
    VERSION="$((16#$HASH))"
fi

CHANGED=0
for f in "${HTMLS[@]}"; do
    total="$(grep -o -E '\?v=[0-9]+' "$f" | wc -l)"
    [ "$total" -gt 0 ] || continue
    olds="$(grep -o -E '\?v=[0-9]+' "$f" | sort -u | sed 's/?v=//' | paste -sd, -)"
    stale="$(grep -o -E '\?v=[0-9]+' "$f" | { grep -vxF "?v=$VERSION" || true; } | wc -l)"
    if [ "$stale" -eq 0 ]; then
        printf '  %s: %s ta qiymat allaqachon v=%s (o'\''zgarishsiz)\n' "$(basename "$f")" "$total" "$VERSION"
        continue
    fi
    printf '  %s: %s ta qiymat [%s] -> %s\n' "$(basename "$f")" "$total" "$olds" "$VERSION"
    CHANGED=$((CHANGED + 1))
    [ "$DRY" = 1 ] || sed -i -E "s/\?v=[0-9]+/?v=$VERSION/g" "$f"
done

if [ "$DRY" = 1 ]; then
    echo "Quruq sinov: $CHANGED ta faylda o'zgarish bo'lardi (v=$VERSION). Hech narsa yozilmadi."
else
    echo "Tayyor: v=$VERSION, o'zgargan fayllar: $CHANGED"
fi
