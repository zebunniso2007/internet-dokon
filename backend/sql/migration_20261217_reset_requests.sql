-- ============================================
-- Parol tiklash so'rovlari jadvali (password_reset_requests).
-- Mavjud bazani yangilash uchun BIR MARTA ishga tushiring:
--   sudo mysql internet_dokon < backend/sql/migration_20261217_reset_requests.sql
-- Idempotent: jadval bo'lsa tegmaydi. Mavjud ma'lumotni o'zgartirmaydi/o'chirmaydi.
-- ============================================

CREATE TABLE IF NOT EXISTS password_reset_requests (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    email      VARCHAR(190) NOT NULL,
    user_id    INT NULL,
    status     ENUM('open', 'done') NOT NULL DEFAULT 'open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    handled_at DATETIME NULL,
    INDEX idx_reset_status_created (status, created_at),
    INDEX idx_reset_email_status (email, status),
    INDEX idx_reset_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
