// Dates, liens et petits utilitaires partagés (serveur + îlots).
export const TZ = 'Europe/Paris';

export const CATEGORIES = [
  'Bouche',
  'Mode & beauté',
  'Maison & cadeaux',
  'Santé & bien-être',
  'Services',
  'Loisirs & culture',
  'Autres',
];

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...opts }).format(new Date(iso));
}

export function fmtJour(iso: string | null) {
  return fmtDate(iso, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function fmtHeure(iso: string | null) {
  return fmtDate(iso, { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
}

/** « samedi 6 décembre · 10h – 19h » */
export function fmtCreneau(debut: string | null, fin: string | null): string {
  if (!debut) return 'Date à venir';
  const j = fmtJour(debut);
  const h = fmtHeure(debut);
  if (!fin) return `${j} · ${h}`;
  const memeJour = fmtDate(debut, { dateStyle: 'short' }) === fmtDate(fin, { dateStyle: 'short' });
  return memeJour ? `${j} · ${h} – ${fmtHeure(fin)}` : `du ${j} ${h} au ${fmtJour(fin)} ${fmtHeure(fin)}`;
}

export function telHref(tel?: string) {
  const t = (tel || '').replace(/[^\d+]/g, '');
  return t ? `tel:${t}` : '';
}

/** Numéro français → format international sans « + » pour wa.me */
export function waNumber(input?: string): string {
  if (!input) return '';
  if (/wa\.me|whatsapp\.com/.test(input)) return input;
  let n = input.replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1);
  else if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = '33' + n.slice(1);
  return n ? `https://wa.me/${n}` : '';
}

export function normUrl(u?: string): string {
  const v = (u || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (v.startsWith('@')) return v; // traité par les réseaux
  return `https://${v}`;
}

export function instaUrl(v?: string) {
  const s = (v || '').trim();
  if (!s) return '';
  if (s.startsWith('@')) return `https://www.instagram.com/${s.slice(1)}/`;
  if (!/instagram\.com/.test(s) && !s.includes('/') && !s.includes('.')) return `https://www.instagram.com/${s}/`;
  return normUrl(s);
}

export function tiktokUrl(v?: string) {
  const s = (v || '').trim();
  if (!s) return '';
  if (s.startsWith('@')) return `https://www.tiktok.com/${s}`;
  return normUrl(s);
}

export interface ActionLien { type: string; label: string; href: string; primaire?: boolean }

/** Tous les boutons d'une fiche commerce, dans l'ordre d'usage. */
export function actionsCommerce(c: {
  nom: string; adresse: string; lat?: number | null; lng?: number | null; telephone?: string; whatsapp?: string;
  google_business?: string; apple_business?: string; instagram?: string; facebook?: string; tiktok?: string;
  linkedin?: string; site?: string; email?: string;
}): ActionLien[] {
  const q = encodeURIComponent(`${c.nom}, ${c.adresse}`);
  const hasGeo = c.lat != null && c.lng != null;
  const dest = hasGeo ? `${c.lat},${c.lng}` : q;
  const out: ActionLien[] = [
    { type: 'itineraire', label: 'Itinéraire', href: `https://www.google.com/maps/dir/?api=1&destination=${dest}`, primaire: true },
    { type: 'appel', label: 'Appeler', href: telHref(c.telephone) },
    { type: 'whatsapp', label: 'WhatsApp', href: waNumber(c.whatsapp) },
    { type: 'waze', label: 'Waze', href: hasGeo ? `https://waze.com/ul?ll=${c.lat},${c.lng}&navigate=yes` : `https://waze.com/ul?q=${q}&navigate=yes` },
    { type: 'plans', label: 'Plans', href: normUrl(c.apple_business) || (hasGeo ? `https://maps.apple.com/?daddr=${c.lat},${c.lng}&q=${encodeURIComponent(c.nom)}` : `https://maps.apple.com/?q=${q}`) },
    { type: 'avis', label: 'Avis Google', href: normUrl(c.google_business) },
    { type: 'instagram', label: 'Instagram', href: instaUrl(c.instagram) },
    { type: 'facebook', label: 'Facebook', href: normUrl(c.facebook) },
    { type: 'tiktok', label: 'TikTok', href: tiktokUrl(c.tiktok) },
    { type: 'linkedin', label: 'LinkedIn', href: normUrl(c.linkedin) },
    { type: 'site', label: 'Site web', href: normUrl(c.site) },
    { type: 'email', label: 'E-mail', href: c.email ? `mailto:${c.email}` : '' },
  ];
  return out.filter((a) => a.href);
}

/** Part d'une fiche remplie (pour le tableau de bord). */
export function completude(c: any): { pct: number; manque: string[] } {
  const champs: [string, boolean][] = [
    ['nom', !!c.nom],
    ['catégorie', !!c.categorie],
    ['métier', !!c.metier],
    ['description', (c.description || '').length >= 60],
    ['adresse', !!c.adresse && c.lat != null],
    ['téléphone', !!c.telephone],
    ['horaires', !!c.horaires],
    ['au moins un réseau', !!(c.instagram || c.facebook || c.tiktok || c.linkedin)],
    ['fiche Google', !!c.google_business],
    ['photo principale', (c.photos || []).length >= 1],
    ['3 photos', (c.photos || []).length >= 3],
  ];
  const ok = champs.filter(([, v]) => v).length;
  return { pct: Math.round((ok / champs.length) * 100), manque: champs.filter(([, v]) => !v).map(([k]) => k) };
}

/** Adresse d'intégration Google Maps (sans clé) pour une recherche de lieu. */
export function gmapsEmbed(q: string, z = 17) {
  return `https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${encodeURIComponent(q.replace(/!/g, '')).replace(/%20/g, '+')}!6i${z}!3m1!1sfr!5m1!1sfr`;
}
export function gmapsLien(q: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
