-- Stock reservation: temporarily deducted when customer pays, cleared on staff approval,
-- returned to available stock when staff rejects / order cancelled.

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS reserved_stock INTEGER NOT NULL DEFAULT 0;

ALTER TABLE product_sizes
    ADD COLUMN IF NOT EXISTS reserved_stock INTEGER NOT NULL DEFAULT 0;

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS stock_reserved BOOLEAN NOT NULL DEFAULT false;
