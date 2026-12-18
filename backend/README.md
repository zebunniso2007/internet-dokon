# Internet do'kon tizimi — Backend (MySQL versiyasi)

Node.js + Express + MySQL (baza nomi: `internet_dokon`).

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

**MySQL'da ustun nomlari aynan schema'dagidek — kichik harfda** qaytadi (`p.name`, `p.price`...).

Frontend shu nomlarga moslangan va shu repodagi `../frontend/` papkasida turibdi (alohida arxiv yuklab olish shart emas). API hujjati: [API.md](../API.md), ishga tushirish: [README.md](../README.md).

Birinchi admin yaratish avvalgidek:
```sql
UPDATE users SET role = 'admin' WHERE email = 'sizning@emailingiz.com';
```
