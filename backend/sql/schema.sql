-- ============================================
-- Internet do'kon tizimi - MySQL jadvallari
-- Yangi baza yaratish uchun: sudo mysql < sql/schema.sql
-- Jadvallar aniq utf8mb4 (emoji va o'zbek harflari uchun). Mavjud bazalarga TA'SIR QILMAYDI:
-- bu fayl faqat yangi baza uchun, mavjud jadvallar o'zgarmaydi va hech qanday konvertatsiya yo'q.
-- ============================================

CREATE DATABASE IF NOT EXISTS internet_dokon;
USE internet_dokon;

CREATE TABLE users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    full_name     VARCHAR(150) NOT NULL,
    email         VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('customer', 'seller', 'admin') DEFAULT 'customer',
    seller_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none',
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    temp_password_expires_at DATETIME NULL,
    shop_name     VARCHAR(60) NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE categories (
    id   INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    description VARCHAR(1000),
    price       DECIMAL(10,2) NOT NULL,
    stock_qty   INT DEFAULT 0,
    category_id INT,
    image_url   VARCHAR(500),
    seller_id   INT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id),
    FOREIGN KEY (seller_id) REFERENCES users(id)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cart_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    product_id INT NOT NULL,
    quantity   INT DEFAULT 1,
    UNIQUE KEY uq_cart_user_product (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orders (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    total_price DECIMAL(10,2) NOT NULL,
    phone          VARCHAR(20) NOT NULL,
    address        VARCHAR(300) NOT NULL,
    `comment`      VARCHAR(500) NULL,
    payment_method ENUM('cash') NOT NULL DEFAULT 'cash',
    status      ENUM('pending','paid','shipped','completed','cancelled') DEFAULT 'pending',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL,
    product_id INT NOT NULL,
    quantity   INT NOT NULL,
    price      DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Parol tiklash so'rovlari (foydalanuvchi o'zi tiklay olmaydi; admin vaqtinchalik parol beradi)
CREATE TABLE password_reset_requests (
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
