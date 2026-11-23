ALTER TABLE payment_attempts ADD COLUMN "estimatedFee" numeric(17,2), ADD COLUMN "paymentMethod" text;
ALTER TABLE payment_attempts ADD CONSTRAINT payment_estimated_fee_nonnegative CHECK ("estimatedFee" IS NULL OR "estimatedFee" >= 0);
