#!/usr/bin/env python3
"""
make-demo-images.py: demo mahsulotlar uchun oddiy rasmlar yasaydi (frontend/assets/demo/*.jpg).

Har rasm: 800x600 JPEG, kategoriya rangidagi fon, o'rtada mahsulot nomi (katta matn).
Internetdan hech narsa yuklanmaydi; rasmlarni shu skript o'zi chizadi.

Ishlatish (loyiha ildizidan):
    python3 -I scripts/make-demo-images.py

Talab: faqat Pillow (PIL). Pillow loyiha bog'liqligi EMAS (backend/package.json ga tegishli emas),
u faqat shu skript uchun kerak: `pip install Pillow` (yoki tizimda tayyor bo'lsa shuni ishlating).
Shrift: DejaVu Sans Bold (o'zbekcha ʻ va ʼ harflarini chiqaradi). Yo'li FONT_PATHS ichida.

Ro'yxat (PRODUCTS) backend/sql/seed_demo.sql dagi mahsulotlar bilan bir xil:
slug = fayl nomi (/assets/demo/<slug>.jpg). Yangi mahsulot qo'shsangiz, ikkala joyga yozing.
"""
import os
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("Pillow topilmadi. O'rnating: pip install Pillow")

W, H = 800, 600
MAX_BYTES = 150 * 1024  # har fayl shundan kichik bo'lishi shart

# Loyiha ranglari (CLAUDE.md "Dizayn tizimi")
KREM = (243, 230, 211)     # #F3E6D3
ANOR = (155, 44, 34)       # #9B2C22
FERUZA = (42, 157, 143)    # #2A9D8F
OLTIN = (233, 196, 106)    # #E9C46A
TOQ_MATN = (90, 26, 18)    # #5A1A12

# Kategoriya -> (fon, matn rangi, burchak bezagi rangi)
CATEGORY_STYLE = {
    "Elektronika": (FERUZA, (255, 255, 255), OLTIN),
    "Kiyim": (ANOR, KREM, OLTIN),
    "Oziq-ovqat": (OLTIN, TOQ_MATN, ANOR),
}

FONT_PATHS = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "DejaVuSans-Bold.ttf",
]

# (slug, nom, kategoriya): seed_demo.sql bilan bir xil
PRODUCTS = [
    ("simsiz-quloqchin", "Simsiz quloqchin", "Elektronika"),
    ("planshet-10-dyuym", "Planshet 10 dyuymli", "Elektronika"),
    ("quvvat-banki-20000", "Quvvat banki 20000 mAh", "Elektronika"),
    ("aqlli-soat", "Aqlli soat", "Elektronika"),
    ("bluetooth-karnay", "Bluetooth karnay", "Elektronika"),
    ("mexanik-klaviatura", "Mexanik klaviatura", "Elektronika"),
    ("paxta-futbolka", "Erkaklar paxta futbolkasi", "Kiyim"),
    ("ipak-romol", "Atlas naqshli ipak ro'mol", "Kiyim"),
    ("qishki-kurtka", "Erkaklar qishki kurtkasi", "Kiyim"),
    ("jinsi-shim", "Klassik jinsi shim", "Kiyim"),
    ("bolalar-sport-kostyumi", "Bolalar sport kostyumi", "Kiyim"),
    ("jun-sviter", "Ayollar jun sviteri", "Kiyim"),
    ("samarqand-noni", "Samarqand noni", "Oziq-ovqat"),
    ("quritilgan-orik", "Quritilgan o'rik (kuraga)", "Oziq-ovqat"),
    ("tabiiy-asal", "Tabiiy tog' asali", "Oziq-ovqat"),
    ("yongoq-magzi", "Yong'oq mag'zi", "Oziq-ovqat"),
    ("ozbek-qora-choy", "O'zbek qora choyi", "Oziq-ovqat"),
    ("qora-mayiz", "Qora mayiz", "Oziq-ovqat"),
]

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "assets", "demo")


def load_font(size):
    """Mavjud birinchi shriftni berilgan o'lchamda yuklaydi; topilmasa to'xtaydi."""
    for path in FONT_PATHS:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    sys.exit("DejaVu Sans Bold shrifti topilmadi (FONT_PATHS ni tekshiring)")


def typographic(text):
    """ASCII tutuq belgisini o'zbekcha ʻ (oʻ, gʻ) ga almashtiradi: chiroyliroq chiqadi."""
    return text.replace("'", "\u02bb")


def wrap(draw, text, font, max_width):
    """Matnni so'zlar bo'yicha qatorlarga bo'ladi, har qator max_width dan oshmaydi."""
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=font) <= max_width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def fit_text(draw, text, max_width, max_height):
    """Matn sig'adigan eng katta shriftni tanlaydi. Qaytaradi: (shrift, qatorlar, qator balandligi)."""
    for size in range(76, 27, -2):
        font = load_font(size)
        lines = wrap(draw, text, font, max_width)
        line_h = int(size * 1.25)
        too_wide = any(draw.textlength(ln, font=font) > max_width for ln in lines)
        if not too_wide and len(lines) * line_h <= max_height:
            return font, lines, line_h
    font = load_font(28)
    return font, wrap(draw, text, font, max_width), 35


def make_image(name, category):
    """Bitta 800x600 rasm yasaydi: kategoriya foni, ichki ramka, bezak va o'rtada nom."""
    bg, fg, accent = CATEGORY_STYLE[category]
    img = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(img)
    # Ichki ramka (krem, ingichka) va burchak bezaklari
    d.rounded_rectangle((28, 28, W - 28, H - 28), radius=24, outline=KREM, width=3)
    for cx, cy in ((28, 28), (W - 28, 28), (28, H - 28), (W - 28, H - 28)):
        d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), fill=accent)
    # Yuqorida kategoriya nomi (kichik), pastda do'kon belgisi
    small = load_font(30)
    cat_text = category.upper()
    d.text((W / 2, 92), cat_text, font=small, fill=accent if bg != OLTIN else ANOR, anchor="mm")
    d.line((W / 2 - 60, 124, W / 2 + 60, 124), fill=accent, width=4)
    d.text((W / 2, H - 80), "SAKURA  \u2022  demo", font=small, fill=fg, anchor="mm")
    # Markazda mahsulot nomi
    font, lines, line_h = fit_text(d, typographic(name), W - 160, 280)
    top = H / 2 - len(lines) * line_h / 2 + 4
    for i, ln in enumerate(lines):
        d.text((W / 2, top + i * line_h + line_h / 2), ln, font=font, fill=fg, anchor="mm")
    return img


def save_under_limit(img, path):
    """JPEG ni sifatni pasaytirib saqlaydi, toki hajm MAX_BYTES dan kichik bo'lguncha. Qaytaradi: hajm (bayt)."""
    for quality in (88, 82, 76, 70, 64, 58, 50):
        img.save(path, "JPEG", quality=quality, optimize=True, progressive=True)
        size = os.path.getsize(path)
        if size < MAX_BYTES:
            return size
    sys.exit(f"{path}: {size} bayt, {MAX_BYTES} dan katta")


def main():
    """Papkani yaratadi va ro'yxatdagi hamma rasmlarni yasaydi (mavjudlarini qayta yozadi)."""
    os.makedirs(OUT_DIR, exist_ok=True)
    biggest = 0
    for slug, name, category in PRODUCTS:
        path = os.path.join(OUT_DIR, slug + ".jpg")
        size = save_under_limit(make_image(name, category), path)
        biggest = max(biggest, size)
        print(f"{slug}.jpg  {size / 1024:.1f} KB")
    print(f"Jami {len(PRODUCTS)} ta rasm, eng kattasi {biggest / 1024:.1f} KB")


if __name__ == "__main__":
    main()
