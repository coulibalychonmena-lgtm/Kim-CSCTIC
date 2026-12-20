# Connecter Kim à WhatsApp (API Cloud de Meta), pas à pas

Définitions : un **webhook** est une adresse de votre API que Meta appelle chaque fois qu'un message arrive. Le **jeton de vérification** est un texte secret que vous inventez : Meta le renvoie à votre API pour prouver que l'adresse est la bonne.

## 1. Mettre les fichiers dans le projet (Git Bash, à la racine de kim)

```
unzip -o kim-whatsapp-modifications.zip
cd backend && npm install && npm test && cd ..
git add .
git commit -m "Ajout du canal WhatsApp (webhook Meta)"
git push
```

## 2. Générer le jeton de vérification

```
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Copiez le résultat : c'est `WHATSAPP_VERIFY_TOKEN`.

## 3. Variables d'environnement sur Render (service kim-api → Environment)

| Variable | Où la trouver |
|---|---|
| WHATSAPP_VERIFY_TOKEN | Le texte généré à l'étape 2 |
| WHATSAPP_APP_SECRET | Meta → Paramètres de l'application → De base → Clé secrète de l'application → Afficher |
| WHATSAPP_ACCESS_TOKEN | Meta → WhatsApp → Configuration de l'API (Étape 1 « Faites un essai ») → Jeton d'accès (valable 24 h en essai) |
| WHATSAPP_PHONE_NUMBER_ID | Même page → Identifiant du numéro de téléphone (suite de chiffres) |

## 4. Mettre à jour la base (une seule fois)

Sur votre poste, avec `DATABASE_URL` de Supabase dans `backend/.env` : `npm run migrate` (joue la migration 018).

## 5. Réveiller l'API puis enregistrer le webhook dans Meta

1. Ouvrez `https://VOTRE-API.onrender.com/api/v1/health` : attendez « ok » (l'offre gratuite s'endort, Meta abandonne la vérification si l'API met trop de temps).
2. Dans Meta (votre capture) : **URL de rappel** = `https://VOTRE-API.onrender.com/api/v1/whatsapp/webhook`
3. **Vérifier le token** = exactement `WHATSAPP_VERIFY_TOKEN`.
4. Cliquez **Vérifier et enregistrer**.
5. Plus bas, dans **Champs Webhooks**, cochez **messages** (Abonner).

## 6. Test réel

1. Configuration de l'API → section « À » : ajoutez votre numéro (+225 …) comme destinataire de test et validez le code reçu.
2. Depuis votre WhatsApp, écrivez au numéro de test Meta : « Quels sont vos horaires ? ».
3. Kim répond sur WhatsApp. Si rien n'arrive : Render → Logs, cherchez `[WHATSAPP]`.

## 7. Test sans téléphone (local ou Render)

Mettre temporairement `WHATSAPP_REQUIRE_SIGNATURE=false` :

```
curl -X POST https://VOTRE-API.onrender.com/api/v1/whatsapp/webhook -H "Content-Type: application/json" -d "{\"object\":\"whatsapp_business_account\",\"entry\":[{\"changes\":[{\"field\":\"messages\",\"value\":{\"metadata\":{\"phone_number_id\":\"1\"},\"messages\":[{\"id\":\"wamid.test1\",\"from\":\"2250000000000\",\"type\":\"text\",\"text\":{\"body\":\"Bonjour\"}}]}}]}]}"
```

Réponse attendue : `OK` ; la réponse de Kim apparaît dans les journaux (envoi simulé tant que le jeton d'accès n'est pas défini). Remettre ensuite la variable à vide.

## Limites à connaître

- Application non publiée : seuls les numéros ajoutés comme destinataires de test peuvent discuter avec Kim.
- Texte libre d'un agent du Centre : autorisé par Meta seulement dans les 24 h après le dernier message du contact.
- Le jeton d'accès d'essai expire en 24 h : pour la soutenance, régénérez-le le matin, ou créez un jeton permanent (utilisateur système dans Meta Business).
