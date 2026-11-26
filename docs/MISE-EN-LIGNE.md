# Mise en ligne — pas à pas

Temps estimé : 1 h 30, sans compétence technique. À faire dans l'ordre.

## 1. Supabase (base, comptes, fichiers)

1. Vercel → projet `espritbalma` → **Storage** → **Create Database** → **Supabase**.
   - Région : **Europe (Paris, eu-west-3)** ou Francfort. Obligatoire pour la politique de confidentialité.
   - Relier au projet `espritbalma`, environnements Production + Preview.
   - L'intégration pose les variables d'environnement toute seule (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`…). Le site les reconnaît.
2. Ouvrir le tableau de bord Supabase → **SQL Editor** → **New query** → coller tout `supabase/migrations/0001_init.sql` → **Run**. Résultat attendu : « Success. No rows returned ».
3. **Authentication → Sign In / Providers → Email** : laisser Email activé. Vérifier que la longueur du code (OTP) est 6 et l'expiration 3600 s.
4. **Authentication → Emails → Templates** : dans **Magic Link** et dans **Confirm signup**, remplacer le contenu par `supabase/templates/code-connexion.html`. Sujet : `Votre code Esprit Balma : {{ .Token }}`.
   - Sans cette étape, les gens reçoivent un lien au lieu d'un code, ce qui ne marche pas dans l'app installée sur iPhone.
5. **Authentication → Emails → SMTP Settings** : brancher **Brevo** (obligatoire : le serveur d'e-mail par défaut de Supabase n'écrit qu'aux membres de l'équipe et est très limité).
   - Brevo → SMTP & API → créer une clé SMTP. Hôte `smtp-relay.brevo.com`, port `587`.
   - Expéditeur : `asso@espritbalma.fr`, nom `Esprit Balma`. Authentifier le domaine dans Brevo (enregistrements DNS DKIM/SPF fournis par Brevo).
6. **Authentication → URL Configuration** : Site URL `https://espritbalma.fr`.
7. Redéployer le projet sur Vercel (Deployments → ⋯ → Redeploy) pour qu'il prenne les variables.

## 2. Se donner le rôle bureau

1. Sur le site : **Mon compte** → se connecter avec son e-mail (code reçu).
2. Supabase → SQL Editor :
   ```sql
   update public.profiles set role = 'bureau' where email = 'votre@email.fr';
   ```
3. Recharger **Mon compte** : la tuile « Espace bureau » apparaît. Faire de même pour chaque membre du bureau.

## 3. Nom de domaine

1. Acheter `espritbalma.fr` chez un registrar (Gandi, OVH…), au nom de l'association. Un .fr demande un titulaire établi dans l'Union européenne.
2. Vercel → projet → **Settings → Domains** → ajouter `espritbalma.fr` et `www.espritbalma.fr` → reporter chez le registrar les enregistrements DNS indiqués.
3. Créer l'adresse `asso@espritbalma.fr` (redirection e-mail chez le registrar).

## 4. Avant d'annoncer le site

- [ ] `src/pages/mentions-legales.astro` : adresse du siège, RNA, directeur de publication (ou `adresse_siege` dans `site.json`).
- [ ] `confidentialite` et `cgu` : remplacer « [date de mise en ligne] ».
- [ ] `src/data/site.json` : réseaux sociaux, lien HelloAsso (`helloasso_url`).
- [ ] Signer le DPA de Vercel et celui de Supabase (dans leurs paramètres, rubrique Legal / Privacy), garder les PDF.
- [ ] Remplir `docs/registre-traitements.md` et le faire valider en bureau.
- [ ] Vercel → **Analytics** → activer Web Analytics (sans cookie).
- [ ] 30 fiches publiées et 4 événements à venir avant l'annonce aux habitants.

## 5. Veille de la base (offre gratuite)

Le projet Supabase gratuit se met en pause après 7 jours sans activité, et n'a pas de sauvegarde quotidienne.
- GitHub → dépôt → Settings → Secrets and variables → Actions : créer `SUPABASE_URL` et `SUPABASE_ANON_KEY`. Le workflow « Veille Supabase » pingue la base tous les 3 jours.
- Passer en Supabase Pro (25 $/mois, sauvegardes quotidiennes) dès 30 fiches publiées.

## 6. Activer la carte fidélité (quand la règle est votée)

`src/data/site.json` → `"fidelite": true` → commit. La tuile « Ma carte fidélité » remplace « Vivre Balma » à l'accueil, la carte + QR code apparaît dans Mon compte, et le bloc « Créditer des points » dans l'espace commerçant.

## Rattacher une fiche à un commerçant

Si le bureau crée une fiche pour quelqu'un, ou si un commerçant change d'e-mail :
```sql
update public.commerces set owner_id = (select id from public.profiles where email = 'commercant@exemple.fr')
where slug = 'nom-du-commerce';
```
