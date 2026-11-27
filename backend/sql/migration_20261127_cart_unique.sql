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

ALTER TABLE cart_items ADD UNIQUE KEY uq_cart_user_product (user_id, product_id);
