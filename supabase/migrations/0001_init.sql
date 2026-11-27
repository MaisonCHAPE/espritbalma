-- =====================================================================
-- Esprit Balma — schéma V1
-- À lancer une fois dans Supabase : SQL Editor → New query → coller → Run.
-- Idempotent sur les buckets et les salons ; à lancer sur une base vide.
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.role_membre as enum ('particulier', 'commercant', 'bureau');
create type public.statut_fiche as enum ('brouillon', 'envoyee', 'a_corriger', 'publiee', 'suspendue');
create type public.statut_evenement as enum ('propose', 'publie', 'refuse');

-- ---------------------------------------------------------------------
-- Utilitaires
-- ---------------------------------------------------------------------
create or replace function public.gen_code_membre() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- sans 0/O ni 1/I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where code_membre = code);
  end loop;
  return code;
end $$;

create or replace function public.slugify(txt text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(txt, ''))), '[^a-z0-9]+', '-', 'g'))
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------------
-- Profils (1 par compte)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  prenom text check (char_length(prenom) <= 60),
  role public.role_membre not null default 'particulier',
  code_membre text not null unique,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, code_membre)
  values (new.id, new.email, public.gen_code_membre())
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Commerces (fiches)
-- ---------------------------------------------------------------------
create table public.commerces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  slug text unique,
  nom text not null default '' check (char_length(nom) <= 80),
  categorie text,
  metier text check (char_length(metier) <= 80),
  equipe text check (char_length(equipe) <= 120),
  description text check (char_length(description) <= 600),
  services text[] not null default '{}',
  horaires text check (char_length(horaires) <= 400),
  adresse text,
  code_postal text,
  ville text,
  lat double precision,
  lng double precision,
  telephone text,
  email text,
  site text,
  instagram text,
  facebook text,
  tiktok text,
  linkedin text,
  google_business text,
  apple_business text,
  whatsapp text,
  photos text[] not null default '{}' check (cardinality(photos) <= 5),
  statut public.statut_fiche not null default 'brouillon',
  commentaire_bureau text,
  charte_acceptee_le timestamptz,
  envoyee_le timestamptz,
  publiee_le timestamptz,
  modifiee_apres_publication boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index commerces_owner_idx on public.commerces (owner_id);
create index commerces_statut_idx on public.commerces (statut);

create trigger commerces_touch before update on public.commerces
  for each row execute function public.touch_updated_at();

-- Rôles et droits (security definer : lisent les tables sans passer par la RLS)
create or replace function public.is_bureau() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'bureau')
$$;

create or replace function public.is_adherent() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_bureau()
      or exists (select 1 from public.commerces where owner_id = auth.uid() and statut = 'publiee')
$$;

-- Garde-fou : ce qu'un commerçant peut (ou non) changer lui-même
create or replace function public.commerces_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base_slug text;
  n int := 1;
begin
  if tg_op = 'INSERT' then
    if not public.is_bureau() then
      new.owner_id := auth.uid();
      new.statut := 'brouillon';
      new.commentaire_bureau := null;
      new.publiee_le := null;
      new.envoyee_le := null;
      new.slug := null;
      new.modifiee_apres_publication := false;
    end if;
  else
    if not public.is_bureau() then
      -- champs réservés au bureau
      new.owner_id := old.owner_id;
      new.slug := old.slug;
      new.commentaire_bureau := old.commentaire_bureau;
      new.publiee_le := old.publiee_le;
      new.envoyee_le := old.envoyee_le;
      new.modifiee_apres_publication := old.modifiee_apres_publication;

      if new.statut is distinct from old.statut then
        -- seule transition permise : brouillon / à corriger → envoyée
        if old.statut in ('brouillon', 'a_corriger') and new.statut = 'envoyee' then
          if coalesce(trim(new.nom), '') = '' or new.adresse is null or new.charte_acceptee_le is null then
            raise exception 'Fiche incomplète : nom, adresse et charte acceptée sont obligatoires.';
          end if;
          new.envoyee_le := now();
        else
          raise exception 'Changement de statut réservé au bureau.';
        end if;
      end if;

      -- Une fiche en ligne reste en ligne quand le commerçant la modifie ;
      -- le bureau voit un badge « modifiée depuis la validation ».
      if old.statut = 'publiee' then
        new.modifiee_apres_publication := true;
      end if;
    else
      -- actions du bureau
      if new.statut = 'publiee' and old.statut is distinct from 'publiee' then
        new.publiee_le := coalesce(old.publiee_le, now());
        new.commentaire_bureau := null;
        new.modifiee_apres_publication := false;
      end if;
    end if;
  end if;

  -- slug attribué à la première publication
  if new.statut = 'publiee' and new.slug is null then
    base_slug := nullif(public.slugify(new.nom), '');
    if base_slug is null then base_slug := 'commerce'; end if;
    new.slug := base_slug;
    while exists (select 1 from public.commerces where slug = new.slug and id <> new.id) loop
      n := n + 1;
      new.slug := base_slug || '-' || n;
    end loop;
  end if;
  return new;
end $$;

create trigger commerces_guard_trg before insert or update on public.commerces
  for each row execute function public.commerces_guard();

-- Le propriétaire d'une fiche devient « commerçant »
create or replace function public.commerces_set_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set role = 'commercant'
  where id = new.owner_id and role = 'particulier';
  return new;
end $$;

create trigger commerces_set_role_trg after insert on public.commerces
  for each row execute function public.commerces_set_role();

-- Vue publique : uniquement les fiches publiées, uniquement les colonnes publiques
create view public.commerces_publics as
  select id, slug, nom, categorie, metier, equipe, description, services, horaires,
         adresse, code_postal, ville, lat, lng, telephone, email, site,
         instagram, facebook, tiktok, linkedin, google_business, apple_business, whatsapp,
         photos, publiee_le, updated_at
  from public.commerces
  where statut = 'publiee';

-- ---------------------------------------------------------------------
-- Événements
-- ---------------------------------------------------------------------
create table public.evenements (
  id uuid primary key default gen_random_uuid(),
  commerce_id uuid references public.commerces (id) on delete cascade,
  auteur_id uuid references public.profiles (id) on delete set null default auth.uid(),
  titre text not null check (char_length(titre) between 3 and 120),
  description text check (char_length(description) <= 1200),
  debut timestamptz not null,
  fin timestamptz,
  lieu text check (char_length(lieu) <= 160),
  categorie text not null default 'Animation',
  statut public.statut_evenement not null default 'propose',
  commentaire_bureau text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin is null or fin >= debut)
);
create index evenements_debut_idx on public.evenements (debut);

create trigger evenements_touch before update on public.evenements
  for each row execute function public.touch_updated_at();

create or replace function public.evenements_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_bureau() then return new; end if;
  if tg_op = 'INSERT' then
    new.auteur_id := auth.uid();
    new.statut := 'propose';
    new.commentaire_bureau := null;
    if new.commerce_id is not null and not exists (
      select 1 from public.commerces where id = new.commerce_id and owner_id = auth.uid()
    ) then
      raise exception 'Ce commerce ne vous appartient pas.';
    end if;
  else
    new.auteur_id := old.auteur_id;
    new.commerce_id := old.commerce_id;
    new.statut := old.statut;
    new.commentaire_bureau := old.commentaire_bureau;
  end if;
  return new;
end $$;

create trigger evenements_guard_trg before insert or update on public.evenements
  for each row execute function public.evenements_guard();

create view public.evenements_publics as
  select e.id, e.titre, e.description, e.debut, e.fin, e.lieu, e.categorie,
         c.nom as commerce_nom, c.slug as commerce_slug
  from public.evenements e
  left join public.commerces c on c.id = e.commerce_id and c.statut = 'publiee'
  where e.statut = 'publie';

-- ---------------------------------------------------------------------
-- Le Comptoir : salons + messages + signalements
-- ---------------------------------------------------------------------
create table public.salons (
  slug text primary key,
  nom text not null,
  description text,
  ecriture_bureau boolean not null default false,
  ordre int not null default 0
);

insert into public.salons (slug, nom, description, ecriture_bureau, ordre) values
  ('general', 'général', 'La discussion de tous les jours entre adhérents.', false, 1),
  ('bons-plans', 'bons-plans', 'Fournisseurs, astuces, achats groupés.', false, 2),
  ('entraide', 'entraide', 'Besoin d''un coup de main, d''un prêt, d''un conseil ?', false, 3),
  ('evenements', 'événements', 'Préparer ensemble les animations du centre-ville.', false, 4),
  ('annonces-du-bureau', 'annonces-du-bureau', 'Les infos officielles du bureau. Lecture seule.', true, 5)
on conflict (slug) do nothing;

create table public.messages (
  id bigint generated always as identity primary key,
  salon text not null references public.salons (slug) on delete cascade,
  auteur_id uuid references public.profiles (id) on delete set null default auth.uid(),
  texte text check (char_length(texte) <= 4000),
  fichier_chemin text,
  fichier_nom text,
  fichier_type text,
  fichier_taille int,
  created_at timestamptz not null default now(),
  supprime_le timestamptz,
  supprime_par uuid,
  check (coalesce(char_length(trim(texte)), 0) > 0 or fichier_chemin is not null or supprime_le is not null)
);
create index messages_salon_idx on public.messages (salon, created_at desc);

-- La date et l'auteur sont posés par le serveur, jamais par le téléphone
create or replace function public.messages_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  new.auteur_id := auth.uid();
  new.supprime_le := null;
  new.supprime_par := null;
  if new.fichier_chemin is not null and split_part(new.fichier_chemin, '/', 1) <> auth.uid()::text then
    raise exception 'Pièce jointe invalide.';
  end if;
  return new;
end $$;

create trigger messages_guard_trg before insert on public.messages
  for each row execute function public.messages_guard();

-- Suppression (l'auteur ou le bureau) : le message est vidé, la trace reste
create or replace function public.supprimer_message(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m public.messages;
begin
  select * into m from public.messages where id = p_id;
  if not found then raise exception 'Message introuvable.'; end if;
  if m.auteur_id is distinct from auth.uid() and not public.is_bureau() then
    raise exception 'Vous ne pouvez supprimer que vos propres messages.';
  end if;
  if m.fichier_chemin is not null then
    delete from storage.objects where bucket_id = 'comptoir' and name = m.fichier_chemin;
  end if;
  update public.messages
    set texte = null, fichier_chemin = null, fichier_nom = null, fichier_type = null, fichier_taille = null,
        supprime_le = now(), supprime_par = auth.uid()
    where id = p_id;
  update public.signalements set traite = true where message_id = p_id;
end $$;

create table public.signalements (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.messages (id) on delete cascade,
  auteur_id uuid references public.profiles (id) on delete set null default auth.uid(),
  motif text check (char_length(motif) <= 300),
  traite boolean not null default false,
  created_at timestamptz not null default now(),
  unique (message_id, auteur_id)
);

-- Qui parle au Comptoir : prénom + commerce, visible des seuls adhérents
create view public.membres_comptoir as
  select p.id,
         coalesce(nullif(p.prenom, ''), 'Adhérent') as prenom,
         p.role = 'bureau' as bureau,
         (select c.nom from public.commerces c
            where c.owner_id = p.id and c.statut = 'publiee'
            order by c.publiee_le limit 1) as commerce
  from public.profiles p
  where public.is_adherent()
    and (p.role = 'bureau' or exists (select 1 from public.commerces c where c.owner_id = p.id and c.statut = 'publiee'));

-- ---------------------------------------------------------------------
-- Fidélité
-- ---------------------------------------------------------------------
create table public.points (
  id bigint generated always as identity primary key,
  commerce_id uuid not null references public.commerces (id) on delete cascade,
  membre_id uuid not null references public.profiles (id) on delete cascade,
  points int not null check (points between 1 and 1000),
  credite_par uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index points_membre_idx on public.points (membre_id);
create index points_commerce_idx on public.points (commerce_id);

create or replace function public.crediter_points(p_code text, p_commerce uuid, p_points int)
returns json
language plpgsql security definer set search_path = public as $$
declare
  membre public.profiles;
  total int;
begin
  if p_points is null or p_points < 1 or p_points > 1000 then
    raise exception 'Entre 1 et 1000 points.';
  end if;
  if not exists (select 1 from public.commerces where id = p_commerce and owner_id = auth.uid() and statut = 'publiee') then
    raise exception 'Seul un commerce publié peut créditer des points.';
  end if;
  select * into membre from public.profiles where code_membre = upper(trim(p_code));
  if not found then raise exception 'Code membre inconnu.'; end if;
  if membre.id = auth.uid() then raise exception 'Impossible de se créditer soi-même.'; end if;
  if exists (select 1 from public.points where commerce_id = p_commerce and membre_id = membre.id
               and created_at > now() - interval '5 minutes') then
    raise exception 'Ce client vient déjà d''être crédité. Réessayez dans quelques minutes.';
  end if;
  insert into public.points (commerce_id, membre_id, points, credite_par)
    values (p_commerce, membre.id, p_points, auth.uid());
  select coalesce(sum(points), 0) into total from public.points where commerce_id = p_commerce and membre_id = membre.id;
  return json_build_object('prenom', coalesce(nullif(membre.prenom, ''), 'Client'), 'total', total);
end $$;

-- ---------------------------------------------------------------------
-- Statistiques de fiche (compteur, sans cookie, sans donnée personnelle)
-- ---------------------------------------------------------------------
create table public.stats_fiches (
  commerce_id uuid not null references public.commerces (id) on delete cascade,
  jour date not null default (now() at time zone 'Europe/Paris')::date,
  type text not null check (type in ('vue','itineraire','appel','whatsapp','waze','plans','avis','instagram','facebook','tiktok','linkedin','site','email')),
  nb int not null default 0,
  primary key (commerce_id, jour, type)
);

create or replace function public.compter(p_commerce uuid, p_type text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.commerces where id = p_commerce and statut = 'publiee') then return; end if;
  insert into public.stats_fiches (commerce_id, jour, type, nb)
    values (p_commerce, (now() at time zone 'Europe/Paris')::date, p_type, 1)
  on conflict (commerce_id, jour, type) do update set nb = public.stats_fiches.nb + 1;
end $$;

-- ---------------------------------------------------------------------
-- Sécurité : RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.commerces enable row level security;
alter table public.evenements enable row level security;
alter table public.salons enable row level security;
alter table public.messages enable row level security;
alter table public.signalements enable row level security;
alter table public.points enable row level security;
alter table public.stats_fiches enable row level security;

-- profiles
create policy "profil : lire le sien" on public.profiles for select using (id = auth.uid() or public.is_bureau());
create policy "profil : modifier le sien" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (prenom) on public.profiles to authenticated;

-- commerces (le public passe par la vue commerces_publics)
revoke all on public.commerces from anon;
create policy "fiche : lire les siennes" on public.commerces for select to authenticated
  using (owner_id = auth.uid() or public.is_bureau());
create policy "fiche : créer" on public.commerces for insert to authenticated
  with check (owner_id = auth.uid() or public.is_bureau());
create policy "fiche : modifier les siennes" on public.commerces for update to authenticated
  using (owner_id = auth.uid() or public.is_bureau());
create policy "fiche : supprimer un brouillon" on public.commerces for delete to authenticated
  using (public.is_bureau() or (owner_id = auth.uid() and statut = 'brouillon'));

-- evenements (le public passe par la vue evenements_publics)
revoke all on public.evenements from anon;
create policy "événement : lire les siens" on public.evenements for select to authenticated
  using (auteur_id = auth.uid() or public.is_bureau());
create policy "événement : proposer" on public.evenements for insert to authenticated
  with check (public.is_adherent());
create policy "événement : modifier tant que proposé" on public.evenements for update to authenticated
  using (public.is_bureau() or (auteur_id = auth.uid() and statut = 'propose'));
create policy "événement : supprimer" on public.evenements for delete to authenticated
  using (public.is_bureau() or (auteur_id = auth.uid() and statut = 'propose'));

-- salons
create policy "salons : adhérents" on public.salons for select to authenticated using (public.is_adherent());

-- messages : lecture adhérents, écriture adhérents (bureau seul dans les annonces), jamais de modification directe
revoke all on public.messages from anon;
revoke update, delete on public.messages from authenticated;
create policy "messages : lire" on public.messages for select to authenticated using (public.is_adherent());
create policy "messages : écrire" on public.messages for insert to authenticated
  with check (
    public.is_adherent()
    and (public.is_bureau() or not exists (select 1 from public.salons s where s.slug = salon and s.ecriture_bureau))
  );

-- signalements
revoke all on public.signalements from anon;
create policy "signalement : créer" on public.signalements for insert to authenticated with check (public.is_adherent());
create policy "signalement : bureau lit" on public.signalements for select to authenticated using (public.is_bureau());
create policy "signalement : bureau traite" on public.signalements for update to authenticated using (public.is_bureau());

-- points : lecture par le client, le commerçant concerné, le bureau ; écriture uniquement via crediter_points()
revoke all on public.points from anon;
revoke insert, update, delete on public.points from authenticated;
create policy "points : lire" on public.points for select to authenticated using (
  membre_id = auth.uid()
  or public.is_bureau()
  or exists (select 1 from public.commerces c where c.id = commerce_id and c.owner_id = auth.uid())
);

-- stats : lecture par le commerçant concerné et le bureau ; écriture uniquement via compter()
revoke all on public.stats_fiches from anon;
revoke insert, update, delete on public.stats_fiches from authenticated;
create policy "stats : lire" on public.stats_fiches for select to authenticated using (
  public.is_bureau() or exists (select 1 from public.commerces c where c.id = commerce_id and c.owner_id = auth.uid())
);

-- vues publiques
grant select on public.commerces_publics to anon, authenticated;
grant select on public.evenements_publics to anon, authenticated;
revoke all on public.membres_comptoir from anon;
grant select on public.membres_comptoir to authenticated;

-- fonctions
revoke execute on function public.crediter_points(text, uuid, int) from anon, public;
grant execute on function public.crediter_points(text, uuid, int) to authenticated;
revoke execute on function public.supprimer_message(bigint) from anon, public;
grant execute on function public.supprimer_message(bigint) to authenticated;
grant execute on function public.compter(uuid, text) to anon, authenticated;
grant execute on function public.is_adherent() to authenticated;
grant execute on function public.is_bureau() to authenticated;

-- ---------------------------------------------------------------------
-- Temps réel (Le Comptoir)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;

-- ---------------------------------------------------------------------
-- Fichiers : photos de fiche (public) et pièces jointes du Comptoir (privé)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('comptoir', 'comptoir', false, 10485760, array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'application/pdf',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet'
  ])
on conflict (id) do nothing;

-- photos : chacun écrit dans son dossier (photos/<id du compte>/...)
create policy "photos : ajouter dans son dossier" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos : lire son dossier" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_bureau()));
create policy "photos : supprimer dans son dossier" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_bureau()));

-- comptoir : adhérents seulement
create policy "comptoir : lire" on storage.objects for select to authenticated
  using (bucket_id = 'comptoir' and public.is_adherent());
create policy "comptoir : déposer dans son dossier" on storage.objects for insert to authenticated
  with check (bucket_id = 'comptoir' and public.is_adherent() and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================
-- APRÈS LA MIGRATION : se donner le rôle bureau
-- 1. Se connecter une première fois sur le site (Mon compte) avec son e-mail.
-- 2. Lancer (en remplaçant l'adresse) :
--
--   update public.profiles set role = 'bureau' where email = 'prenom@exemple.fr';
--
-- Pour rattacher une fiche existante à un commerçant :
--   update public.commerces set owner_id = (select id from public.profiles where email = 'commercant@exemple.fr')
--   where slug = 'cave-cepages';
-- =====================================================================
