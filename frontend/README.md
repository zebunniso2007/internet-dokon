# Internet do'kon — Frontend

Oddiy HTML + CSS + vanilla JavaScript (framework yo'q, backend'ingiz bilan `fetch()` orqali gaplashadi).

## Fayllar

| Fayl | Vazifasi |
|---|---|
| `index.html` | Mahsulotlar ro'yxati (kategoriya bo'yicha filtr bilan) |
| `product.html` | Bitta mahsulot haqida batafsil, savatga qo'shish |
| `cart.html` | Savat, buyurtma berish |
| `login.html` / `register.html` | Kirish / ro'yxatdan o'tish |
| `orders.html` | Foydalanuvchining o'z buyurtmalari |
| `admin.html` | Mahsulot qo'shish, barcha buyurtmalar holatini boshqarish (faqat admin) |
| `js/api.js` | Backend bilan aloqa qiluvchi markaziy fayl, token saqlash |

## Ishga tushirish

1. Avval backend serverni ishga tushiring (`internet-dokon-backend`), u `http://localhost:5000` da ishlashi kerak.
2. API manzilini `js/config.js` o'zi tanlaydi (8080/5500 portda `:5000/api`, serverda `/api`). Backend portini o'zgartirgan bo'lsangiz, `config.js` ga to'liq manzil yozing.
3. Bu papkani ochish uchun eng sodda yo'l — VS Code'da **Live Server** kengaytmasi bilan `index.html`'ni oching (oddiy `file://` orqali ochsangiz, fetch so'rovlari ba'zan ishlamasligi mumkin).
4. Avval `register.html` orqali o'zingizga akkaunt oching, so'ng MySQL'da SQL orqali o'zingizni admin qiling:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'sizning@emailingiz.com';
   COMMIT;
   ```
5. Sahifani yangilab, "Admin" bo'limi ko'rinadi.
