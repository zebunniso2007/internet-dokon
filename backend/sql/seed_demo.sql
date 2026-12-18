-- ############################################################
-- # DIQQAT! Bu faylni JONLI (production) serverda ishga      #
-- # tushirmang. Faqat lokal/sinov bazasi uchun.              #
-- ############################################################
-- ============================================
-- Demo ma'lumot: 18 ta mahsulot, 3 kategoriya, demo sotuvchi
-- Ishga tushirish: mysql -u <user> -p < backend/sql/seed_demo.sql
-- (avval schema.sql ishga tushirilgan bo'lishi kerak)
--
-- Takroriy ishga tushirish xavfsiz va takror qo'shmaydi:
--   - kategoriyalar: categories.name UNIQUE + INSERT IGNORE (bor bo'lsa qayta ishlatiladi);
--   - demo sotuvchi: email bo'yicha WHERE NOT EXISTS;
--   - mahsulot: (nom + demo sotuvchi) bo'yicha WHERE NOT EXISTS.
--
-- Demo sotuvchi (demo_seller): kirish IMKONSIZ. password_hash haqiqiy bcrypt xesh emas,
-- shuning uchun hech qanday parol mos kelmaydi (bcrypt.compare doim false). Haqiqiy
-- sotuvchilarga tegilmaydi: demo mahsulotlar alohida akkauntga bog'langan.
-- Do'kon nomi (shop_name) saytda sotuvchi nomi sifatida ko'rinadi: "Sakura demo".
--
-- Rasmlar: loyiha ichida, frontend/assets/demo/<nom>.jpg (nisbiy yo'l /assets/demo/...).
-- Ularni scripts/make-demo-images.py yasaydi; tashqi havola ishlatilmaydi.
-- ============================================

SET NAMES utf8mb4;
USE internet_dokon;

INSERT IGNORE INTO categories (name) VALUES
    ('Elektronika'),
    ('Kiyim'),
    ('Oziq-ovqat');

-- Demo sotuvchi: bor bo'lsa qo'shilmaydi
INSERT INTO users (full_name, email, password_hash, role, seller_status, shop_name)
SELECT 'Demo sotuvchi', 'demo_seller@demo.invalid', '!kirish-imkonsiz-demo-akkaunt', 'seller', 'approved', 'Sakura demo'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'demo_seller@demo.invalid');


-- Elektronika
INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Simsiz quloqchin', 'Bluetooth 5.3 simsiz quloqchin, zaryad qutisi bilan. Bir zaryadda 6 soat, quti bilan 24 soatgacha ishlaydi.', 189000, 25,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/simsiz-quloqchin.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Simsiz quloqchin' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Planshet 10 dyuymli', '10 dyuymli ekranli planshet: 4 GB operativ xotira, 64 GB xotira, ikkita kamera. O''qish va video ko''rish uchun qulay.', 1850000, 8,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/planshet-10-dyuym.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Planshet 10 dyuymli' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Quvvat banki 20000 mAh', 'Sig''imi 20000 mAh bo''lgan quvvat banki. Ikkita USB chiqish, telefonni 4-5 marta to''liq zaryadlaydi.', 245000, 30,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/quvvat-banki-20000.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Quvvat banki 20000 mAh' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Aqlli soat', 'Qadam, yurak urishi va uyquni kuzatadigan aqlli soat. Suvga chidamli, zaryadi 7 kungacha yetadi.', 420000, 15,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/aqlli-soat.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Aqlli soat' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Bluetooth karnay', 'Ixcham simsiz Bluetooth karnay: toza va baland tovush, 12 soat ishlaydi, sayohatga olib yurish qulay.', 159000, 20,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/bluetooth-karnay.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Bluetooth karnay' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Mexanik klaviatura', 'Yoritilgan tugmali mexanik klaviatura. Tugmalar bosilishi aniq, ish va o''yin uchun mos.', 335000, 12,
       (SELECT id FROM categories WHERE name = 'Elektronika'), '/assets/demo/mexanik-klaviatura.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Mexanik klaviatura' AND p.seller_id = s.id);


-- Kiyim
INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Erkaklar paxta futbolkasi', '100% paxtadan tikilgan erkaklar futbolkasi. Yumshoq, terni yaxshi shimadi, yozgi kunlar uchun qulay.', 89000, 40,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/paxta-futbolka.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Erkaklar paxta futbolkasi' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Atlas naqshli ipak ro''mol', 'An''anaviy atlas naqshli ipak ro''mol. Yorqin ranglar, yumshoq mato, sovg''a sifatida ham yaxshi.', 129000, 22,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/ipak-romol.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Atlas naqshli ipak ro''mol' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Erkaklar qishki kurtkasi', 'Issiq astarli erkaklar qishki kurtkasi. Shamol va qorga chidamli, kapyushonli, -15 darajagacha yetarli.', 499000, 14,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/qishki-kurtka.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Erkaklar qishki kurtkasi' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Klassik jinsi shim', 'Klassik kesimdagi jinsi shim. Zich va bardoshli mato, har kunlik kiyish uchun qulay.', 215000, 30,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/jinsi-shim.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Klassik jinsi shim' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Bolalar sport kostyumi', 'Bolalar uchun yumshoq paxtali sport kostyumi: kofta va shim. Maktab va sayr uchun qulay.', 175000, 18,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/bolalar-sport-kostyumi.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Bolalar sport kostyumi' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Ayollar jun sviteri', 'Ayollar uchun issiq jun sviter, yumshoq va tanani qitiqlamaydi. Qish faslida kundalik kiyishga mos.', 259000, 16,
       (SELECT id FROM categories WHERE name = 'Kiyim'), '/assets/demo/jun-sviter.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Ayollar jun sviteri' AND p.seller_id = s.id);


-- Oziq-ovqat
INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Samarqand noni', 'Tandirda yopilgan, yaxshi pishgan Samarqand noni, 4 dona. Har kuni ertalab yangi yopiladi.', 12000, 60,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/samarqand-noni.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Samarqand noni' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Quritilgan o''rik (kuraga)', 'Quyoshda quritilgan tabiiy o''rik (kuraga), 500 g. Shakar qo''shilmagan, shirin va yumshoq.', 45000, 35,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/quritilgan-orik.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Quritilgan o''rik (kuraga)' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Tabiiy tog'' asali', 'Tog'' gullaridan yig''ilgan tabiiy asal, 1 kg shisha idishda. Qo''shimchasiz, sof asal.', 120000, 20,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/tabiiy-asal.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Tabiiy tog'' asali' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Yong''oq mag''zi', 'Tozalangan yong''oq mag''zi, 500 g. Salat, shirinlik yoki shunchaki yeyish uchun yaxshi.', 85000, 25,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/yongoq-magzi.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Yong''oq mag''zi' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'O''zbek qora choyi', 'Xushbo''y o''zbek qora choyi, 250 g qadoqda. Quyuq rang va mayin ta''m beradi.', 28000, 45,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/ozbek-qora-choy.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'O''zbek qora choyi' AND p.seller_id = s.id);

INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
SELECT 'Qora mayiz', 'Quyoshda quritilgan urug''siz qora mayiz, 1 kg. Shirin, ovqat va shirinliklarga qo''shish mumkin.', 65000, 30,
       (SELECT id FROM categories WHERE name = 'Oziq-ovqat'), '/assets/demo/qora-mayiz.jpg', s.id
FROM users s
WHERE s.email = 'demo_seller@demo.invalid'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.name = 'Qora mayiz' AND p.seller_id = s.id);
