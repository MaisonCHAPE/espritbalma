# Registre des activités de traitement — Esprit Balma

Projet à valider en bureau. Article 30 du RGPD. Responsable de traitement : [nom de l'association], [adresse], représentée par [président·e]. Contact : asso@espritbalma.fr.

| # | Traitement | Finalité | Personnes | Données | Base légale | Destinataires | Sous-traitants | Durée de conservation | Sécurité |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Comptes membres | Connexion à l'app | Habitants, commerçants, bureau | E-mail, prénom, code membre, rôle, dates de connexion | Exécution du service (CGU) | Bureau | Supabase (UE), Brevo (envoi des codes) | Jusqu'à suppression ; 3 ans après la dernière connexion | Code à usage unique, RLS |
| 2 | Fiches commerces | Annuaire public des adhérents | Commerçants adhérents | Données du commerce, coordonnées pro, photos, liens | Exécution du service (adhésion) | Public (fiches validées), bureau | Supabase (UE), Vercel | Durée de l'adhésion | Validation bureau, RLS |
| 3 | Le Comptoir | Messagerie d'entraide | Adhérents, bureau | Messages, pièces jointes, signalements | Exécution du service ; intérêt légitime (modération) | Adhérents | Supabase (UE) | 3 ans | Accès réservé, RLS, bucket privé |
| 4 | Carte fidélité (si activée) | Créditer et consulter des points | Habitants, commerçants | Points, commerce, date, code membre | Exécution du service | Client, commerçant concerné, bureau | Supabase (UE) | Jusqu'à suppression du compte | Écriture uniquement via fonction contrôlée |
| 5 | Statistiques de fiches | Rendre compte aux adhérents | Aucune donnée personnelle | Compteurs agrégés par jour | Intérêt légitime | Commerçant concerné, bureau | Supabase (UE) | 3 ans | Aucun identifiant |
| 6 | Mesure d'audience | Améliorer le site | Visiteurs | Données agrégées, sans cookie | Intérêt légitime | Bureau | Vercel | Selon Vercel | Sans cookie |
| 7 | Adhésions et cotisations | Gestion des membres de l'association | Commerçants adhérents | Identité, commerce, paiement | Contrat (adhésion), obligation légale (comptabilité) | Trésorier, bureau | HelloAsso | Durée de l'adhésion ; pièces comptables : 10 ans | — |

## À faire

- [ ] Signer et archiver les DPA : Vercel, Supabase, Brevo, HelloAsso.
- [ ] Mettre en place la purge des comptes inactifs depuis 3 ans et des messages du Comptoir de plus de 3 ans (requête SQL annuelle, ou tâche planifiée en V2).
- [ ] Procédure en cas de demande d'exercice de droits : réponse sous 1 mois, suppression via Supabase (Authentication → Users → Delete user : supprime le profil et ses points en cascade).
