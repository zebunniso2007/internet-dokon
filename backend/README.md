# Internet do'kon tizimi — Backend (MySQL versiyasi)

Node.js + Express + MySQL. Struktura va API yo'llar Oracle versiyasi bilan bir xil — faqat ma'lumotlar bazasi qatlami almashtirildi.

## Ishga tushirish

1. **MySQL o'rnatilgan bo'lishi kerak** (masalan XAMPP/WAMP tarkibida, yoki alohida MySQL Server + MySQL Workbench).

2. Paketlarni o'rnating:
   ```
   npm install
   ```

3. `sql/schema.sql` faylini MySQL Workbench yoki `mysql` konsolida ishga tushiring — bu avtomatik `internet_dokon` bazasini va jadvallarni yaratadi.

4. `.env.example`'dan nusxa olib `.env` qiling, `DB_USER`/`DB_PASSWORD` ni moslang (standart XAMPP'da odatda `root` va bo'sh parol).

5. Ishga tushiring:
   ```
   npm run dev
   ```

6. Tekshirish: `http://localhost:5000/`

## Diqqat: frontend bilan farqi

Oracle versiyasida ustun nomlari katta harflarda qaytgan edi (`p.NAME`, `p.PRICE`...). **MySQL'da ustun nomlari aynan schema'dagidek — kichik harfda** qaytadi (`p.name`, `p.price`...).

Shuning uchun frontend'dagi JS fayllarini ham shunga moslab yangiladim — pastdagi `internet-dokon-frontend-mysql.zip`'ni torting, u aynan shu backend bilan ishlaydi.

Birinchi admin yaratish avvalgidek:
```sql
UPDATE users SET role = 'admin' WHERE email = 'sizning@emailingiz.com';
```
