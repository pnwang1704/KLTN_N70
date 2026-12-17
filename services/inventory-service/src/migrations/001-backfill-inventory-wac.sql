-- Migration Backfill an toàn cho Đợt 1 (Inventory WAC & UoM)
-- Idempotent: có thể chạy lại nhiều lần không ảnh hưởng dữ liệu đã cập nhật

UPDATE ingredient
SET "conversionFactor" = 1
WHERE "conversionFactor" IS NULL OR "conversionFactor" <= 0;

UPDATE stock s
SET "averageCost" = COALESCE(i."costPerUnit", 0)
FROM ingredient i
WHERE s."ingredientId"::text = i.id::text
  AND (s."averageCost" IS NULL OR s."averageCost" = 0);

DELETE FROM inventory_settings a USING inventory_settings b
WHERE a.id > b.id AND a."branchId" IS NULL AND b."branchId" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_settings_global
ON inventory_settings ((1)) WHERE "branchId" IS NULL;

INSERT INTO inventory_settings (id, "branchId", "defaultAllowedVariancePercent", "expiryWarningDays", "requireApprovalForStocktake", "requireApprovalForWastage", "updatedBy")
SELECT gen_random_uuid(), NULL, 3.00, 5, true, false, 'SYSTEM_SEED'
WHERE NOT EXISTS (SELECT 1 FROM inventory_settings WHERE "branchId" IS NULL);
