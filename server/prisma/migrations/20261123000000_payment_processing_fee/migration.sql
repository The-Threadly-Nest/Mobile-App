ALTER TABLE payment_attempts ADD COLUMN "processingFee" numeric(17,2);
ALTER TABLE payment_attempts ADD CONSTRAINT payment_processing_fee_nonnegative CHECK ("processingFee" IS NULL OR "processingFee" >= 0);
