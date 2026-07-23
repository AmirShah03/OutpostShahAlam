-- Seed 40 products with sizes (S, M, L, XL) x 50 stock each
-- Each size price_adjustment: S=0, M=2, L=4, XL=6

-- ===== 1. UNIFORMS =====
INSERT INTO products (id, name, description, price, category, stock_quantity, is_active, created_at, updated_at) VALUES
(gen_random_uuid(), 'School Uniform Set', 'Complete school uniform set - shirt and pants', 89.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Sports Uniform', 'Breathable sports uniform for PE classes', 69.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Scout Uniform', 'Official scout uniform with badges placement', 99.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Police Uniform', 'Cadet police full uniform set', 109.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Fire & Rescue Uniform', 'Fire and rescue cadet uniform', 119.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Red Crescent (BSMM) Uniform', 'BSMM official uniform set', 99.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'St. John Ambulance Uniform', 'St. John Ambulance official uniform', 99.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Civil Defence (APM) Uniform', 'APM cadet uniform set', 109.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Girl Guides Uniform', 'Girl Guides official uniform', 94.90, 'Uniform', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Prefect Uniform', 'Prefect uniform with tie and badges', 89.90, 'Uniform', 200, true, NOW(), NOW());

-- ===== 2. ACCESSORIES =====
INSERT INTO products (id, name, description, price, category, stock_quantity, is_active, created_at, updated_at) VALUES
(gen_random_uuid(), 'School Belt', 'Adjustable school belt, black', 19.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Tie', 'Striped school tie, one size', 15.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Name Tag', 'Custom embroidered name tag', 12.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Badge', 'Sew-on school badge/crest', 8.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Beret', 'Official beret cap for uniform', 25.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Peak Cap', 'Peak cap with school logo', 22.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Shoulder Epaulettes', 'Epaulettes for uniform shirts', 14.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Lanyard', 'ID card lanyard with clip', 7.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Whistle with Lanyard', 'Metal whistle with lanyard', 9.90, 'Accessories', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Rank Insignia / Shoulder Patch', 'Rank insignia patches for uniforms', 11.90, 'Accessories', 200, true, NOW(), NOW());

-- ===== 3. BOOTS =====
INSERT INTO products (id, name, description, price, category, stock_quantity, is_active, created_at, updated_at) VALUES
(gen_random_uuid(), 'Black Leather School Shoes', 'Classic black leather school shoes', 79.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Scout Boots', 'Durable brown scout boots', 129.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Police Tactical Boots', 'Black tactical boots for cadet police', 149.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Fire Boots', 'Safety fire-resistant boots', 159.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'APM Combat Boots', 'Civil defence combat boots', 139.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'BSMM Parade Boots', 'BSMM official parade boots', 134.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'St. John Parade Boots', 'St. John Ambulance parade boots', 134.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Waterproof Outdoor Boots', 'Waterproof boots for outdoor activities', 169.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Safety Boots', 'Steel-toe safety boots', 179.90, 'Boots', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Military Style Boots', 'Classic military style combat boots', 144.90, 'Boots', 200, true, NOW(), NOW());

-- ===== 4. T-SHIRTS =====
INSERT INTO products (id, name, description, price, category, stock_quantity, is_active, created_at, updated_at) VALUES
(gen_random_uuid(), 'School House T-Shirt', 'House system t-shirt with house colour', 29.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Sports Day T-Shirt', 'Sports day event t-shirt', 32.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Club T-Shirt', 'Custom club/team t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Scout Activity T-Shirt', 'Scout movement activity t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Police Training T-Shirt', 'Cadet police PT/training t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'Cadet Fire Training T-Shirt', 'Fire cadet training t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'BSMM Training T-Shirt', 'BSMM training activity t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'St. John Training T-Shirt', 'St. John training t-shirt', 34.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Event T-Shirt', 'School event/concert t-shirt', 29.90, 'Tshirt', 200, true, NOW(), NOW()),
(gen_random_uuid(), 'School Alumni T-Shirt', 'Alumni reunion t-shirt', 35.90, 'Tshirt', 200, true, NOW(), NOW());

-- ===== ADD SIZES FOR ALL PRODUCTS (S, M, L, XL each with 50 stock) =====
DO $$
DECLARE
    prod RECORD;
BEGIN
    FOR prod IN SELECT id FROM products LOOP
        INSERT INTO product_sizes (id, product_id, size, stock_quantity, price_adjustment, created_at, updated_at) VALUES
        (gen_random_uuid(), prod.id, 'S', 50, 0, NOW(), NOW()),
        (gen_random_uuid(), prod.id, 'M', 50, 2, NOW(), NOW()),
        (gen_random_uuid(), prod.id, 'L', 50, 4, NOW(), NOW()),
        (gen_random_uuid(), prod.id, 'XL', 50, 6, NOW(), NOW());
    END LOOP;
END $$;
