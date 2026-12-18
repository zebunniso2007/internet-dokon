#!/usr/bin/env bash
# backup-offsite.sh: eng so'nggi baza backup'ini `age` bilan SHIFRLAB, boshqa joyga (boshqa server/kompyuter) rsync qiladi.
# Shifrlash ochiq kalit bilan: serverda faqat OCHIQ kalit turadi. Maxfiy kalit sizning kompyuteringizda qoladi,
# shuning uchun server buzilsa ham, nusxalarni o'qib bo'lmaydi.
#
# Sozlamalar (muhit o'zgaruvchilari):
#   OFFSITE_DEST    majburiy. Masalan: backupuser@boshqa-server.uz:/srv/backups/sakuramori/   (yoki mahalliy papka, sinov uchun)
#   AGE_RECIPIENT   majburiy. age OCHIQ kaliti ("age1..." bilan boshlanadi). Yaratish: age-keygen -o ~/age-kalit.txt (kompyuteringizda)
#   BACKUP_DIR      standart: ~/backups/internet-dokon
#   SSH_KEY         ixtiyoriy: ssh maxfiy kalit fayli (parolsiz, faqat shu vazifa uchun alohida kalit tavsiya)
# Afzal usul PULL: uy kompyuteringiz serverdan o'zi tortib oladi (server qabul tomonga kira olmaydi), bu skript kerak emas.
# Push (shu skript) ishlatsangiz, qabul tomonda kalitni cheklang (docs/OPS.md 13):
#   restrict,from="<server-IP>",command="/usr/bin/rrsync -wo -no-del /srv/backups/sakuramori" ssh-ed25519 AAAA...
#   (-wo faqat yozish, -no-del o'chirish taqiq) va qabul papkasini append-only (chattr +a) yoki snapshot bilan himoyalang:
#   aks holda buzilgan server shu kalit bilan eski nusxalarni ustidan yozib yuborishi mumkin.
# Cron namunasi (backup 03:30 da tugaydi, shundan keyin):
#   0 4 * * * umask 077; OFFSITE_DEST="..." AGE_RECIPIENT="age1..." /yo'l/scripts/backup-offsite.sh >> ~/backups/internet-dokon/offsite.log 2>&1
set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/internet-dokon}"
: "${OFFSITE_DEST:?XATO: OFFSITE_DEST berilmagan}"
: "${AGE_RECIPIENT:?XATO: AGE_RECIPIENT berilmagan}"
case "$AGE_RECIPIENT" in age1*) ;; *) echo "XATO: AGE_RECIPIENT 'age1' bilan boshlanishi kerak (OCHIQ kalit, maxfiy emas)" >&2; exit 1 ;; esac
command -v age >/dev/null 2>&1 || { echo "XATO: age o'rnatilmagan (sudo apt install age)" >&2; exit 1; }
command -v rsync >/dev/null 2>&1 || { echo "XATO: rsync o'rnatilmagan (sudo apt install rsync)" >&2; exit 1; }

# Eng so'nggi nusxa: ochiq (.sql.gz) yoki backup-db.sh allaqachon shifrlagan (.sql.gz.age)
LATEST="$(find "$BACKUP_DIR" -maxdepth 1 \( -name '*.sql.gz' -o -name '*.sql.gz.age' \) -type f -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2-)"
[ -n "$LATEST" ] || { echo "XATO: $BACKUP_DIR da backup topilmadi" >&2; exit 1; }
[ -s "$LATEST" ] || { echo "XATO: backup fayli bo'sh: $LATEST" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
case "$LATEST" in
    *.age)
        # Allaqachon shifrlangan: qayta shifrlamaymiz (gzip -t ni maxfiy kalitsiz qilib bo'lmaydi)
        OUT="$LATEST" ;;
    *)
        gzip -t "$LATEST" || { echo "XATO: backup buzilgan (gzip -t): $LATEST" >&2; exit 1; }
        OUT="$TMP/$(basename "$LATEST").age"
        age -r "$AGE_RECIPIENT" -o "$OUT" "$LATEST" ;;
esac

# rsync -e ga buyruq BITTA satr bo'lib beriladi va rsync uni bo'sh joy bo'yicha bo'ladi: kalit yo'lida bo'sh joy yoki
# qo'shtirnoq bo'lsa buyruq buzilardi (yoki boshqa ssh parametri bo'lib qolardi). Shuning uchun yo'l qat'iy tekshiriladi.
SSH_E="ssh -o BatchMode=yes -o StrictHostKeyChecking=yes"
if [ -n "${SSH_KEY:-}" ]; then
    [[ "$SSH_KEY" =~ ^[A-Za-z0-9._/@+-]+$ ]] && [[ "$SSH_KEY" != -* ]] \
        || { echo "XATO: SSH_KEY yo'lida faqat harf, raqam va . _ / @ + - bo'lishi mumkin (bo'sh joy, qo'shtirnoq yo'q): $SSH_KEY" >&2; exit 1; }
    [ -f "$SSH_KEY" ] && [ -r "$SSH_KEY" ] || { echo "XATO: SSH_KEY fayli topilmadi yoki o'qib bo'lmaydi: $SSH_KEY" >&2; exit 1; }
    SSH_E="$SSH_E -i $SSH_KEY"
fi
# Manzil "-" bilan boshlansa rsync uni parametr deb tushunardi
case "$OFFSITE_DEST" in -*) echo "XATO: OFFSITE_DEST '-' bilan boshlanmasin: $OFFSITE_DEST" >&2; exit 1 ;; esac
rsync -t --partial -e "$SSH_E" "$OUT" "$OFFSITE_DEST"

echo "$(date '+%F %T') offsite tayyor: $(basename "$OUT") -> $OFFSITE_DEST ($(du -h "$OUT" | cut -f1))"
