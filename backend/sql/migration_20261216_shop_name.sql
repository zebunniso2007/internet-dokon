-- ============================================
-- WP-9: sotuvchining do'kon nomi (users.shop_name, ixtiyoriy, 3-60 belgi).
-- Mavjud bazani yangilash uchun BIR MARTA ishga tushiring:
--   sudo mysql internet_dokon < backend/sql/migration_20261216_shop_name.sql
-- Idempotent: ustun allaqachon bo'lsa xato bermaydi. Ma'lumotni o'zgartirmaydi/o'chirmaydi.
-- ============================================

SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'shop_name');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE users ADD COLUMN shop_name VARCHAR(60) NULL',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
