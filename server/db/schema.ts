import { createHash } from 'node:crypto'
import { bestsellers, productCategories, productsByCategory } from '../../src/data.js'
import { DEFAULT_HOMEPAGE_CONTENT } from '../../src/admin/adminTypes.js'
import { parseRupeesToPaise } from '../domain/money.js'
import type { Migration } from './migrations.js'


const initialSchemaStatements = [
  "CREATE TABLE IF NOT EXISTS users (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    email VARCHAR(320) NOT NULL,\n    password_hash VARCHAR(255) NOT NULL,\n    role VARCHAR(16) NOT NULL DEFAULT 'customer',\n    email_verified_at TIMESTAMPTZ(3) NULL,\n    disabled_at TIMESTAMPTZ(3) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_users_email UNIQUE (email)\n  \n  )",
  "CREATE TABLE IF NOT EXISTS sessions (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    token_hash CHAR(64) NOT NULL,\n    user_id CHAR(36) NULL,\n    expires_at TIMESTAMPTZ(3) NOT NULL,\n    last_seen_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash),\n    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n  \n  )",
  "CREATE TABLE IF NOT EXISTS user_tokens (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    user_id CHAR(36) NOT NULL,\n    token_hash CHAR(64) NOT NULL,\n    purpose VARCHAR(24) NOT NULL,\n    expires_at TIMESTAMPTZ(3) NOT NULL,\n    used_at TIMESTAMPTZ(3) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_user_tokens_hash UNIQUE (token_hash),\n    CONSTRAINT fk_user_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n  \n  )",
  "CREATE TABLE IF NOT EXISTS addresses (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    user_id CHAR(36) NOT NULL,\n    recipient_name VARCHAR(160) NOT NULL,\n    phone VARCHAR(24) NOT NULL,\n    line1 VARCHAR(240) NOT NULL,\n    line2 VARCHAR(240) NOT NULL DEFAULT '',\n    city VARCHAR(120) NOT NULL,\n    state VARCHAR(120) NOT NULL,\n    postal_code VARCHAR(12) NOT NULL,\n    country_code CHAR(2) NOT NULL DEFAULT 'IN',\n    is_default SMALLINT NOT NULL DEFAULT 0,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n  \n  )",
  "CREATE TABLE IF NOT EXISTS media (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    storage_key VARCHAR(512) NOT NULL,\n    public_url VARCHAR(1024) NOT NULL,\n    mime_type VARCHAR(80) NOT NULL,\n    alt_text VARCHAR(300) NOT NULL DEFAULT '',\n    width INTEGER NULL,\n    height INTEGER NULL,\n    byte_size BIGINT NOT NULL DEFAULT 0,\n    is_bundled SMALLINT NOT NULL DEFAULT 0,\n    uploaded_by CHAR(36) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_media_storage_key UNIQUE (storage_key),\n    CONSTRAINT fk_media_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS products (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    handle VARCHAR(180) NOT NULL,\n    title VARCHAR(240) NOT NULL,\n    category VARCHAR(32) NOT NULL,\n    subtitle VARCHAR(300) NOT NULL DEFAULT '',\n    badge VARCHAR(120) NULL,\n    description TEXT NOT NULL,\n    vendor VARCHAR(160) NOT NULL DEFAULT 'Mausam Artwork',\n    status VARCHAR(16) NOT NULL DEFAULT 'draft',\n    media_id CHAR(36) NULL,\n    image_url VARCHAR(1024) NULL,\n    image_alt VARCHAR(300) NULL,\n    specs_json TEXT NOT NULL,\n    featured SMALLINT NOT NULL DEFAULT 0,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    published_at TIMESTAMPTZ(3) NULL,\n    CONSTRAINT uq_products_handle UNIQUE (handle),\n    CONSTRAINT fk_products_media FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS product_variants (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    product_id CHAR(36) NOT NULL,\n    title VARCHAR(180) NOT NULL DEFAULT 'Standard',\n    sku VARCHAR(100) NULL,\n    price_paise BIGINT NOT NULL,\n    compare_at_paise BIGINT NULL,\n    stock_quantity INTEGER NOT NULL DEFAULT 0,\n    is_active SMALLINT NOT NULL DEFAULT 1,\n    options_json TEXT NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_variants_sku UNIQUE (sku),\n    CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE\n  \n  )",
  "CREATE TABLE IF NOT EXISTS carts (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    session_id CHAR(36) NOT NULL,\n    user_id CHAR(36) NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'active',\n    revision INTEGER NOT NULL DEFAULT 0,\n    expires_at TIMESTAMPTZ(3) NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_carts_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,\n    CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS cart_lines (\n    cart_id CHAR(36) NOT NULL,\n    variant_id CHAR(36) NOT NULL,\n    quantity INTEGER NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    PRIMARY KEY (cart_id, variant_id),\n    CONSTRAINT fk_cart_lines_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,\n    CONSTRAINT fk_cart_lines_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS orders (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    order_number VARCHAR(40) NOT NULL,\n    user_id CHAR(36) NULL,\n    session_id CHAR(36) NULL,\n    cart_id CHAR(36) NULL,\n    email VARCHAR(320) NOT NULL,\n    phone VARCHAR(24) NOT NULL,\n    currency CHAR(3) NOT NULL DEFAULT 'INR',\n    subtotal_paise BIGINT NOT NULL,\n    shipping_paise BIGINT NOT NULL,\n    tax_paise BIGINT NOT NULL DEFAULT 0,\n    total_paise BIGINT NOT NULL,\n    payment_status VARCHAR(24) NOT NULL DEFAULT 'pending',\n    fulfillment_status VARCHAR(24) NOT NULL DEFAULT 'unfulfilled',\n    address_snapshot TEXT NOT NULL,\n    items_snapshot TEXT NOT NULL,\n    tracking_number VARCHAR(120) NULL,\n    tracking_url VARCHAR(512) NULL,\n    shipped_at TIMESTAMPTZ(3) NULL,\n    delivered_at TIMESTAMPTZ(3) NULL,\n    cancelled_at TIMESTAMPTZ(3) NULL,\n    cancellation_reason VARCHAR(500) NULL,\n    notes VARCHAR(1000) NOT NULL DEFAULT '',\n    inventory_exception SMALLINT NOT NULL DEFAULT 0,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_orders_number UNIQUE (order_number),\n    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,\n    CONSTRAINT fk_orders_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL,\n    CONSTRAINT fk_orders_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS order_items (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    order_id CHAR(36) NOT NULL,\n    product_id CHAR(36) NULL,\n    variant_id CHAR(36) NULL,\n    product_title VARCHAR(240) NOT NULL,\n    variant_title VARCHAR(180) NOT NULL,\n    handle VARCHAR(180) NOT NULL,\n    sku VARCHAR(100) NULL,\n    quantity INTEGER NOT NULL,\n    unit_price_paise BIGINT NOT NULL,\n    line_total_paise BIGINT NOT NULL,\n    image_url VARCHAR(1024) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,\n    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,\n    CONSTRAINT fk_order_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS checkout_attempts (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    order_id CHAR(36) NOT NULL,\n    cart_id CHAR(36) NOT NULL,\n    cart_revision INTEGER NOT NULL,\n    quote_fingerprint CHAR(64) NOT NULL,\n    receipt VARCHAR(40) NOT NULL,\n    razorpay_order_id VARCHAR(64) NULL,\n    status VARCHAR(24) NOT NULL DEFAULT 'pending',\n    amount_paise BIGINT NOT NULL,\n    reservation_expires_at TIMESTAMPTZ(3) NOT NULL,\n    last_reconciled_at TIMESTAMPTZ(3) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_checkout_receipt UNIQUE (receipt),\n    CONSTRAINT uq_checkout_razorpay_order UNIQUE (razorpay_order_id),\n    CONSTRAINT fk_checkout_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_checkout_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS payment_records (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    checkout_attempt_id CHAR(36) NOT NULL,\n    razorpay_payment_id VARCHAR(64) NOT NULL,\n    status VARCHAR(24) NOT NULL,\n    amount_paise BIGINT NOT NULL,\n    currency CHAR(3) NOT NULL DEFAULT 'INR',\n    captured_at TIMESTAMPTZ(3) NULL,\n    raw_status VARCHAR(64) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_payment_razorpay_id UNIQUE (razorpay_payment_id),\n    CONSTRAINT fk_payment_attempt FOREIGN KEY (checkout_attempt_id) REFERENCES checkout_attempts(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS inventory_reservations (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    checkout_attempt_id CHAR(36) NOT NULL,\n    variant_id CHAR(36) NOT NULL,\n    quantity INTEGER NOT NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'reserved',\n    expires_at TIMESTAMPTZ(3) NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_reservation_attempt_variant UNIQUE (checkout_attempt_id, variant_id),\n    CONSTRAINT fk_reservation_attempt FOREIGN KEY (checkout_attempt_id) REFERENCES checkout_attempts(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_reservation_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS inventory_movements (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    variant_id CHAR(36) NOT NULL,\n    order_id CHAR(36) NULL,\n    actor_user_id CHAR(36) NULL,\n    movement_type VARCHAR(32) NOT NULL,\n    quantity_delta INT NOT NULL,\n    reference VARCHAR(160) NOT NULL DEFAULT '',\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_inventory_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,\n    CONSTRAINT fk_inventory_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS refund_records (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    payment_record_id CHAR(36) NOT NULL,\n    razorpay_refund_id VARCHAR(64) NOT NULL,\n    amount_paise BIGINT NOT NULL,\n    status VARCHAR(24) NOT NULL,\n    restocked_at TIMESTAMPTZ(3) NULL,\n    raw_status VARCHAR(64) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_refund_razorpay_id UNIQUE (razorpay_refund_id),\n    CONSTRAINT fk_refunds_payment FOREIGN KEY (payment_record_id) REFERENCES payment_records(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS webhook_events (\n    event_id VARCHAR(128) NOT NULL PRIMARY KEY,\n    payload_hash CHAR(64) NOT NULL,\n    event_type VARCHAR(80) NOT NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'received',\n    last_error VARCHAR(1000) NULL,\n    received_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    processed_at TIMESTAMPTZ(3) NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS content_records (\n    content_key VARCHAR(80) NOT NULL PRIMARY KEY,\n    payload_json TEXT NOT NULL,\n    revision INTEGER NOT NULL DEFAULT 1,\n    updated_by CHAR(36) NULL,\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_content_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS site_settings (\n    setting_key VARCHAR(80) NOT NULL PRIMARY KEY,\n    value_json TEXT NOT NULL,\n    revision INTEGER NOT NULL DEFAULT 1,\n    updated_by CHAR(36) NULL,\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS newsletter_subscriptions (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    email VARCHAR(320) NOT NULL,\n    unsubscribe_token_hash CHAR(64) NOT NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'subscribed',\n    subscribed_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    unsubscribed_at TIMESTAMPTZ(3) NULL,\n    CONSTRAINT uq_newsletter_email UNIQUE (email),\n    CONSTRAINT uq_newsletter_token_hash UNIQUE (unsubscribe_token_hash)\n  \n  )",
  "CREATE TABLE IF NOT EXISTS audit_log (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    actor_user_id CHAR(36) NULL,\n    action VARCHAR(80) NOT NULL,\n    target_type VARCHAR(80) NOT NULL,\n    target_id VARCHAR(80) NOT NULL,\n    change_json TEXT NULL,\n    request_ip_hash CHAR(64) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE TABLE IF NOT EXISTS background_jobs (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    job_key VARCHAR(191) NOT NULL,\n    job_type VARCHAR(80) NOT NULL,\n    payload_json TEXT NOT NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'queued',\n    attempts INTEGER NOT NULL DEFAULT 0,\n    available_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    locked_until TIMESTAMPTZ(3) NULL,\n    locked_by VARCHAR(120) NULL,\n    last_error VARCHAR(1000) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_background_job_key UNIQUE (job_key)\n  \n  )",
  "CREATE TABLE IF NOT EXISTS email_outbox (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    notification_key VARCHAR(191) NOT NULL,\n    recipient VARCHAR(320) NOT NULL,\n    template_key VARCHAR(80) NOT NULL,\n    payload_json TEXT NOT NULL,\n    status VARCHAR(16) NOT NULL DEFAULT 'queued',\n    attempts INTEGER NOT NULL DEFAULT 0,\n    available_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    locked_until TIMESTAMPTZ(3) NULL,\n    locked_by VARCHAR(120) NULL,\n    last_error VARCHAR(1000) NULL,\n    sent_at TIMESTAMPTZ(3) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_email_notification_key UNIQUE (notification_key)\n  \n  )",
  "CREATE TABLE IF NOT EXISTS auth_rate_limits (\n    key_hash CHAR(64) NOT NULL PRIMARY KEY,\n    window_started_at TIMESTAMPTZ(3) NOT NULL,\n    attempts INTEGER NOT NULL DEFAULT 0,\n    blocked_until TIMESTAMPTZ(3) NULL,\n    updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)\n  \n  )",
  "CREATE TABLE IF NOT EXISTS guest_order_tokens (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    order_id CHAR(36) NOT NULL,\n    token_hash CHAR(64) NOT NULL,\n    expires_at TIMESTAMPTZ(3) NOT NULL,\n    revoked_at TIMESTAMPTZ(3) NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_guest_order_token_hash UNIQUE (token_hash),\n    CONSTRAINT fk_guest_order_tokens_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE\n  \n  )",
  "CREATE INDEX IF NOT EXISTS idx_users_role_created ON users (role, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_user_expires ON sessions (user_id, expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions (expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_user_tokens_user_purpose ON user_tokens (user_id, purpose, expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses (user_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_products_visibility ON products (status, category, updated_at)",
  "CREATE INDEX IF NOT EXISTS idx_products_featured ON products (featured, status)",
  "CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants (product_id)",
  "CREATE INDEX IF NOT EXISTS idx_carts_session_status ON carts (session_id, status, expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_carts_user_status ON carts (user_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (payment_status, fulfillment_status, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id)",
  "CREATE INDEX IF NOT EXISTS idx_checkout_cart_revision_status ON checkout_attempts (cart_id, cart_revision, status)",
  "CREATE INDEX IF NOT EXISTS idx_checkout_status_expiry ON checkout_attempts (status, reservation_expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_payment_attempt_status ON payment_records (checkout_attempt_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_reservation_expiry_status ON inventory_reservations (status, expires_at)",
  "CREATE INDEX IF NOT EXISTS idx_inventory_variant_created ON inventory_movements (variant_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_inventory_order ON inventory_movements (order_id)",
  "CREATE INDEX IF NOT EXISTS idx_refunds_payment ON refund_records (payment_record_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_webhook_status_received ON webhook_events (status, received_at)",
  "CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscriptions (status, subscribed_at)",
  "CREATE INDEX IF NOT EXISTS idx_audit_target_created ON audit_log (target_type, target_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_log (actor_user_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_background_jobs_claim ON background_jobs (status, available_at, locked_until)",
  "CREATE INDEX IF NOT EXISTS idx_email_outbox_claim ON email_outbox (status, available_at, locked_until)",
  "CREATE INDEX IF NOT EXISTS idx_auth_limits_blocked ON auth_rate_limits (blocked_until)",
  "CREATE INDEX IF NOT EXISTS idx_guest_order_tokens_expiry ON guest_order_tokens (order_id, expires_at)",
  "CREATE OR REPLACE FUNCTION mausam_set_updated_at() RETURNS TRIGGER\n      LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = CURRENT_TIMESTAMP; RETURN NEW; END; $$",
  "DROP TRIGGER IF EXISTS trg_users_updated_at ON users",
  "CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_addresses_updated_at ON addresses",
  "CREATE TRIGGER trg_addresses_updated_at BEFORE UPDATE ON addresses FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_products_updated_at ON products",
  "CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON product_variants",
  "CREATE TRIGGER trg_product_variants_updated_at BEFORE UPDATE ON product_variants FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_carts_updated_at ON carts",
  "CREATE TRIGGER trg_carts_updated_at BEFORE UPDATE ON carts FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_cart_lines_updated_at ON cart_lines",
  "CREATE TRIGGER trg_cart_lines_updated_at BEFORE UPDATE ON cart_lines FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders",
  "CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_checkout_attempts_updated_at ON checkout_attempts",
  "CREATE TRIGGER trg_checkout_attempts_updated_at BEFORE UPDATE ON checkout_attempts FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_payment_records_updated_at ON payment_records",
  "CREATE TRIGGER trg_payment_records_updated_at BEFORE UPDATE ON payment_records FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_inventory_reservations_updated_at ON inventory_reservations",
  "CREATE TRIGGER trg_inventory_reservations_updated_at BEFORE UPDATE ON inventory_reservations FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_refund_records_updated_at ON refund_records",
  "CREATE TRIGGER trg_refund_records_updated_at BEFORE UPDATE ON refund_records FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_content_records_updated_at ON content_records",
  "CREATE TRIGGER trg_content_records_updated_at BEFORE UPDATE ON content_records FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON site_settings",
  "CREATE TRIGGER trg_site_settings_updated_at BEFORE UPDATE ON site_settings FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_background_jobs_updated_at ON background_jobs",
  "CREATE TRIGGER trg_background_jobs_updated_at BEFORE UPDATE ON background_jobs FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_email_outbox_updated_at ON email_outbox",
  "CREATE TRIGGER trg_email_outbox_updated_at BEFORE UPDATE ON email_outbox FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
  "DROP TRIGGER IF EXISTS trg_auth_rate_limits_updated_at ON auth_rate_limits",
  "CREATE TRIGGER trg_auth_rate_limits_updated_at BEFORE UPDATE ON auth_rate_limits FOR EACH ROW EXECUTE FUNCTION mausam_set_updated_at()",
]

const refundRestockStatements = [
  "CREATE TABLE IF NOT EXISTS refund_restock_items (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    refund_record_id CHAR(36) NOT NULL,\n    order_id CHAR(36) NOT NULL,\n    variant_id CHAR(36) NOT NULL,\n    actor_user_id CHAR(36) NULL,\n    quantity INTEGER NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_refund_restock_variant UNIQUE (refund_record_id, variant_id),\n    CONSTRAINT fk_refund_restock_refund FOREIGN KEY (refund_record_id) REFERENCES refund_records(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_refund_restock_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_refund_restock_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT,\n    CONSTRAINT fk_refund_restock_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL\n  \n  )",
  "CREATE INDEX IF NOT EXISTS idx_refund_restock_order_variant ON refund_restock_items (order_id, variant_id)",
]

const catalogueSchemaStatements = [
  "CREATE TABLE IF NOT EXISTS product_images (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    product_id CHAR(36) NOT NULL,\n    media_id CHAR(36) NOT NULL,\n    position INTEGER NOT NULL,\n    alt_text VARCHAR(300) NOT NULL DEFAULT '',\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_product_images_product_media UNIQUE (product_id, media_id),\n    CONSTRAINT uq_product_images_product_position UNIQUE (product_id, position),\n    CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,\n    CONSTRAINT fk_product_images_media FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE TABLE IF NOT EXISTS media_derivatives (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    media_id CHAR(36) NOT NULL,\n    derivative_kind VARCHAR(16) NOT NULL,\n    storage_key VARCHAR(512) NOT NULL,\n    public_url VARCHAR(1024) NOT NULL,\n    mime_type VARCHAR(80) NOT NULL DEFAULT 'image/webp',\n    width INTEGER NOT NULL,\n    height INTEGER NOT NULL,\n    byte_size BIGINT NOT NULL,\n    sha256 CHAR(64) NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_media_derivatives_media_kind UNIQUE (media_id, derivative_kind),\n    CONSTRAINT fk_media_derivatives_media FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE\n  \n  )",
  "CREATE TABLE IF NOT EXISTS catalogue_imports (\n    id CHAR(36) NOT NULL PRIMARY KEY,\n    namespace VARCHAR(80) NOT NULL,\n    source_key VARCHAR(191) NOT NULL,\n    product_id CHAR(36) NOT NULL,\n    manifest_sha256 CHAR(64) NOT NULL,\n    source_images_sha256 CHAR(64) NOT NULL,\n    pipeline_version VARCHAR(80) NOT NULL,\n    completed_at TIMESTAMPTZ(3) NOT NULL,\n    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    CONSTRAINT uq_catalogue_imports_namespace_source UNIQUE (namespace, source_key),\n    CONSTRAINT uq_catalogue_imports_product UNIQUE (product_id),\n    CONSTRAINT fk_catalogue_imports_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT\n  \n  )",
  "CREATE INDEX IF NOT EXISTS idx_product_images_media ON product_images (media_id)",
  "CREATE INDEX IF NOT EXISTS idx_media_derivatives_storage_key ON media_derivatives (storage_key)",
]

const dataImportLedgerStatements = [
  "CREATE TABLE IF NOT EXISTS migration_import_rows (\n    source_sha256 CHAR(64) NOT NULL,\n    table_name VARCHAR(63) NOT NULL,\n    record_key_sha256 CHAR(64) NOT NULL,\n    row_sha256 CHAR(64) NOT NULL,\n    outcome VARCHAR(16) NOT NULL CHECK (outcome IN ('inserted', 'identical')),\n    imported_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),\n    PRIMARY KEY (source_sha256, table_name, record_key_sha256)\n  )",
]

const updatedAtFunctionSearchPathStatement = "CREATE OR REPLACE FUNCTION mausam_set_updated_at() RETURNS TRIGGER\n      LANGUAGE plpgsql\n      SET search_path = pg_catalog\n      AS $$ BEGIN NEW.updated_at = CURRENT_TIMESTAMP; RETURN NEW; END; $$"

export const migrations: readonly Migration[] = [
  {
    id: "0001_initial_commerce_schema",
    source: initialSchemaStatements.join('\n'),
    async up(connection) { for (const statement of initialSchemaStatements) await connection.query(statement) },
  },
  {
    id: "0002_refund_restock_audit",
    source: refundRestockStatements.join('\n'),
    async up(connection) { for (const statement of refundRestockStatements) await connection.query(statement) },
  },
  {
    id: "0003_separate_order_refund_status",
    source: "ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_status VARCHAR(24) NOT NULL DEFAULT 'none'",
    async up(connection) { await connection.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_status VARCHAR(24) NOT NULL DEFAULT 'none'") },
  },
  {
    id: "0004_product_image_galleries_and_catalogue_imports",
    source: catalogueSchemaStatements.join('\n'),
    async up(connection) { for (const statement of catalogueSchemaStatements) await connection.query(statement) },
  },
  {
    id: "0005_data_import_ledger",
    source: dataImportLedgerStatements.join('\n'),
    async up(connection) { for (const statement of dataImportLedgerStatements) await connection.query(statement) },
  },
  {
    id: "0006_lock_updated_at_function_search_path",
    source: updatedAtFunctionSearchPathStatement,
    async up(connection) { await connection.query(updatedAtFunctionSearchPathStatement) },
  },
]

function stableId(value: string): string {
  const bytes = createHash('sha256').update(`mausam-artwork:${value}`).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function getBundledMediaUrls(): string[] {
  return [...new Set([
    ...productCategories.map((category) => category.coverImage),
    ...Object.values(productsByCategory).flatMap((products) => products.map((product) => product.image)),
    '/images/logo.webp',
    '/images/logo-icon.webp',
    '/images/logo.png',
    '/images/og-image.jpg',
    '/images/products/hero-lifestyle.webp',
    '/images/hero-bouquet-backdrop.webp',
    '/images/products/editorial-bedside.webp',
    '/images/products/editorial-dinner.webp',
    '/images/products/editorial-spa.webp',
    '/images/products/editorial-nook.webp',
  ])]
}

async function seedBundledMedia(pool: import('../db/pool.js').Pool): Promise<Map<string, string>> {
  const mediaIds = new Map<string, string>()
  for (const url of getBundledMediaUrls()) {
    const id = stableId(`media:${url}`)
    mediaIds.set(url, id)
    const mimeType = url.endsWith('.png') ? 'image/png' : url.endsWith('.jpg') || url.endsWith('.jpeg')
      ? 'image/jpeg'
      : 'image/webp'
    await pool.query(
      `INSERT INTO media (id, storage_key, public_url, mime_type, alt_text, is_bundled)
       VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING`,
      [id, `bundled:${url}`, url, mimeType, url.split('/').at(-1)?.replace(/[-.]/g, ' ') ?? 'Mausam Artwork image'],
    )
  }
  return mediaIds
}

async function seedProducts(pool: import('../db/pool.js').Pool, mediaIds: Map<string, string>): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  for (const product of Object.values(productsByCategory).flat()) {
    const productId = stableId(`product:${product.id}`)
    const variantId = stableId(`variant:${product.id}:standard`)
    const mediaId = mediaIds.get(product.image) ?? null
    const amountString = product.price.replace(/[^\d.]/g, '')
    const pricePaise = parseRupeesToPaise(amountString)
    ids.set(product.id, productId)

    await pool.query(
      `INSERT INTO products
       (id, handle, title, category, subtitle, badge, description, vendor, status, media_id, image_url, image_alt, specs_json, featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Mausam Artwork', 'draft', ?, ?, ?, ?, 0) ON CONFLICT (id) DO NOTHING`,
      [productId, product.id, product.name, product.category, product.subtitle, product.badge ?? null,
        product.description, mediaId, product.image, product.name, JSON.stringify(product.specs)],
    )
    await pool.query(
      `INSERT INTO product_variants (id, product_id, title, sku, price_paise, stock_quantity, options_json)
       VALUES (?, ?, 'Standard', ?, ?, 0, '{}') ON CONFLICT (id) DO NOTHING`,
      [variantId, productId, `${product.id}-standard`, pricePaise],
    )
  }
  return ids
}

async function seedHomepage(pool: import('../db/pool.js').Pool, mediaIds: Map<string, string>, productIds: Map<string, string>): Promise<void> {
  const content = structuredClone(DEFAULT_HOMEPAGE_CONTENT)
  const heroMediaId = mediaIds.get('/images/products/hero-lifestyle.webp')
  if (heroMediaId) {
    content.hero.image = {
      id: heroMediaId,
      url: '/images/products/hero-lifestyle.webp',
      altText: 'Mausam Artwork artisanal candles and floral keepsakes',
    }
  }
  const editorialUrls = [
    '/images/products/editorial-bedside.webp',
    '/images/products/editorial-dinner.webp',
    '/images/products/editorial-spa.webp',
    '/images/products/editorial-nook.webp',
  ]
  content.editorial.moments = content.editorial.moments.map((moment, index) => {
    const url = editorialUrls[index]
    const id = url ? mediaIds.get(url) : undefined
    return id && url ? { ...moment, image: { id, url, altText: moment.label } } : moment
  })
  content.featuredProductIds = bestsellers.flatMap((bestseller) => {
    const product = Object.values(productsByCategory).flat().find((candidate) => candidate.image === bestseller.image)
    const productId = product ? productIds.get(product.id) : undefined
    return productId ? [productId] : []
  })

  const [existingRows] = await pool.query<Array<import('../db/pool.js').RowDataPacket & { content_key: string }>>(
    'SELECT content_key FROM content_records WHERE content_key = ? LIMIT 1',
    ['homepage'],
  )
  if (existingRows.length > 0) return

  await pool.query('UPDATE products SET featured = 0')
  for (const productId of content.featuredProductIds) {
    await pool.query('UPDATE products SET featured = 1 WHERE id = ?', [productId])
  }
  await pool.query(
    'INSERT INTO content_records (content_key, payload_json, revision) VALUES (?, ?, 1) ON CONFLICT (content_key) DO NOTHING',
    ['homepage', JSON.stringify(content)],
  )
}

export async function seedInitialData(pool: import('../db/pool.js').Pool): Promise<void> {
  const mediaIds = await seedBundledMedia(pool)
  const productIds = await seedProducts(pool, mediaIds)
  await seedHomepage(pool, mediaIds, productIds)

  const defaults = [
    ['shipping', { enabled: true, flatRatePaise: 0, freeShippingThresholdPaise: null, serviceRegions: ['IN'], allowedPostalCodes: [] }],
    ['tax', { inclusive: true, rateBasisPoints: 0 }],
    ['contact', { email: '', phone: '', whatsapp: '' }],
    ['policies', { shipping: '', returns: '', privacy: '', terms: '' }],
  ] as const
  for (const [key, value] of defaults) {
    await pool.query(
      'INSERT INTO site_settings (setting_key, value_json, revision) VALUES (?, ?, 1) ON CONFLICT (setting_key) DO NOTHING',
      [key, JSON.stringify(value)],
    )
  }
}
