import { timingSafeEqual, createHash } from 'node:crypto';
import { env } from '../config/environment.js';
import { AppError } from '../middlewares/error.middleware.js';
import { isSignatureValid, buildWhatsAppLink } from '../utils/whatsapp-message-format.js';
import { processWhatsAppPayload } from '../services/whatsapp.service.js';

const digest = (value) => createHash('sha256').update(String(value)).digest();

/** GET /api/v1/channels : canaux ouverts au public (le site s'en sert pour proposer « Continuer sur WhatsApp »). Aucun secret n'y figure. */
export function getPublicChannels(_request, response) {
  const whatsappLink = env.whatsapp.verifyToken ? buildWhatsAppLink(env.whatsapp.publicNumber, 'Bonjour Kim') : null;
  response.json({ data: { web: true, whatsapp: { enabled: Boolean(whatsappLink), link: whatsappLink } } });
}

/** Sans WHATSAPP_VERIFY_TOKEN, le canal n'existe pas (404), comme le mode évaluation. */
export function whatsAppEnabledOnly(_request, _response, next) {
  if (!env.whatsapp.verifyToken) return next(new AppError(404, 'Introuvable.'));
  return next();
}

/**
 * GET /api/v1/whatsapp/webhook : vérification demandée par Meta quand vous cliquez sur « Vérifier et enregistrer ».
 * Meta envoie hub.mode=subscribe, hub.verify_token (votre texte secret) et hub.challenge : il faut renvoyer ce dernier tel quel.
 */
export function verifyWebhook(request, response, next) {
  const mode = request.query['hub.mode'];
  const token = request.query['hub.verify_token'] || '';
  const challenge = request.query['hub.challenge'];
  const tokenMatches = timingSafeEqual(digest(token), digest(env.whatsapp.verifyToken));
  if (mode !== 'subscribe' || !challenge || !tokenMatches) {
    // Appel sans les paramètres de Meta (ex. page ouverte dans un navigateur) ou jeton différent de WHATSAPP_VERIFY_TOKEN.
    console.warn(`[WHATSAPP] vérification refusée : mode=${mode ?? 'absent'}, jeton ${token ? 'différent de WHATSAPP_VERIFY_TOKEN' : 'absent'}`);
    return next(new AppError(403, 'Jeton de vérification invalide.'));
  }
  console.log('[WHATSAPP] vérification du webhook acceptée (Meta a validé l\'URL de rappel).');
  return response.status(200).type('text/plain').send(String(challenge));
}

/**
 * POST /api/v1/whatsapp/webhook : messages entrants. Meta exige « 200 » en quelques secondes : on répond tout de suite,
 * puis Kim prépare la réponse en arrière-plan.
 */
export function receiveWebhook(request, response, next) {
  if (env.whatsapp.requireSignature) {
    if (!env.whatsapp.appSecret) console.error('[WHATSAPP] appel reçu mais WHATSAPP_APP_SECRET est vide sur Render.');
    if (!env.whatsapp.appSecret) return next(new AppError(503, 'WHATSAPP_APP_SECRET manquant : impossible de vérifier la signature de Meta.'));
    const valid = isSignatureValid({ rawBody: request.rawBody, signatureHeader: request.get('x-hub-signature-256'), appSecret: env.whatsapp.appSecret });
    if (!valid) {
      console.error(`[WHATSAPP] appel reçu mais signature invalide (${request.get('x-hub-signature-256') ? 'WHATSAPP_APP_SECRET différent de la clé secrète de l\'application Meta' : 'en-tête X-Hub-Signature-256 absent : appel qui ne vient pas de Meta'}).`);
      return next(new AppError(401, 'Signature Meta invalide.'));
    }
  }
  console.log('[WHATSAPP] appel de Meta reçu et accepté.');
  response.sendStatus(200);
  processWhatsAppPayload(request.body).catch((error) => console.error('[WHATSAPP]', error));
  return undefined;
}
