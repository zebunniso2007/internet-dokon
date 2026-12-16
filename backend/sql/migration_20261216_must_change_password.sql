-- ============================================
-- Admin bergan vaqtinchalik parol uchun: foydalanuvchi keyingi kirishda parolni
-- almashtirishi shart. Mavjud bazani yangilash uchun BIR MARTA ishga tushiring:
--   sudo mysql internet_dokon < backend/sql/migration_20261216_must_change_password.sql
-- Idempotent: ustun allaqachon bo'lsa xato bermaydi.
-- ============================================

SET @has_col = (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'must_change_password');
SET @ddl = IF(@has_col = 0,
              'ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER seller_status',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
