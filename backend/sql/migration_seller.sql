-- ============================================
-- Sotuvchi (seller) roli va seller_id ustunini qo'shish uchun migratsiya fayli
-- Mavjud internet_dokon bazasini yangilash uchun ushbu faylni MySQL'da ishga tushiring:
-- USE internet_dokon;
-- SOURCE backend/sql/migration_seller.sql;
-- ============================================

USE internet_dokon;

-- 1. users jadvalidagi role ENUM ustuniga 'seller' qiymatini qo'shish
ALTER TABLE users
MODIFY COLUMN role ENUM('customer', 'seller', 'admin') DEFAULT 'customer';

-- 2. products jadvaliga seller_id ustunini va users(id) ga bog'lovchi foreign key qo'shish
ALTER TABLE products
ADD COLUMN seller_id INT AFTER category_id,
ADD CONSTRAINT fk_products_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE SET NULL;
