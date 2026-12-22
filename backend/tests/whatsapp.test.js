import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  isSignatureValid, buildWhatsAppLink, extractIncomingTextMessages, extractUnsupportedMessages, markdownToWhatsApp, splitForWhatsApp, sessionIdForWhatsAppSender,
} from '../src/utils/whatsapp-message-format.js';

const APP_SECRET = 'secret-de-test-meta';
const VERIFY_TOKEN = 'jeton-de-verification-de-test';
const sign = (body) => `sha256=${createHmac('sha256', APP_SECRET).update(body).digest('hex')}`;

const textPayload = (text = 'Quels sont vos horaires ?') => ({
  object: 'whatsapp_business_account',
  entry: [{ id: '1', changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: '1234567890' },
    contacts: [{ wa_id: '2250574005511', profile: { name: 'Chonmena' } }],
    messages: [{ id: 'wamid.AAA', from: '2250574005511', type: 'text', text: { body: text } }],
  } }] }],
});

test('signature : accepte la bonne, refuse la mauvaise ou l\'absence', () => {
  const rawBody = Buffer.from(JSON.stringify(textPayload()));
  assert.equal(isSignatureValid({ rawBody, signatureHeader: sign(rawBody), appSecret: APP_SECRET }), true);
  assert.equal(isSignatureValid({ rawBody, signatureHeader: sign(Buffer.from('autre')), appSecret: APP_SECRET }), false);
  assert.equal(isSignatureValid({ rawBody, signatureHeader: undefined, appSecret: APP_SECRET }), false);
  assert.equal(isSignatureValid({ rawBody, signatureHeader: sign(rawBody), appSecret: '' }), false);
});

test('extraction : message texte, nom du contact, ignore les statuts', () => {
  const [message] = extractIncomingTextMessages(textPayload());
  assert.deepEqual(message, { messageId: 'wamid.AAA', senderId: '2250574005511', senderName: 'Chonmena', text: 'Quels sont vos horaires ?', phoneNumberId: '1234567890' });
  const statusOnly = { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'x', status: 'delivered' }] } }] }] };
  assert.deepEqual(extractIncomingTextMessages(statusOnly), []);
  assert.deepEqual(extractIncomingTextMessages({ object: 'page' }), []);
});

test('extraction : les médias sont signalés à part', () => {
  const payload = textPayload();
  payload.entry[0].changes[0].value.messages[0] = { id: 'wamid.IMG', from: '225', type: 'image' };
  assert.equal(extractIncomingTextMessages(payload).length, 0);
  assert.equal(extractUnsupportedMessages(payload).length, 1);
});

test('mise en forme : Markdown de Kim -> WhatsApp', () => {
  assert.equal(markdownToWhatsApp('## Horaires\n**Lundi** : 8h\n- Salle A\n[Site](https://kim.example/x)'), '*Horaires*\n*Lundi* : 8h\n• Salle A\nSite : https://kim.example/x');
});

test('découpage : jamais plus de 4096 caractères par message', () => {
  const chunks = splitForWhatsApp(`${'mot '.repeat(2500)}`);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 4096));
  assert.deepEqual(splitForWhatsApp('court'), ['court']);
});

test('identifiant de conversation : stable, valide et sans le numéro', () => {
  const hash = (value) => `abcdef${value}`.replace(/\D/g, '0').padEnd(64, '1');
  const sessionId = sessionIdForWhatsAppSender('2250574005511', hash);
  assert.match(sessionId, /^[\w-]{1,64}$/);
  assert.ok(sessionId.startsWith('wa-'));
  assert.equal(sessionId, sessionIdForWhatsAppSender('2250574005511', hash));
});

test('lien WhatsApp public : chiffres seuls, texte encodé, vide sans numéro', () => {
  assert.equal(buildWhatsAppLink('+1 (555) 184-8557', 'Bonjour Kim'), 'https://wa.me/15551848557?text=Bonjour%20Kim');
  assert.equal(buildWhatsAppLink('2250574005511'), 'https://wa.me/2250574005511');
  assert.equal(buildWhatsAppLink(''), null);
});

// ---------- Routes HTTP du webhook (sans base de données : on ne vérifie que la vérification Meta et la signature) ----------
let server;
let baseUrl;
before(async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test', GEMINI_API_KEY: 'x', JWT_SECRET: 'x',
    WHATSAPP_VERIFY_TOKEN: VERIFY_TOKEN, WHATSAPP_APP_SECRET: APP_SECRET, WHATSAPP_PUBLIC_NUMBER: '+1 555 184 8557',
  });
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  const { default: express } = await import('express');
  const { verifyWebhook, receiveWebhook, whatsAppEnabledOnly, getPublicChannels } = await import('../src/controllers/whatsapp.controller.js');
  const { errorHandler } = await import('../src/middlewares/error.middleware.js');
  const app = express();
  app.use(express.json({ verify: (request, _response, rawBody) => { request.rawBody = rawBody; } }));
  app.get('/api/v1/whatsapp/webhook', whatsAppEnabledOnly, verifyWebhook);
  app.post('/api/v1/whatsapp/webhook', whatsAppEnabledOnly, receiveWebhook);
  app.get('/api/v1/channels', getPublicChannels);
  app.use(errorHandler);
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/whatsapp/webhook`;
});
after(() => new Promise((resolve) => server.close(resolve)));

test('GET : le bon jeton renvoie le challenge tel quel (ce que fait le bouton « Vérifier et enregistrer »)', async () => {
  const response = await fetch(`${baseUrl}?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=987654321`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '987654321');
});

test('GET : un faux jeton est refusé (403)', async () => {
  const response = await fetch(`${baseUrl}?hub.mode=subscribe&hub.verify_token=faux&hub.challenge=1`);
  assert.equal(response.status, 403);
});

test('POST : sans signature ou avec une fausse signature -> 401', async () => {
  const body = JSON.stringify(textPayload());
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };
  assert.equal((await fetch(baseUrl, options)).status, 401);
  assert.equal((await fetch(baseUrl, { ...options, headers: { ...options.headers, 'X-Hub-Signature-256': 'sha256=00' } })).status, 401);
});

test('POST : bonne signature -> 200 immédiat', async () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const response = await fetch(baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sign(Buffer.from(body)) }, body });
  assert.equal(response.status, 200);
});

test('GET /channels : le site apprend que WhatsApp est ouvert et reçoit le lien, sans aucun secret', async () => {
  const response = await fetch(baseUrl.replace('/whatsapp/webhook', '/channels'));
  const { data } = await response.json();
  assert.deepEqual(data, { web: true, whatsapp: { enabled: true, link: 'https://wa.me/15551848557?text=Bonjour%20Kim' } });
});
