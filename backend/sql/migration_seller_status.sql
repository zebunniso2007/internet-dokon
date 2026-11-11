-- Sotuvchilarni tasdiqlash tizimi uchun (mavjud bazada BIR MARTA ishga tushiriladi)
ALTER TABLE users
    ADD COLUMN seller_status ENUM('none','pending','approved','rejected') NOT NULL DEFAULT 'none';

-- Hozirgi sotuvchilar tasdiqlangan hisoblanadi
UPDATE users SET seller_status = 'approved' WHERE role = 'seller';
