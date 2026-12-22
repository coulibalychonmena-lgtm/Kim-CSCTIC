import { createHmac, timingSafeEqual } from 'node:crypto';

/** Longueur maximale d'un message texte WhatsApp. */
export const WHATSAPP_MAXIMUM_TEXT_LENGTH = 4096;

/**
 * Vérifie l'en-tête « X-Hub-Signature-256 » envoyé par Meta (« sha256=<empreinte> »).
 * L'empreinte est un HMAC-SHA256 du corps brut, calculé avec la clé secrète de l'application.
 */
export function isSignatureValid({ rawBody, signatureHeader, appSecret }) {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`);
  const received = Buffer.from(String(signatureHeader));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/**
 * Extrait les messages texte entrants d'un appel Meta.
 * Renvoie [{ messageId, senderId, senderName, text, phoneNumberId }] ; ignore les accusés de réception (statuts) et les médias.
 */
export function extractIncomingTextMessages(payload) {
  if (payload?.object !== 'whatsapp_business_account') return [];
  const found = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== 'messages') continue;
      const value = change.value || {};
      const names = new Map((value.contacts || []).map((contact) => [contact.wa_id, contact.profile?.name || null]));
      for (const message of value.messages || []) {
        if (message.type !== 'text' || !message.text?.body || !message.id || !message.from) continue;
        found.push({
          messageId: message.id,
          senderId: message.from,
          senderName: names.get(message.from) || null,
          text: message.text.body,
          phoneNumberId: value.metadata?.phone_number_id || null,
        });
      }
    }
  }
  return found;
}

/** Extrait les messages non textuels (image, audio, etc.) pour répondre poliment qu'ils ne sont pas pris en charge. */
export function extractUnsupportedMessages(payload) {
  if (payload?.object !== 'whatsapp_business_account') return [];
  const found = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const message of value.messages || []) {
        if (message.type !== 'text' && message.id && message.from) found.push({ messageId: message.id, senderId: message.from, phoneNumberId: value.metadata?.phone_number_id || null });
      }
    }
  }
  return found;
}

/** Convertit le Markdown de Kim en mise en forme WhatsApp (*gras*, _italique_, liens en clair, pas de titres). */
export function markdownToWhatsApp(markdown) {
  return String(markdown || '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')                       // titres -> gras
    .replace(/\*\*(.+?)\*\*/g, '*$1*')                          // **gras** -> *gras*
    .replace(/__(.+?)__/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 : $2') // [texte](url) -> texte : url
    .replace(/^\s*[-*]\s+/gm, '• ')                             // puces
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Découpe un long texte en messages de 4096 caractères au plus, en coupant de préférence sur un saut de ligne. */
export function splitForWhatsApp(text, maximumLength = WHATSAPP_MAXIMUM_TEXT_LENGTH) {
  const chunks = [];
  let remaining = String(text || '');
  while (remaining.length > maximumLength) {
    let cut = remaining.lastIndexOf('\n', maximumLength);
    if (cut < maximumLength / 2) cut = remaining.lastIndexOf(' ', maximumLength);
    if (cut < maximumLength / 2) cut = maximumLength;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/** Lien « wa.me » qui ouvre la conversation WhatsApp avec le Centre (le texte prérempli est facultatif). */
export function buildWhatsAppLink(publicNumber, prefilledText = '') {
  const digits = String(publicNumber || '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}${prefilledText ? `?text=${encodeURIComponent(prefilledText)}` : ''}`;
}

/** Identifiant de conversation Kim pour un numéro WhatsApp : « wa- » + empreinte du numéro (le numéro lui-même n'est pas l'identifiant). */
export function sessionIdForWhatsAppSender(senderId, hashFunction) {
  return `wa-${hashFunction(senderId).slice(0, 40)}`;
}
