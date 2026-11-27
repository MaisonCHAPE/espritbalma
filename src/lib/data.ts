// Accès aux données publiques (côté serveur).
// Supabase configuré → fiches et événements publiés par le bureau.
// Sinon → fichiers d'exemple src/data/*.json (le site reste consultable).
import { sbServer, photoUrl } from './supabase';
import commercesJson from '../data/commerces.json';
import agendaJson from '../data/agenda.json';

export interface Commerce {
  id: string;
  slug: string;
  nom: string;
  categorie: string;
  metier: string;
  description: string;
  services: string[];
  horaires?: string;
  adresse: string;
  lat?: number | null;
  lng?: number | null;
  telephone?: string;
  email?: string;
  site?: string;
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  linkedin?: string;
  google_business?: string;
  apple_business?: string;
  whatsapp?: string;
  photos: string[];
  equipe?: string;
  exemple?: boolean;
}

export interface Evenement {
  id: string;
  titre: string;
  description: string;
  debut: string | null; // ISO
  fin: string | null;
  lieu: string;
  categorie: string;
  commerce_nom?: string | null;
  commerce_slug?: string | null;
}

function fromJsonCommerce(c: any): Commerce {
  return {
    id: c.slug,
    slug: c.slug,
    nom: c.nom,
    categorie: c.categorie,
    metier: c.metier,
    description: c.description,
    services: c.services || [],
    horaires: c.horaires || '',
    adresse: c.adresse,
    lat: c.lat ?? null,
    lng: c.lng ?? null,
    telephone: c.telephone || '',
    site: c.site || '',
    instagram: c.instagram || '',
    google_business: c.google || '',
    email: c.email || '',
    facebook: c.facebook || '',
    equipe: c.equipe || '',
    photos: c.photos || (c.photo ? [c.photo] : []),
    exemple: !!c.exemple,
  };
}

function fromDbCommerce(c: any): Commerce {
  return {
    ...c,
    categorie: c.categorie || 'Autres',
    metier: c.metier || '',
    description: c.description || '',
    services: c.services || [],
    adresse: [c.adresse].filter(Boolean).join(''),
    photos: (c.photos || []).map(photoUrl),
  };
}

export async function getCommerces(): Promise<Commerce[]> {
  const db = sbServer();
  if (!db) return (commercesJson as any[]).map(fromJsonCommerce);
  const { data, error } = await db.from('commerces_publics').select('*').order('nom');
  if (error) {
    console.error('[data] commerces', error.message);
    return [];
  }
  return (data || []).map(fromDbCommerce);
}

export async function getCommerce(slug: string): Promise<Commerce | null> {
  const db = sbServer();
  if (!db) return (commercesJson as any[]).map(fromJsonCommerce).find((c) => c.slug === slug) || null;
  const { data, error } = await db.from('commerces_publics').select('*').eq('slug', slug).maybeSingle();
  if (error) console.error('[data] commerce', error.message);
  return data ? fromDbCommerce(data) : null;
}

/** Événements à venir (et en cours), triés par date. Les événements sans date (« Bientôt ») passent en dernier. */
export async function getEvenements(): Promise<Evenement[]> {
  const db = sbServer();
  if (!db) {
    return (agendaJson as any[]).map((e, i) => ({
      id: `exemple-${i + 1}`,
      titre: e.titre,
      description: e.texte,
      debut: e.debut || null,
      fin: e.fin || null,
      lieu: e.lieu,
      categorie: e.categorie,
    }));
  }
  const depuis = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const { data, error } = await db
    .from('evenements_publics')
    .select('*')
    .or(`fin.gte.${depuis},and(fin.is.null,debut.gte.${depuis})`)
    .order('debut');
  if (error) {
    console.error('[data] evenements', error.message);
    return [];
  }
  return (data || []).map((e: any) => ({ ...e, description: e.description || '', lieu: e.lieu || '' }));
}

export async function getEvenement(id: string): Promise<Evenement | null> {
  const db = sbServer();
  if (!db) return null;
  const { data } = await db.from('evenements_publics').select('*').eq('id', id).maybeSingle();
  return data || null;
}
