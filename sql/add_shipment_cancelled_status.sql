-- Allow 'cancelled' as a valid shipment status (needed when staff approves order cancellations)
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_status_check;
ALTER TABLE shipments ADD CONSTRAINT shipments_status_check
    CHECK (status IN ('pending', 'packed', 'out_for_delivery', 'delivered', 'cancelled'));
