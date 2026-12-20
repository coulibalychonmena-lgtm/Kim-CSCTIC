-- ============================================================
-- KIM / CSCTICAO - Migration 018 : canal WhatsApp (API Cloud de Meta)
-- WHATSAPP_PROCESSED_MESSAGES : identifiants des messages déjà traités (Meta renvoie un appel tant qu'il n'a pas reçu « 200 » :
--                               sans cette table, Kim répondrait deux fois au même message)
-- WHATSAPP_CONTACTS           : conversation Kim <-> numéro WhatsApp (sert à envoyer la réponse d'un agent du Centre)
-- Idempotente : peut être rejouée sans risque.
-- ============================================================

CREATE TABLE IF NOT EXISTS WHATSAPP_PROCESSED_MESSAGES (
  MESSAGE_ID    VARCHAR(200)  PRIMARY KEY,
  PROCESSED_AT  TIMESTAMPTZ   DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS WHATSAPP_CONTACTS (
  SESSION_ID       VARCHAR(64)   PRIMARY KEY,
  WHATSAPP_ID      VARCHAR(32)   NOT NULL,
  DISPLAY_NAME     VARCHAR(150),
  FIRST_MESSAGE_AT TIMESTAMPTZ   DEFAULT NOW(),
  LAST_MESSAGE_AT  TIMESTAMPTZ   DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS IDX_WHATSAPP_PROCESSED_AT ON WHATSAPP_PROCESSED_MESSAGES (PROCESSED_AT);

-- Même protection que les autres tables : l'API publique de Supabase reste bloquée.
ALTER TABLE WHATSAPP_PROCESSED_MESSAGES ENABLE ROW LEVEL SECURITY;
ALTER TABLE WHATSAPP_CONTACTS           ENABLE ROW LEVEL SECURITY;
