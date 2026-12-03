ALTER TABLE payment_orders
    ADD COLUMN bank_bin VARCHAR(20),
    ADD COLUMN account_number VARCHAR(50),
    ADD COLUMN account_name VARCHAR(255),
    ADD COLUMN confirmation_email_status VARCHAR(20),
    ADD COLUMN confirmation_email_sent_at TIMESTAMPTZ,
    ADD CONSTRAINT chk_payment_confirmation_status CHECK (
        confirmation_email_status IN ('NOT_REQUESTED', 'PENDING', 'SENT', 'FAILED', 'SKIPPED')
    ),
    ADD CONSTRAINT chk_payment_confirmation_sent_at CHECK (
        (confirmation_email_status IS NOT DISTINCT FROM 'SENT') = (confirmation_email_sent_at IS NOT NULL)
    );

ALTER TABLE payment_orders ALTER COLUMN confirmation_email_status SET DEFAULT 'NOT_REQUESTED';
