#!/usr/bin/env bash
# setup-demo.sh: loyihani O'Z KOMPYUTERINGIZDA (Linux/macOS) bitta buyruq bilan demo uchun tayyorlaydi.
# Jonli serverda ISHLATILMAYDI (u yer uchun deploy.sh). Qayta ishga tushirish xavfsiz (idempotent).
# macOS dagi eski bash 3.2 da ham ishlashi kerak (bash 4 imkoniyatlari ishlatilmaydi).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
SQL_DIR="$BACKEND/sql"
ENV_FILE="$BACKEND/.env"
APP_NAME="internet-dokon"
REQUIRED_NODE_MAJOR=22
DEMO_EMAIL="demo_seller@demo.invalid"
# Demo frontend ochiladigan manzillar (backend CORS ro'yxati)
DEMO_CORS="http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501"

say()  { printf '==> %s\n' "$*"; }
warn() { printf '!!  %s\n' "$*" >&2; }
die()  { printf 'XATO: %s\n' "$*" >&2; exit 1; }
refuse() { die "demo skript bu yerda ishlamaydi: $* Jonli server uchun deploy.sh bor. Baza va .env o'zgartirilmadi."; }

usage() {
    cat <<'USAGE'
setup-demo.sh: internet do'konni o'z kompyuteringizda demo uchun tayyorlaydi (Linux/macOS).

Ishlatish: ./scripts/setup-demo.sh
           ./scripts/setup-demo.sh --help

Kerak: Node.js 22+, npm, ishlab turgan MySQL yoki MariaDB va uning klienti (mysql yoki mariadb).

Nima qiladi:
  1. npm paketlarini o'rnatadi (npm ci);
  2. backend/.env yo'q bo'lsa yaratadi (mavjud .env O'ZGARTIRILMAYDI);
  3. bazani yaratadi (schema.sql, seed.sql; eski bazaga kerakli migratsiyalar);
  4. bazada mahsulot va foydalanuvchi yo'q bo'lsa demo mahsulotlarni qo'shadi (aks holda avval so'raydi);
  5. ishga tushirish buyruqlarini ko'rsatadi.

backend/.env yo'q bo'lganda MySQL ma'lumotlari muhitdan olinadi yoki so'raladi:
  DB_USER, DB_PASSWORD, DB_HOST (standart localhost), DB_PORT (3306), DB_NAME (internet_dokon)
Masalan: DB_USER=dokon_demo ./scripts/setup-demo.sh     (parolni skript o'zi so'raydi)

Himoya: NODE_ENV=production bo'lsa, backend/.env da NODE_ENV=production bo'lsa, shu kompyuterda
internet-dokon systemd xizmati bo'lsa yoki MySQL boshqa kompyuterda bo'lsa, skript ishlamaydi.
USAGE
}

for arg in "$@"; do
    case "$arg" in
        -h|--help) usage; exit 0 ;;
        *) printf "Noma'lum parametr: %s\n\n" "$arg" >&2; usage >&2; exit 1 ;;
    esac
done

# --- 0. Himoya: hech narsa o'zgartirilmasdan OLDIN tekshiriladi ---
if printf '%s' "${NODE_ENV:-}" | grep -qi '^production'; then
    refuse "muhitda NODE_ENV=production."
fi
if [ -e "$ENV_FILE" ]; then
    [ -r "$ENV_FILE" ] || die "backend/.env bor, lekin o'qib bo'lmadi (ruxsatini tekshiring)."
    # dotenv qabul qiladigan yozuvlar: 'export', qo'shtirnoq, 'KALIT: qiymat'. Faqat mos/mos emas; qator chop etilmaydi.
    if grep -qiE "^[[:space:]]*(export[[:space:]]+)?NODE_ENV[[:space:]]*(=|:[[:space:]])[[:space:]]*[\"'\`]?[[:space:]]*production" "$ENV_FILE"; then
        refuse "backend/.env da NODE_ENV=production (bu jonli server sozlamasi)."
    fi
fi

service_exists() {
    local d
    if command -v systemctl >/dev/null 2>&1; then
        if systemctl cat "$APP_NAME.service" >/dev/null 2>&1 || systemctl --user cat "$APP_NAME.service" >/dev/null 2>&1; then
            return 0
        fi
        # systemctl ishlayapti va "bunday xizmat yo'q" dedi
        if systemctl list-unit-files >/dev/null 2>&1; then return 1; fi
    fi
    # systemctl javob bermasa: unit fayllarining o'zini qidiramiz
    for d in /etc/systemd/system /run/systemd/system /usr/lib/systemd/system /lib/systemd/system "${HOME:-}/.config/systemd/user"; do
        if [ -e "$d/$APP_NAME.service" ]; then return 0; fi
    done
    return 1
}
if service_exists; then
    refuse "shu kompyuterda '$APP_NAME' systemd xizmati bor (jonli o'rnatish)."
fi

[ "$(id -u)" -ne 0 ] || die "root yoki sudo bilan ishga tushirmang (fayllar root nomiga o'tib qoladi): ./scripts/setup-demo.sh"

# --- 1. Asboblar va paketlar ---
say "1/4 Asboblarni tekshirish"
command -v node >/dev/null 2>&1 || die "Node.js topilmadi. Node $REQUIRED_NODE_MAJOR yoki yangirog'ini o'rnating (https://nodejs.org)."
command -v npm >/dev/null 2>&1 || die "npm topilmadi (Node.js bilan birga o'rnatiladi)."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge "$REQUIRED_NODE_MAJOR" ] || die "Node $REQUIRED_NODE_MAJOR+ kerak (hozir: $(node -v))."
if command -v mysql >/dev/null 2>&1; then
    MYSQL_BIN=mysql
elif command -v mariadb >/dev/null 2>&1; then
    MYSQL_BIN=mariadb
else
    die "MySQL klienti (mysql yoki mariadb) topilmadi. Ubuntu: sudo apt install mysql-client; macOS: brew install mysql-client (va PATH ga qo'shing)."
fi

say "npm paketlarini o'rnatish (npm ci)"
# --ignore-scripts: paketlarning o'rnatish skriptlari ishga tushmaydi (deploy.sh bilan bir xil)
(cd "$BACKEND" && npm ci --include=dev --ignore-scripts --no-audit --no-fund) \
    || die "npm ci muvaffaqiyatsiz. Internet aloqasini tekshirib, skriptni qayta ishga tushiring."

# --- 2. MySQL ulanish ma'lumotlari ---
say "2/4 MySQL ulanishi va backend/.env"
ENV_EXISTS=0
if [ -e "$ENV_FILE" ]; then
    ENV_EXISTS=1
    say "backend/.env mavjud: u o'zgartirilmaydi"
    # Qiymatlar backend o'qiydigan kutubxona (dotenv) bilan o'qiladi va ekranga chiqarilmaydi
    {
        IFS= read -r -d '' F_NODE_ENV && IFS= read -r -d '' F_HOST && IFS= read -r -d '' F_PORT \
            && IFS= read -r -d '' F_USER && IFS= read -r -d '' F_PASSWORD && IFS= read -r -d '' F_NAME \
            && IFS= read -r -d '' F_APP_PORT && IFS= read -r -d '' F_CORS
    } < <(cd "$BACKEND" && node -e '
        const p = require("dotenv").parse(require("fs").readFileSync(".env"));
        const keys = ["NODE_ENV", "DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME", "PORT", "CORS_ORIGINS"];
        process.stdout.write(keys.map((k) => (p[k] || "") + "\0").join(""));
    ') || die "backend/.env ni o'qib bo'lmadi."
    if printf '%s' "$F_NODE_ENV" | grep -qi 'production'; then
        refuse "backend/.env da NODE_ENV=production."
    fi
    if { [ -n "${DB_NAME:-}" ] && [ "$DB_NAME" != "$F_NAME" ]; } || { [ -n "${DB_USER:-}" ] && [ "$DB_USER" != "$F_USER" ]; }; then
        warn "Muhitdagi DB_* o'zgaruvchilari .env dan farq qiladi: skript .env dagilarni ishlatadi. Backend'ni DB_* siz terminalda ishga tushiring."
    fi
    DB_HOST="${F_HOST:-localhost}"
    DB_PORT="${F_PORT:-3306}"
    DB_USER="$F_USER"
    DB_PASSWORD="$F_PASSWORD"
    DB_NAME="$F_NAME"
    { [ -n "$DB_USER" ] && [ -n "$DB_NAME" ]; } || die "backend/.env da DB_USER yoki DB_NAME bo'sh. Qo'lda to'ldiring (skript .env ni o'zgartirmaydi)."
    APP_PORT="${F_APP_PORT:-5000}"
    [ "$APP_PORT" = "5000" ] || warn ".env dagi PORT=$APP_PORT, lekin lokal frontend backend'ni 5000-portda qidiradi."
    if [ -n "$F_CORS" ] && ! printf ',%s,' "$F_CORS" | tr -d ' ' | grep -qF ',http://localhost:8080,'; then
        warn ".env dagi CORS_ORIGINS da http://localhost:8080 yo'q: brauzer so'rovlari rad etiladi. Uni o'zingiz qo'shing."
    fi
else
    DB_HOST="${DB_HOST:-localhost}"
    DB_PORT="${DB_PORT:-3306}"
    DB_NAME="${DB_NAME:-internet_dokon}"
    APP_PORT=5000
    if [ -z "${DB_USER:-}" ]; then
        [ -t 0 ] || die "backend/.env yo'q va DB_USER berilmagan. Masalan: DB_USER=dokon_demo DB_PASSWORD=... ./scripts/setup-demo.sh"
        IFS= read -r -p "MySQL foydalanuvchi [root]: " DB_USER
        DB_USER="${DB_USER:-root}"
    fi
    if [ -z "${DB_PASSWORD+x}" ]; then
        DB_PASSWORD=""
        if [ -t 0 ]; then
            IFS= read -r -s -p "MySQL paroli (ko'rinmaydi; parolsiz bo'lsa Enter): " DB_PASSWORD
            echo
        fi
    fi
fi

[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || die "Baza nomi faqat harf, raqam va _ bo'lishi mumkin."
[[ "$DB_PORT" =~ ^[0-9]+$ ]] || die "DB_PORT raqam bo'lishi kerak."
case "$DB_HOST" in
    localhost|127.0.0.1|::1) ;;
    *) refuse "MySQL boshqa kompyuterda (DB_HOST=$DB_HOST). Demo faqat lokal baza uchun." ;;
esac
case "$DB_USER$DB_PASSWORD" in
    *$'\n'*|*$'\r'*) die "MySQL foydalanuvchi yoki parolda yangi qator bo'lmasin." ;;
esac

# Parol buyruq qatoriga tushmasin: vaqtinchalik 600 ruxsatli sozlama fayli, oxirida o'chiriladi.
MYCNF="$(mktemp)"
trap 'rm -f "$MYCNF"' EXIT
chmod 600 "$MYCNF"
# protocol=TCP: aks holda "localhost" da klient DB_PORT ga qaramay standart socket'dagi BOSHQA serverga ulanadi
S_HOST="$DB_HOST" S_PORT="$DB_PORT" S_USER="$DB_USER" S_PASSWORD="$DB_PASSWORD" node -e '
    const e = process.env;
    const q = (s) => "\"" + s.replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\"";
    process.stdout.write(["[client]", "protocol=TCP", "host=" + e.S_HOST, "port=" + e.S_PORT,
        "user=" + q(e.S_USER), "password=" + q(e.S_PASSWORD), "default-character-set=utf8mb4", ""].join("\n"));
' > "$MYCNF"
# --defaults-file: ~/.my.cnf dagi boshqa foydalanuvchi/parol aralashib qolmaydi (birinchi argument bo'lishi shart)
MYSQL=("$MYSQL_BIN" "--defaults-file=$MYCNF")
sql() { "${MYSQL[@]}" -N -B -e "$1"; }

if ! sql "SELECT 1" >/dev/null; then
    cat >&2 <<EOF

MySQL ga ulanib bo'lmadi ($DB_USER@$DB_HOST:$DB_PORT). MySQL/MariaDB ishlab turibdimi?
Linux'da root ko'pincha parol bilan kira olmaydi. Demo uchun alohida foydalanuvchi oching (PAROL o'rniga o'zingiznikini):
  sudo mysql -e "CREATE USER IF NOT EXISTS 'dokon_demo'@'localhost' IDENTIFIED BY 'PAROL'; GRANT ALL PRIVILEGES ON $DB_NAME.* TO 'dokon_demo'@'localhost';"
  DB_USER=dokon_demo ./scripts/setup-demo.sh
EOF
    if [ "$ENV_EXISTS" = 1 ]; then
        die "backend/.env dagi ma'lumotlar bilan ulanib bo'lmadi. Uni o'zingiz tuzating (skript .env ni o'zgartirmaydi)."
    fi
    die "Ulanish bo'lmadi. backend/.env yaratilmadi."
fi

# --- backend/.env (faqat yo'q bo'lsa; ulanish tekshirilgandan keyin) ---
if [ "$ENV_EXISTS" = 0 ]; then
    (cd "$BACKEND" && S_HOST="$DB_HOST" S_PORT="$DB_PORT" S_USER="$DB_USER" S_PASSWORD="$DB_PASSWORD" \
        S_NAME="$DB_NAME" S_CORS="$DEMO_CORS" node -e '
        const fs = require("fs");
        const e = process.env;
        const values = {
            PORT: "5000", DB_HOST: e.S_HOST, DB_PORT: e.S_PORT, DB_USER: e.S_USER, DB_PASSWORD: e.S_PASSWORD,
            DB_NAME: e.S_NAME, JWT_SECRET: require("crypto").randomBytes(48).toString("hex"),
            JWT_EXPIRES_IN: "7d", CORS_ORIGINS: e.S_CORS, NODE_ENV: ""
        };
        // Maxsus belgili qiymat ichida yo`q qo`shtirnoq turiga olinadi
        const quote = (s) => {
            if (/^[A-Za-z0-9_.,:\/@%+=-]*$/.test(s)) return s;
            const q = ["\x27", "`", "\""].find((c) => !s.includes(c));
            return q ? q + s + q : s;
        };
        let text = fs.readFileSync(".env.example", "utf8");
        for (const [key, value] of Object.entries(values)) {
            const line = key + "=" + quote(value);
            const re = new RegExp("^" + key + "=.*$", "m");
            text = re.test(text) ? text.replace(re, () => line) : text.replace(/\n?$/, () => "\n" + line + "\n");
        }
        const parsed = require("dotenv").parse(text);
        if (Object.entries(values).some(([k, v]) => parsed[k] !== v)) {
            console.error("XATO: parol yoki foydalanuvchi nomidagi belgilarni .env ga yozib bo`lmaydi. Soddaroq parol tanlang.");
            process.exit(1);
        }
        fs.writeFileSync(".env", text, { flag: "wx", mode: 0o600 });
        fs.chmodSync(".env", 0o600);
    ') || die "backend/.env yaratilmadi."
    say "backend/.env yaratildi (ruxsat 600, qiymatlar ekranga chiqarilmadi)"
fi

# --- 3. Baza: sxema yoki migratsiyalar ---
say "3/4 Baza: $DB_NAME"

# SQL fayldagi 'internet_dokon' nomi tanlangan baza nomiga almashtiriladi
render_sql() {
    sed -e "s/^CREATE DATABASE IF NOT EXISTS internet_dokon;/CREATE DATABASE IF NOT EXISTS $DB_NAME;/" \
        -e "s/^USE internet_dokon;/USE $DB_NAME;/" "$SQL_DIR/$1"
}
column_count() { # column_count JADVAL "'ustun1','ustun2'"
    sql "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='$DB_NAME' AND table_name='$1' AND column_name IN ($2)"
}
row_count() { sql "SELECT COUNT(*) FROM \`$DB_NAME\`.$1"; }

confirm() { # confirm "savol": faqat terminalda va aniq 'y'/'ha' javobida 0
    local answer
    [ -t 0 ] || return 1
    IFS= read -r -p "$1 [y/N]: " answer
    case "$answer" in y|Y|ha|Ha|HA) return 0 ;; esac
    return 1
}

BASE_TABLES="$(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME' AND table_name IN ('users','categories','products','cart_items','orders','order_items')")"
if [ "$BASE_TABLES" = 0 ]; then
    say "Jadvallar yaratilmoqda (schema.sql hamma migratsiyani o'z ichiga oladi)"
    render_sql schema.sql | "${MYSQL[@]}" || die "schema.sql qo'llanmadi (yuqoridagi MySQL xatosiga qarang)."
elif [ "$BASE_TABLES" != 6 ]; then
    die "'$DB_NAME' bazasida jadvallar to'liq emas ($BASE_TABLES/6). Bazani qo'lda tekshiring yoki boshqa DB_NAME tanlang."
else
    # Mavjud baza: faqat yetishmayotgan o'zgarishlarning migratsiyalari (tartib muhim)
    PENDING=""
    [ "$(column_count products "'seller_id'")" = 1 ] || PENDING="$PENDING migration_seller.sql"
    [ "$(column_count users "'seller_status'")" = 1 ] || PENDING="$PENDING migration_seller_status.sql"
    [ "$(sql "SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema='$DB_NAME' AND table_name='cart_items' AND index_name='uq_cart_user_product'")" != 0 ] \
        || PENDING="$PENDING migration_20261127_cart_unique.sql"
    [ "$(column_count users "'must_change_password','temp_password_expires_at'")" = 2 ] \
        || PENDING="$PENDING migration_20261216_must_change_password.sql"
    [ "$(column_count orders "'phone','address','comment','payment_method'")" = 4 ] \
        || PENDING="$PENDING migration_20261216_order_contact.sql"
    [ "$(column_count users "'shop_name'")" = 1 ] || PENDING="$PENDING migration_20261216_shop_name.sql"
    [ "$(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME' AND table_name='password_reset_requests'")" = 1 ] \
        || PENDING="$PENDING migration_20261217_reset_requests.sql"
    if [ -z "$PENDING" ]; then
        say "Jadvallar tayyor, migratsiya kerak emas"
    else
        if [ "$(row_count users)" != 0 ] || [ "$(row_count products)" != 0 ]; then
            warn "Bazada ma'lumot bor va u eski sxemada. Qo'llanadigan migratsiyalar:$PENDING"
            confirm "Bazani o'zgartirishga rozimisiz? (avval zaxira olgan bo'lsangiz yaxshi)" \
                || die "Migratsiya qo'llanmadi (tasdiq yo'q). Baza o'zgartirilmadi."
        fi
        for m in $PENDING; do
            say "Migratsiya: $m"
            render_sql "$m" | "${MYSQL[@]}" "$DB_NAME" || die "Migratsiya qo'llanmadi: $m"
        done
    fi
fi
if [ "$(row_count categories)" = 0 ]; then
    render_sql seed.sql | "${MYSQL[@]}" || die "seed.sql qo'llanmadi."
    say "Boshlang'ich kategoriyalar qo'shildi"
fi

# --- 4. Demo ma'lumot ---
say "4/4 Demo mahsulotlar"
PRODUCTS="$(row_count products)"
OTHER_PRODUCTS="$(sql "SELECT COUNT(*) FROM \`$DB_NAME\`.products p LEFT JOIN \`$DB_NAME\`.users u ON u.id = p.seller_id WHERE u.email IS NULL OR u.email <> '$DEMO_EMAIL'")"
OTHER_USERS="$(sql "SELECT COUNT(*) FROM \`$DB_NAME\`.users WHERE email <> '$DEMO_EMAIL'")"
SEED_DEMO=0
if [ "$PRODUCTS" = 0 ] && [ "$OTHER_USERS" = 0 ]; then
    SEED_DEMO=1
elif [ "$PRODUCTS" != 0 ] && [ "$OTHER_PRODUCTS" = 0 ]; then
    say "Demo mahsulotlar allaqachon bor ($PRODUCTS ta): qayta qo'shilmadi"
else
    warn "Baza bo'sh emas (mahsulot: $PRODUCTS, foydalanuvchi: $OTHER_USERS). Bu haqiqiy ma'lumot bo'lishi mumkin."
    if confirm "Shunga qaramay demo mahsulotlar qo'shilsinmi?"; then
        SEED_DEMO=1
    else
        say "Demo mahsulotlar qo'shilmadi (bazadagi ma'lumotga tegilmadi)"
    fi
fi
if [ "$SEED_DEMO" = 1 ]; then
    # Bitta tranzaksiya: o'rtada xato bo'lsa hech narsa qo'shilmay qoladi
    { echo "START TRANSACTION;"; render_sql seed_demo.sql; echo "COMMIT;"; } | "${MYSQL[@]}" \
        || die "seed_demo.sql qo'llanmadi."
    say "Demo mahsulotlar qo'shildi ($(row_count products) ta)"
fi

# --- Yakun ---
if ! S_PORT="$APP_PORT" node -e '
    const s = require("net").createServer();
    s.once("error", () => process.exit(1));
    s.listen(Number(process.env.S_PORT), "127.0.0.1", () => s.close());
' 2>/dev/null; then
    warn "Port $APP_PORT hozir band. Backend ishga tushishidan oldin uni bo'shating (yoki backend allaqachon ishlayapti)."
fi
if [ "$(uname -s)" = "Darwin" ]; then
    warn "macOS: 5000-portni AirPlay Receiver band qilishi mumkin (System Settings > General > AirDrop & Handoff da o'chiring)."
fi
command -v python3 >/dev/null 2>&1 || warn "python3 topilmadi: frontend'ni VS Code Live Server bilan oching (frontend/index.html)."

cat <<EOF

============================================================
Demo tayyor. Ikkita terminal oching:

  1-terminal (backend):
     cd "$BACKEND" && npm run dev

  2-terminal (frontend):
     cd "$ROOT/frontend" && python3 -m http.server 8080

  Brauzerda: http://localhost:8080   (0.0.0.0 manzilini emas, aynan shuni oching)

Admin kerak bo'lsa: saytda ro'yxatdan o'ting, so'ng README.md dagi "Birinchi admin" bo'limiga qarang.
============================================================
EOF
