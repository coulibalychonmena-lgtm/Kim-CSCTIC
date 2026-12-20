import { env } from '../config/environment.js';
import { query } from '../config/database.js';
import { AppError } from '../middlewares/error.middleware.js';
import { markdownToWhatsApp, splitForWhatsApp } from '../utils/whatsapp-message-format.js';

const graphUrl = (phoneNumberId) => `https://graph.facebook.com/${env.whatsapp.graphApiVersion}/${phoneNumberId}/messages`;

export const canSendWhatsAppMessages = () => Boolean(env.whatsapp.accessToken && env.whatsapp.phoneNumberId);

async function postToGraphApi(body, phoneNumberId) {
  const response = await fetch(graphUrl(phoneNumberId), {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.whatsapp.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new AppError(502, `Meta a refusé l'envoi (code ${response.status}) : ${details.slice(0, 300)}`);
  }
  return response.json();
}

/**
 * Envoie un texte (Markdown de Kim converti) à un numéro WhatsApp, en plusieurs messages s'il dépasse 4096 caractères.
 * Sans WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID : mode démonstration, le texte est seulement écrit dans les journaux.
 */
export async function sendWhatsAppText({ to, markdown, phoneNumberId = env.whatsapp.phoneNumberId }) {
  const chunks = splitForWhatsApp(markdownToWhatsApp(markdown));
  if (!canSendWhatsAppMessages() || !phoneNumberId) {
    console.warn(`[WHATSAPP] envoi simulé (WHATSAPP_ACCESS_TOKEN ou WHATSAPP_PHONE_NUMBER_ID manquant) → ${chunks.join(' / ').slice(0, 200)}`);
    return { sent: false, simulated: true };
  }
  for (const chunk of chunks) await postToGraphApi({ to, type: 'text', text: { body: chunk, preview_url: false } }, phoneNumberId);
  console.log(`[WHATSAPP] réponse envoyée à Meta (${chunks.length} message(s)).`);
  return { sent: true, simulated: false };
}

/** Coche « lu » (deux traits bleus) le message reçu : le contact voit que Kim travaille sur sa réponse. Échec sans conséquence. */
export async function markWhatsAppMessageAsRead({ messageId, phoneNumberId = env.whatsapp.phoneNumberId }) {
  if (!canSendWhatsAppMessages() || !phoneNumberId) return;
  await postToGraphApi({ status: 'read', message_id: messageId }, phoneNumberId).catch((error) => console.warn('[WHATSAPP] accusé de lecture non envoyé :', error.message));
}

export const isWhatsAppSession = (sessionId) => String(sessionId || '').startsWith('wa-');

/** Numéro WhatsApp d'une conversation (réponse d'un agent du Centre depuis l'administration). */
export async function findWhatsAppRecipient(sessionId) {
  const [contact] = await query('SELECT WHATSAPP_ID FROM WHATSAPP_CONTACTS WHERE SESSION_ID = ?', [sessionId]);
  return contact?.whatsapp_id || null;
}
