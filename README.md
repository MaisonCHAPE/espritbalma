# espritbalma.fr

Site + app de quartier de l'association **Esprit Balma** (commerçants du centre-ville de Balma).
Astro 7 + îlots Preact, déployé sur Vercel, données sur Supabase. Mobile d'abord, installable comme une app (PWA).

## Ce que fait la V1

**Habitants** · accueil à 4 tuiles · annuaire (recherche, filtres) · fiche commerce (Itinéraire, Appeler, WhatsApp, Waze, Plans, Avis Google, réseaux) · agenda (Aujourd'hui / Ce week-end / Ce mois-ci, « Ajouter à mon agenda » en .ics) · plan OpenStreetMap + liste · Mon compte (connexion par code reçu par e-mail).

**Commerçants** · référencement en 4 étapes avec sauvegarde automatique (adresse géolocalisée IGN, liens avec aide « Où trouver ce lien ? », 5 photos compressées sur le téléphone, aperçu + charte) · tableau de bord (statut, complétude, statistiques 30 jours, proposer un événement, créditer des points) · **Le Comptoir** (salons temps réel, photos et documents, signalement, suppression).

**Bureau** · valider / renvoyer en correction / suspendre les fiches · voir les fiches modifiées depuis la validation · publier, refuser ou créer des événements · traiter les signalements.

**Carte fidélité** : construite, désactivée par défaut (`src/data/site.json` → `fonctions.fidelite`). À activer quand le bureau a voté la règle de récompense.

## Mise en ligne

Le guide pas à pas est dans [`docs/MISE-EN-LIGNE.md`](docs/MISE-EN-LIGNE.md).

## Lancer en local

```bash
npm install
cp .env.example .env   # facultatif : sans Supabase, le site affiche les fiches d'exemple
npm run dev            # http://localhost:4321
```

## Où modifier quoi

| Quoi | Où |
|---|---|
| E-mail, réseaux, engagements, formules, lien HelloAsso, interrupteurs (fidélité) | `src/data/site.json` |
| Fiches et événements d'exemple (utilisés tant que Supabase n'est pas branché) | `src/data/commerces.json`, `src/data/agenda.json` |
| Couleurs, typos | `src/styles/global.css` (charte graphique) |
| Schéma, sécurité (RLS), stockage | `supabase/migrations/0001_init.sql` |
| E-mail du code de connexion | `supabase/templates/code-connexion.html` |

## Architecture

- Pages publiques (`/`, `/commerces`, `/commerces/[slug]`, `/agenda`, `/plan`) rendues à la demande puis mises en cache 5 minutes (ISR) : une fiche validée apparaît sans redéployer.
- Pages privées (`/compte`, `/espace`, `/comptoir`, `/bureau`) : coquilles statiques + îlots Preact, exclues de Google (`noindex` + `robots.txt`).
- Le public lit uniquement les vues `commerces_publics` et `evenements_publics`. Tout le reste est protégé par RLS, triggers et fonctions `security definer` (statuts, fidélité, suppression de messages).
- Statistiques : compteur anonyme par jour (`compter()`), aucun cookie. Mesure d'audience : Vercel Web Analytics (sans cookie).
- Le site n'utilise que l'URL et la clé publique Supabase, jamais la clé `service_role`.
