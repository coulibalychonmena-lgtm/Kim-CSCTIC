-- ============================================================
-- KIM / CSCTICAO - Migration 019 : canal de chaque échange (site web ou WhatsApp)
-- CHAT_LOGS.CHANNEL permet à l'administration de savoir d'où vient chaque conversation
-- (valeurs : 'web' ou 'whatsapp'). Les échanges déjà enregistrés sont tous du site web.
-- Idempotente : peut être rejouée sans risque.
-- ============================================================

ALTER TABLE CHAT_LOGS ADD COLUMN IF NOT EXISTS CHANNEL VARCHAR(16) NOT NULL DEFAULT 'web';

CREATE INDEX IF NOT EXISTS IDX_CHAT_LOGS_CHANNEL ON CHAT_LOGS (CHANNEL, CREATED_AT);
