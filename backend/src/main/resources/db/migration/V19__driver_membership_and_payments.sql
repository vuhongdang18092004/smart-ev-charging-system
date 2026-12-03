CREATE TABLE driver_memberships (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    free_remaining INTEGER NOT NULL DEFAULT 30 CHECK (free_remaining BETWEEN 0 AND 30),
    vip_remaining INTEGER NOT NULL DEFAULT 0 CHECK (vip_remaining BETWEEN 0 AND 30),
    next_reset_at TIMESTAMPTZ NOT NULL,
    vip_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO driver_memberships (user_id, next_reset_at)
SELECT id, anchor + (floor(extract(epoch FROM (now() - anchor)) / 2592000) + 1) * interval '720 hours'
FROM (
    SELECT id, least(coalesce(created_at, now()), now()) AS anchor
    FROM users WHERE role = 'driver' AND deleted_at IS NULL
) drivers;

CREATE TABLE membership_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    vip_price_vnd BIGINT NOT NULL CHECK (vip_price_vnd BETWEEN 1 AND 2147483647),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO membership_config (id, vip_price_vnd) VALUES (1, 10000);

CREATE SEQUENCE payment_order_code_seq START WITH 100001 MAXVALUE 2176782335;

CREATE TABLE payment_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    order_code BIGINT NOT NULL UNIQUE DEFAULT nextval('payment_order_code_seq'),
    payment_link_id VARCHAR(100) UNIQUE,
    amount_vnd BIGINT NOT NULL CHECK (amount_vnd BETWEEN 1 AND 2147483647),
    description VARCHAR(9) NOT NULL,
    status VARCHAR(25) NOT NULL CHECK (status IN
        ('CREATING','PENDING','PAID','CANCELLED','EXPIRED','FAILED','REVIEW_REQUIRED')),
    qr_code TEXT,
    checkout_url TEXT,
    transaction_reference VARCHAR(255),
    expires_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    fulfilled_at TIMESTAMPTZ,
    last_checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_payment_orders_open ON payment_orders(user_id)
    WHERE status IN ('CREATING','PENDING');
CREATE INDEX idx_payment_orders_user_history ON payment_orders(user_id, created_at DESC, id);
CREATE INDEX idx_payment_orders_status ON payment_orders(status, created_at DESC, id);
CREATE INDEX idx_payment_orders_created ON payment_orders(created_at DESC, id);
