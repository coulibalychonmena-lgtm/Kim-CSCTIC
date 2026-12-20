import { createHash } from 'node:crypto';
import { env } from '../config/environment.js';
import { query } from '../config/database.js';
import { AppError } from '../middlewares/error.middleware.js';
import { noticeText } from '../utils/chat-notices.js';
import { extractIncomingTextMessages, extractUnsupportedMessages, sessionIdForWhatsAppSender } from '../utils/whatsapp-message-format.js';
import { handleMessage } from './chat.service.js';
import { sendWhatsAppText, markWhatsAppMessageAsRead } from './whatsapp-sender.service.js';

const hashSender = (senderId) => createHash('sha256').update(`${env.jwtSecret}|wa|${senderId}`).digest('hex');

const UNSUPPORTED_MESSAGE_REPLY = {
  fr: "Je ne lis pour l'instant que les messages écrits. Pouvez-vous me poser votre question par écrit ?",
  en: 'I can only read text messages for now. Could you write your question?',
};

/** Retient le message : renvoie false s'il a déjà été traité (Meta rejoue un appel tant qu'il n'a pas reçu « 200 »). */
async function claimMessage(messageId) {
  const claimed = await query(
    'INSERT INTO WHATSAPP_PROCESSED_MESSAGES (MESSAGE_ID) VALUES (?) ON CONFLICT (MESSAGE_ID) DO NOTHING RETURNING MESSAGE_ID',
    [messageId],
  );
  return claimed.length > 0;
}

const rememberContact = ({ sessionId, senderId, senderName }) => query(
  `INSERT INTO WHATSAPP_CONTACTS (SESSION_ID, WHATSAPP_ID, DISPLAY_NAME) VALUES (?, ?, ?)
   ON CONFLICT (SESSION_ID) DO UPDATE SET LAST_MESSAGE_AT = NOW(), DISPLAY_NAME = COALESCE(EXCLUDED.DISPLAY_NAME, WHATSAPP_CONTACTS.DISPLAY_NAME)`,
  [sessionId, senderId, senderName],
);

/** Ajoute les liens des sources citées par Kim (WhatsApp n'affiche pas les cartes du site). */
const withSources = (reply, sources) => {
  const links = (sources || []).filter((source) => /^https?:\/\//.test(source.url || '')).slice(0, 3).map((source) => `${source.label} : ${source.url}`);
  return links.length ? `${reply}\n\n${links.join('\n')}` : reply;
};

async function answerOneTextMessage(incoming) {
  if (!(await claimMessage(incoming.messageId))) return { skipped: 'already_processed' };
  const sessionId = sessionIdForWhatsAppSender(incoming.senderId, hashSender);
  await rememberContact({ sessionId, senderId: incoming.senderId, senderName: incoming.senderName });
  await markWhatsAppMessageAsRead({ messageId: incoming.messageId, phoneNumberId: incoming.phoneNumberId || undefined });

  try {
    const result = await handleMessage({
      message: incoming.text.slice(0, 2000), sessionId, language: 'fr', deviceId: sessionId, channel: 'whatsapp',
    });
    // Un agent a repris la conversation : Kim se tait, le message est visible dans l'administration.
    if (result.human_takeover || !result.reply) return { sessionId, skipped: 'human_takeover' };
    await sendWhatsAppText({ to: incoming.senderId, markdown: withSources(result.reply, result.sources), phoneNumberId: incoming.phoneNumberId || undefined });
    return { sessionId, replied: true };
  } catch (error) {
    if (error instanceof AppError && error.status === 429) {
      await sendWhatsAppText({ to: incoming.senderId, markdown: error.message, phoneNumberId: incoming.phoneNumberId || undefined });
      return { sessionId, replied: true, limited: true };
    }
    console.error('[WHATSAPP]', error);
    await sendWhatsAppText({ to: incoming.senderId, markdown: noticeText('technical_failure', 'fr'), phoneNumberId: incoming.phoneNumberId || undefined }).catch(() => {});
    return { sessionId, failed: true };
  }
}

/** Traite un appel de Meta : chaque message texte reçoit la réponse de Kim ; les médias reçoivent une réponse polie. */
export async function processWhatsAppPayload(payload) {
  const outcomes = [];
  const textMessages = extractIncomingTextMessages(payload);
  const unsupportedMessages = extractUnsupportedMessages(payload);
  console.log(`[WHATSAPP] ${textMessages.length} message(s) texte, ${unsupportedMessages.length} message(s) non texte dans cet appel.`);
  for (const incoming of textMessages) {
    const outcome = await answerOneTextMessage(incoming);
    console.log(`[WHATSAPP] message ${incoming.messageId} : ${JSON.stringify({ ...outcome, sessionId: undefined })}`);
    outcomes.push(outcome);
  }
  for (const unsupported of unsupportedMessages) {
    if (!(await claimMessage(unsupported.messageId))) continue;
    await sendWhatsAppText({ to: unsupported.senderId, markdown: UNSUPPORTED_MESSAGE_REPLY.fr, phoneNumberId: unsupported.phoneNumberId || undefined }).catch((error) => console.warn('[WHATSAPP]', error.message));
    outcomes.push({ unsupported: true });
  }
  return outcomes;
}
