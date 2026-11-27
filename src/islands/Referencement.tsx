import { useEffect, useRef, useState } from 'preact/hooks';
import { sb, photoUrl } from '../lib/supabase';
import { useMoi, Connexion, Chargement, messageErreur } from './lib/auth';
import { CATEGORIES, completude } from '../lib/format';

interface Engagement { titre: string; texte: string }
interface Props { engagements: Engagement[] }

type Fiche = Record<string, any>;

const ETAPES = ['Commerce', 'Liens', 'Photos', 'Envoi'];

const CHAMPS_LIENS: { k: string; label: string; ph: string; aide: string }[] = [
  { k: 'google_business', label: 'Fiche Google (avis)', ph: 'https://g.page/r/…', aide: 'Sur votre téléphone, ouvrez Google Maps, cherchez votre commerce, touchez « Partager » et copiez le lien. Depuis l’app Google Business Profile : « Demander des avis » donne un lien direct vers les avis.' },
  { k: 'instagram', label: 'Instagram', ph: '@moncommerce', aide: 'Votre nom de compte, avec ou sans @. Il est affiché en haut de votre profil Instagram.' },
  { k: 'facebook', label: 'Facebook', ph: 'https://www.facebook.com/moncommerce', aide: 'Ouvrez votre page Facebook, touchez « … » puis « Copier le lien ».' },
  { k: 'tiktok', label: 'TikTok', ph: '@moncommerce', aide: 'Votre nom de compte TikTok, affiché sous votre photo de profil.' },
  { k: 'linkedin', label: 'LinkedIn', ph: 'https://www.linkedin.com/company/…', aide: 'Sur la page de votre entreprise : « Plus » puis « Copier le lien du profil ».' },
  { k: 'site', label: 'Site internet', ph: 'www.moncommerce.fr', aide: 'L’adresse de votre site, telle qu’elle s’affiche dans le navigateur.' },
  { k: 'whatsapp', label: 'WhatsApp Business', ph: '06 12 34 56 78', aide: 'Le numéro de votre WhatsApp Business. Les clients pourront vous écrire en un geste.' },
  { k: 'apple_business', label: 'Plans d’Apple (Apple Business Connect)', ph: 'https://maps.apple.com/…', aide: 'Dans Plans sur iPhone : cherchez votre commerce, touchez « Partager » puis « Copier ». Sans lien, on génère un itinéraire Plans à partir de votre adresse.' },
];

export default function Referencement({ engagements }: Props) {
  const moi = useMoi();
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [etape, setEtape] = useState(0);
  const [etat, setEtat] = useState<'' | 'enregistrement' | 'enregistre' | 'erreur'>('');
  const [erreur, setErreur] = useState('');
  const [pret, setPret] = useState(false);
  const timer = useRef<any>();
  const enAttente = useRef<Fiche>({});

  // Chargement de la fiche (paramètre ?id= ou première fiche du compte)
  useEffect(() => {
    if (!moi.session) return;
    (async () => {
      const params = new URLSearchParams(location.search);
      const id = params.get('id');
      let q = sb().from('commerces').select('*').eq('owner_id', moi.session!.user.id);
      if (id) q = q.eq('id', id);
      const { data } = params.has('nouveau') && !id ? { data: [] as any[] } : await q.order('created_at').limit(1);
      if (data?.[0]) {
        setFiche(data[0]);
        if (data[0].statut === 'envoyee') setEtape(3);
      } else {
        setFiche({ nom: '', categorie: '', metier: '', description: '', services: [], horaires: '', adresse: '', telephone: '', email: moi.profil?.email || '', photos: [] });
      }
      setPret(true);
    })();
  }, [moi.session]);

  async function sauver(patch: Fiche) {
    enAttente.current = { ...enAttente.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  const idRef = useRef<string | null>(null);
  const creation = useRef<Promise<any> | null>(null);
  const nouvelId = useRef<string | null>(null);
  if (fiche?.id) idRef.current = fiche.id;

  async function flush(): Promise<Fiche | null> {
    clearTimeout(timer.current);
    if (creation.current) await creation.current; // une seule création, même si l'on tape vite
    const patch = enAttente.current;
    enAttente.current = {};
    if (!Object.keys(patch).length) return ficheRef.current;
    setEtat('enregistrement');
    try {
      let res;
      if (idRef.current) {
        res = await sb().from('commerces').update(patch).eq('id', idRef.current).select().single();
      } else {
        const current = { ...stripLocal(ficheRef.current || {}), ...patch };
        if (!current.nom) { enAttente.current = { ...patch, ...enAttente.current }; setEtat(''); return ficheRef.current; }
        // Identifiant généré sur le téléphone + upsert : une coupure réseau ne crée jamais de doublon.
        if (!nouvelId.current) nouvelId.current = crypto.randomUUID();
        creation.current = sb().from('commerces').upsert({ ...current, id: nouvelId.current }).select().single();
        res = await creation.current;
        creation.current = null;
        if (!res.error) { idRef.current = res.data.id; history.replaceState(null, '', `?id=${res.data.id}`); }
      }
      if (res.error) throw res.error;
      setFiche((f) => ({ ...f, ...res.data, ...enAttente.current }));
      setEtat('enregistre');
      return res.data;
    } catch (e) {
      creation.current = null;
      setEtat('erreur');
      setErreur(messageErreur(e));
      return null;
    }
  }

  const ficheRef = useRef<Fiche | null>(null);
  ficheRef.current = fiche;

  function maj(k: string, v: any) {
    setFiche((f) => ({ ...f!, [k]: v }));
    sauver({ [k]: v });
  }

  if (moi.chargement || (moi.session && !pret)) return <Chargement />;
  if (!moi.session) {
    return <Connexion titre="Référencer mon commerce" intro={<p class="muted">Connectez-vous avec l’adresse e-mail du commerce. Ensuite : 4 étapes, enregistrées au fur et à mesure. Vous pouvez vous arrêter et reprendre plus tard.</p>} />;
  }
  if (!fiche) return <Chargement />;

  const verrou = fiche.statut === 'envoyee';
  const statutTxt: Record<string, string> = {
    brouillon: 'Brouillon', envoyee: 'Envoyée au bureau', a_corriger: 'À corriger', publiee: 'En ligne', suspendue: 'Suspendue',
  };

  return (
    <div class="stack ref" style="gap:22px">
      <div class="row" style="justify-content:space-between">
        <div>
          <p class="eyebrow">Référencement</p>
          <h1 style="font-size:clamp(2.2rem,6vw,3.2rem)">{fiche.nom || 'Mon commerce'}</h1>
        </div>
        {fiche.statut && <span class={`badge ${fiche.statut === 'publiee' ? 'badge-vert' : fiche.statut === 'a_corriger' ? 'badge-brique' : ''}`}>{statutTxt[fiche.statut]}</span>}
      </div>

      {fiche.statut === 'a_corriger' && fiche.commentaire_bureau && (
        <div class="alert alert-ko"><strong>Le bureau vous demande une correction :</strong><br />{fiche.commentaire_bureau}</div>
      )}
      {fiche.statut === 'publiee' && (
        <div class="alert alert-ok">Votre fiche est en ligne. Vos modifications sont publiées directement (comptez quelques minutes) et le bureau en est informé.</div>
      )}

      <ol class="steps" aria-label="Étapes">
        {ETAPES.map((t, i) => (
          <li class={i === etape ? 'on' : i < etape ? 'fait' : ''}>
            <button type="button" onClick={async () => { await flush(); setEtape(i); }} disabled={verrou && i !== 3} aria-current={i === etape ? 'step' : undefined}>
              <span>{i + 1}</span>{t}
            </button>
          </li>
        ))}
      </ol>

      <p class="sauvegarde" aria-live="polite">
        {etat === 'enregistrement' && 'Enregistrement…'}
        {etat === 'enregistre' && '✓ Enregistré'}
        {etat === 'erreur' && <span style="color:var(--brique)">Non enregistré : {erreur}</span>}
      </p>

      {etape === 0 && <EtapeCommerce f={fiche} maj={maj} />}
      {etape === 1 && <EtapeLiens f={fiche} maj={maj} />}
      {etape === 2 && <EtapePhotos f={fiche} maj={maj} flush={flush} userId={moi.session.user.id} />}
      {etape === 3 && <EtapeEnvoi f={fiche} engagements={engagements} flush={flush} setFiche={setFiche} />}

      {etape < 3 && (
        <div class="row nav-steps">
          {etape > 0 && <button class="btn btn-ligne" onClick={async () => { await flush(); setEtape(etape - 1); scrollTo(0, 0); }}>← Retour</button>}
          <button class="btn btn-vert" disabled={etape === 0 && !fiche.nom}
            onClick={async () => { const ok = await flush(); if (ok !== null) { setEtape(etape + 1); scrollTo(0, 0); } }}>
            Continuer →
          </button>
        </div>
      )}
    </div>
  );
}

function stripLocal(f: Fiche) {
  const { _local, ...rest } = f;
  return rest;
}

/* ---------- Étape 1 : le commerce ---------- */
function EtapeCommerce({ f, maj }: { f: Fiche; maj: (k: string, v: any) => void }) {
  const [services, setServices] = useState((f.services || []).join(', '));
  return (
    <div class="card stack">
      <Champ label="Nom du commerce *" v={f.nom} on={(v) => maj('nom', v)} max={80} auto="organization" />
      <label class="field">
        <span>Catégorie *</span>
        <select value={f.categorie || ''} onChange={(e) => maj('categorie', (e.target as HTMLSelectElement).value)}>
          <option value="">Choisir…</option>
          {CATEGORIES.map((c) => <option value={c}>{c}</option>)}
        </select>
      </label>
      <Champ label="Votre métier" v={f.metier} on={(v) => maj('metier', v)} max={80} ph="Ex. : boulangerie, fleuriste, opticien" />
      <Champ label="Qui accueille les clients ? (prénoms)" v={f.equipe} on={(v) => maj('equipe', v)} max={120} ph="Ex. : Yves et Anaïs" />
      <label class="field">
        <span>Présentation</span>
        <textarea maxLength={600} value={f.description || ''} placeholder="En 2 ou 3 phrases : ce que vous faites, ce qui vous rend unique, pourquoi on revient."
          onInput={(e) => maj('description', (e.target as HTMLTextAreaElement).value)} />
        <small>{(f.description || '').length}/600 · Parlez comme au comptoir : simple et concret.</small>
      </label>
      <Adresse f={f} maj={maj} />
      <Champ label="Téléphone" v={f.telephone} on={(v) => maj('telephone', v)} type="tel" auto="tel" ph="05 61 00 00 00" />
      <Champ label="E-mail de contact (public)" v={f.email} on={(v) => maj('email', v)} type="email" ph="bonjour@moncommerce.fr" />
      <label class="field">
        <span>Horaires</span>
        <textarea maxLength={400} value={f.horaires || ''} placeholder={'Mardi – samedi : 9h – 19h\nDimanche : 9h – 12h30\nFermé le lundi'}
          onInput={(e) => maj('horaires', (e.target as HTMLTextAreaElement).value)} />
      </label>
      <label class="field">
        <span>Services</span>
        <input value={services} placeholder="Terrasse, Click & collect, Livraison" onInput={(e) => {
          const v = (e.target as HTMLInputElement).value; setServices(v);
          maj('services', v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12));
        }} />
        <small>Séparez par des virgules. 12 maximum.</small>
      </label>
    </div>
  );
}

function Champ({ label, v, on, type = 'text', max, ph, auto }: { label: string; v: any; on: (v: string) => void; type?: string; max?: number; ph?: string; auto?: string }) {
  return (
    <label class="field">
      <span>{label}</span>
      <input type={type} value={v || ''} maxLength={max} placeholder={ph} autoComplete={auto} onInput={(e) => on((e.target as HTMLInputElement).value)} />
    </label>
  );
}

/** Adresse géolocalisée : service officiel de géocodage de l'IGN (Géoplateforme), gratuit. */
function Adresse({ f, maj }: { f: Fiche; maj: (k: string, v: any) => void }) {
  const [q, setQ] = useState(f.adresse || '');
  const [res, setRes] = useState<any[]>([]);
  const t = useRef<any>();
  function chercher(v: string) {
    setQ(v);
    clearTimeout(t.current);
    if (v.trim().length < 4) { setRes([]); return; }
    t.current = setTimeout(async () => {
      try {
        const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(v)}&limit=5&index=address&lat=43.6093&lon=1.4956`);
        const j = await r.json();
        setRes(j.features || []);
      } catch { setRes([]); }
    }, 350);
  }
  function choisir(ft: any) {
    const p = ft.properties;
    const [lng, lat] = ft.geometry.coordinates;
    setQ(p.label); setRes([]);
    maj('adresse', `${p.name}, ${p.postcode} ${p.city}`);
    maj('code_postal', p.postcode); maj('ville', p.city); maj('lat', lat); maj('lng', lng);
  }
  return (
    <div class="field adr">
      <label for="adr"><span style="font-weight:700">Adresse *</span></label>
      <input id="adr" value={q} autoComplete="off" placeholder="Numéro et rue à Balma" onInput={(e) => chercher((e.target as HTMLInputElement).value)} aria-autocomplete="list" />
      {res.length > 0 && (
        <ul class="suggestions" role="listbox">
          {res.map((ft) => <li><button type="button" onClick={() => choisir(ft)}>{ft.properties.label}</button></li>)}
        </ul>
      )}
      {f.lat != null ? <small>✓ Adresse localisée : {f.adresse}. Itinéraire et Waze sont générés automatiquement.</small>
        : <small>Choisissez l’adresse dans la liste pour qu’elle apparaisse sur le plan.</small>}
    </div>
  );
}

/* ---------- Étape 2 : les liens ---------- */
function EtapeLiens({ f, maj }: { f: Fiche; maj: (k: string, v: any) => void }) {
  return (
    <div class="card stack">
      <p class="muted">Remplissez ce que vous avez. Chaque lien devient un bouton sur votre fiche. Rien n’est obligatoire.</p>
      {CHAMPS_LIENS.map((c) => (
        <div class="field">
          <label for={`l-${c.k}`}><span style="font-weight:700">{c.label}</span></label>
          <input id={`l-${c.k}`} value={f[c.k] || ''} placeholder={c.ph} inputMode={c.k === 'whatsapp' ? 'tel' : 'url'} autoCapitalize="off"
            onInput={(e) => maj(c.k, (e.target as HTMLInputElement).value.trim())} />
          <details><summary class="lien">Où trouver ce lien ?</summary><p class="hint" style="margin-top:6px">{c.aide}</p></details>
        </div>
      ))}
      <div class="field">
        <span style="font-weight:700">Waze</span>
        <small>{f.lat != null ? '✓ Généré automatiquement à partir de votre adresse.' : 'Généré automatiquement dès que l’adresse est localisée (étape 1).'}</small>
      </div>
    </div>
  );
}

/* ---------- Étape 3 : les photos ---------- */
async function compresser(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(async () => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    return img as any;
  });
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', 0.82));
  if (blob && blob.type === 'image/webp') return blob;
  return new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.85));
}

function EtapePhotos({ f, maj, flush, userId }: { f: Fiche; maj: (k: string, v: any) => void; flush: () => Promise<Fiche | null>; userId: string }) {
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState('');
  const photos: string[] = f.photos || [];

  async function ajouter(e: Event) {
    const files = [...((e.target as HTMLInputElement).files || [])].slice(0, 5 - photos.length);
    (e.target as HTMLInputElement).value = '';
    if (!files.length) return;
    setErr(''); setEnvoi(true);
    const saved = f.id ? f : await flush();
    if (!saved?.id) { setEnvoi(false); setErr('Renseignez d’abord le nom du commerce (étape 1).'); return; }
    const nouvelles: string[] = [];
    for (const file of files) {
      try {
        const blob = await compresser(file);
        const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${userId}/${saved.id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error } = await sb().storage.from('photos').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
        if (error) throw error;
        nouvelles.push(path);
      } catch (x) { setErr(`Une photo n’a pas pu être envoyée : ${messageErreur(x)}`); }
    }
    maj('photos', [...photos, ...nouvelles].slice(0, 5));
    setEnvoi(false);
  }
  async function retirer(p: string) {
    maj('photos', photos.filter((x) => x !== p));
    if (!p.startsWith('/') && !p.startsWith('http')) sb().storage.from('photos').remove([p]);
  }
  function principale(p: string) {
    maj('photos', [p, ...photos.filter((x) => x !== p)]);
  }
  return (
    <div class="card stack">
      <p class="muted">Jusqu’à 5 photos. La première est la photo principale. Montrez la vitrine, vous au travail, vos produits de près, en lumière naturelle. Pas de photos de banque d’images.</p>
      <div class="photos-grid">
        {photos.map((p, i) => (
          <figure>
            <img src={photoUrl(p)} alt={`Photo ${i + 1}`} />
            <figcaption class="row">
              {i === 0 ? <span class="badge badge-vert">Principale</span> : <button type="button" class="lien" onClick={() => principale(p)}>Mettre en premier</button>}
              <button type="button" class="lien" style="color:var(--brique)" onClick={() => retirer(p)}>Retirer</button>
            </figcaption>
          </figure>
        ))}
        {photos.length < 5 && (
          <label class="ajout-photo">
            <input type="file" accept="image/*" multiple onChange={ajouter} class="sr-only" disabled={envoi} />
            <span>{envoi ? 'Envoi…' : '+ Ajouter des photos'}</span>
          </label>
        )}
      </div>
      <p class="hint">Les photos sont compressées sur votre téléphone avant l’envoi. Pour toute personne reconnaissable, ayez son accord écrit.</p>
      {err && <p class="alert alert-ko">{err}</p>}
    </div>
  );
}

/* ---------- Étape 4 : aperçu, charte, envoi ---------- */
function EtapeEnvoi({ f, engagements, flush, setFiche }: { f: Fiche; engagements: Engagement[]; flush: () => Promise<Fiche | null>; setFiche: (f: any) => void }) {
  const [accepte, setAccepte] = useState(!!f.charte_acceptee_le);
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  const { pct, manque } = completude(f);
  const manquants = [!f.nom && 'le nom', !f.categorie && 'la catégorie', !f.adresse && 'l’adresse'].filter(Boolean);

  async function envoyer() {
    setErr(''); setOccupe(true);
    const saved = await flush();
    if (!saved?.id) { setOccupe(false); setErr('Enregistrement impossible.'); return; }
    const { data, error } = await sb().from('commerces')
      .update({ charte_acceptee_le: new Date().toISOString(), statut: 'envoyee' })
      .eq('id', saved.id).select().single();
    setOccupe(false);
    if (error) return setErr(messageErreur(error));
    setFiche(data);
    scrollTo(0, 0);
  }

  if (f.statut === 'envoyee') {
    return (
      <div class="card stack">
        <p class="hand" style="font-size:1.8rem;color:var(--vert)">Merci !</p>
        <h2 style="font-size:2rem">Votre fiche est entre les mains du bureau.</h2>
        <p class="muted">Un membre du bureau la relit et la met en ligne. S’il manque quelque chose, vous recevez une demande de correction dans votre espace.</p>
        <a class="btn btn-vert" href="/espace">Aller à mon espace commerçant</a>
      </div>
    );
  }

  return (
    <div class="stack">
      <div class="card stack">
        <p class="h-small">Aperçu</p>
        <div class="apercu">
          {f.photos?.[0] && <img src={photoUrl(f.photos[0])} alt="" />}
          <div>
            <p class="eyebrow">{f.categorie}{f.metier && ` · ${f.metier}`}</p>
            <h2 style="font-size:2rem">{f.nom}</h2>
            <p class="muted">{f.adresse}</p>
            {f.description && <p style="margin-top:8px;white-space:pre-line">{f.description}</p>}
          </div>
        </div>
        <div>
          <p class="hint">Fiche complète à {pct} %</p>
          <div class="progress"><span style={`width:${pct}%`} /></div>
          {manque.length > 0 && <p class="hint" style="margin-top:6px">Pour aller plus loin : {manque.join(', ')}.</p>}
        </div>
      </div>
      {f.statut !== 'publiee' && (
        <div class="card stack">
          <p class="h-small">La charte des adhérents</p>
          <ol class="charte">{engagements.map((e) => <li><strong>{e.titre}.</strong> {e.texte}</li>)}</ol>
          <label class="check">
            <input type="checkbox" checked={accepte} onChange={(e) => setAccepte((e.target as HTMLInputElement).checked)} />
            <span>J’adhère à la charte Esprit Balma et je certifie que les informations et photos de ma fiche sont exactes et que j’ai le droit de les publier (voir les <a href="/cgu" target="_blank">conditions d’utilisation</a>).</span>
          </label>
          {manquants.length > 0 && <p class="alert">Il manque {manquants.join(', ')} (étape 1).</p>}
          <button class="btn btn-vert" disabled={!accepte || occupe || manquants.length > 0} onClick={envoyer}>
            {occupe ? 'Envoi…' : f.statut === 'a_corriger' ? 'Renvoyer au bureau' : 'Envoyer au bureau'}
          </button>
          {err && <p class="alert alert-ko">{err}</p>}
        </div>
      )}
      {f.statut === 'publiee' && f.slug && <a class="btn btn-ligne" href={`/commerces/${f.slug}`}>Voir ma fiche en ligne</a>}
    </div>
  );
}
