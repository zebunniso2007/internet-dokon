-- Buyurtmaga yetkazib berish ma'lumotlari: telefon, manzil, izoh va to'lov usuli.
-- Mavjud buyurtmalarga hech narsa o'chirilmaydi. Eski qatorlarda telefon va manzil
-- yo'q bo'lgani uchun "-" qo'yiladi (NOT NULL ishlashi uchun).
-- Idempotent: ustun allaqachon bo'lsa, o'sha qadam o'tkazib yuboriladi.

-- 1) Ustunlarni qo'shish (yo'q bo'lsa). Avval NULL, keyin to'ldirib NOT NULL qilinadi.
SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'phone');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE orders ADD COLUMN phone VARCHAR(20) NULL AFTER total_price',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'address');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE orders ADD COLUMN address VARCHAR(300) NULL AFTER phone',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'comment');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE orders ADD COLUMN `comment` VARCHAR(500) NULL AFTER address',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'payment_method');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE orders ADD COLUMN payment_method ENUM(\'cash\') NOT NULL DEFAULT \'cash\' AFTER `comment`',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2) Eski qatorlarga placeholder: telefon va manzil bo'sh bo'lsa "-"
UPDATE orders SET phone = '-' WHERE phone IS NULL;
UPDATE orders SET address = '-' WHERE address IS NULL;

-- 3) NOT NULL qilish (qayta ishlatilsa ham xato bermaydi)
ALTER TABLE orders
    MODIFY phone VARCHAR(20) NOT NULL,
    MODIFY address VARCHAR(300) NOT NULL;
