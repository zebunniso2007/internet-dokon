-- ============================================
-- Boshlang'ich ma'lumotlar: faqat kategoriyalar
-- Ishga tushirish: mysql -u <user> -p < backend/sql/seed.sql
-- Takroriy ishga tushirish xavfsiz: categories.name UNIQUE,
-- INSERT IGNORE mavjud qatorlarni qayta qo'shmaydi.
-- ============================================

USE internet_dokon;

INSERT IGNORE INTO categories (name) VALUES
    ('Kiyim'),
    ('Oziq-ovqat'),
    ('Elektronika');
