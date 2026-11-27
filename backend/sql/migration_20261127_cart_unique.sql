-- Savatda bir foydalanuvchi + bir mahsulot = bitta qator.
-- 1) takroriy qatorlarni birlashtirish (miqdorlar qo'shiladi), 2) UNIQUE indeks.
UPDATE cart_items c
JOIN (SELECT MIN(id) AS keep_id, user_id, product_id, SUM(quantity) AS total
      FROM cart_items GROUP BY user_id, product_id HAVING COUNT(*) > 1) d
  ON d.user_id = c.user_id AND d.product_id = c.product_id AND c.id = d.keep_id
SET c.quantity = d.total;

DELETE c FROM cart_items c
JOIN (SELECT MIN(id) AS keep_id, user_id, product_id
      FROM cart_items GROUP BY user_id, product_id HAVING COUNT(*) > 1) d
  ON d.user_id = c.user_id AND d.product_id = c.product_id AND c.id <> d.keep_id;

-- Idempotent: indeks allaqachon bo'lsa (qo'lda qo'llangan bo'lsa) xato bermaydi
SET @has_idx = (SELECT COUNT(*) FROM information_schema.statistics
                WHERE table_schema = DATABASE() AND table_name = 'cart_items' AND index_name = 'uq_cart_user_product');
SET @ddl = IF(@has_idx = 0,
              'ALTER TABLE cart_items ADD UNIQUE KEY uq_cart_user_product (user_id, product_id)',
              'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
