import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  frontendUrls: (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',').map((url) => url.trim().replace(/\/+$/, '')).filter(Boolean),
  databaseUrl: process.env.DATABASE_URL,
  administrator: {
    fullName: process.env.ADMIN_FULL_NAME || 'Administrateur',
    // trim() : le formulaire de connexion retire les espaces saisis ; la valeur Render doit être traitée pareil.
    email: process.env.ADMIN_EMAIL?.trim(),
    password: process.env.ADMIN_PASSWORD?.trim(),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  },
  // Connexion avec Google (facultative) : identifiant client OAuth « Application Web ». Vide = bouton masqué.
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
  },
  // E-mails de compte (réinitialisation du mot de passe, vérification) via l'API Resend : sans clé, les liens sont écrits dans les journaux du serveur.
  mail: {
    apiKey: process.env.MAIL_API_KEY?.trim() || null,
    from: process.env.MAIL_FROM?.trim() || null,
    siteUrl: (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, ''),
  },
  // Mode évaluation (golden dataset / RAGAS) : désactivé tant que EVAL_API_KEY n'est pas défini.
  evaluation: {
    apiKey: process.env.EVAL_API_KEY?.trim() || null,
  },
  // Canal WhatsApp (API Cloud de Meta) : désactivé tant que WHATSAPP_VERIFY_TOKEN n'est pas défini (les routes répondent 404).
  whatsapp: {
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN?.trim() || null,       // texte secret choisi par vous, recopié dans Meta
    appSecret: process.env.WHATSAPP_APP_SECRET?.trim() || null,           // « Clé secrète de l'application » (Paramètres > Général)
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || null,       // jeton d'envoi des réponses (Configuration de l'API)
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null,  // identifiant du numéro émetteur (pas le numéro lui-même)
    publicNumber: (process.env.WHATSAPP_PUBLIC_NUMBER || '').replace(/\D/g, '') || null, // numéro affiché au public, chiffres seuls avec indicatif (ex. 2250700000000)
    graphApiVersion: process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || 'v21.0',
    // Pour une démonstration sans signature (outil de test du tableau de bord) : laisser « true » (défaut) en production.
    requireSignature: process.env.WHATSAPP_REQUIRE_SIGNATURE?.trim().toLowerCase() !== 'false',
  },
};

export const DATABASE_VARIABLE_NAMES = ['DATABASE_URL'];
export const SERVER_REQUIRED_VARIABLE_NAMES = [
  ...DATABASE_VARIABLE_NAMES,
  'GEMINI_API_KEY', 'JWT_SECRET',
  'ADMIN_EMAIL', 'ADMIN_PASSWORD',
  'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
];

const MINIMUM_ADMIN_PASSWORD_LENGTH = 10;

/** Arrête le processus si une variable d'environnement obligatoire manque. */
export function assertEnvironmentVariablesPresent(variableNames) {
  const missing = variableNames.filter((variableName) => !process.env[variableName]?.trim());
  if (missing.length) {
    console.error(`Variables d'environnement manquantes : ${missing.join(', ')}`);
    process.exit(1);
  }
}

/** Arrête le processus si le mot de passe administrateur est trop court. */
export function assertAdministratorPasswordIsStrongEnough() {
  if (env.administrator.password.length < MINIMUM_ADMIN_PASSWORD_LENGTH) {
    console.error(`ADMIN_PASSWORD doit contenir au moins ${MINIMUM_ADMIN_PASSWORD_LENGTH} caractères.`);
    process.exit(1);
  }
}
