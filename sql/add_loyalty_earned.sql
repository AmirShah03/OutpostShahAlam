-- Loyalty reward flag: 1 point per RM10 spent when the customer does NOT
-- claim a loyalty discount. Set once when staff approves the order.

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS loyalty_earned BOOLEAN NOT NULL DEFAULT false;
