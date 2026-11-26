import { useEffect, useState } from 'preact/hooks';
import { sb, photoUrl } from '../lib/supabase';
import { useMoi, Connexion, Chargement, messageErreur } from './lib/auth';
import { completude, fmtCreneau } from '../lib/format';

const STATUT: Record<string, [string, string]> = {
  brouillon: ['Brouillon', ''],
  envoyee: ['En attente de validation', 'badge-soleil'],
  a_corriger: ['À corriger', 'badge-brique'],
  publiee: ['En ligne', 'badge-vert'],
  suspendue: ['Suspendue', 'badge-brique'],
};
const STATUT_EV: Record<string, [string, string]> = {
  propose: ['En attente', 'badge-soleil'], publie: ['Publié', 'badge-vert'], refuse: ['Refusé', 'badge-brique'],
};
const LIB_STATS: Record<string, string> = {
  vue: 'Vues de la fiche', itineraire: 'Itinéraires', appel: 'Appels', whatsapp: 'WhatsApp', waze: 'Waze', plans: 'Plans',
  avis: 'Avis Google', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', site: 'Site web', email: 'E-mails',
};

export default function Espace({ fidelite }: { fidelite: boolean }) {
  const moi = useMoi();
  const [fiches, setFiches] = useState<any[] | null>(null);

  async function charger() {
    const { data } = await sb().from('commerces').select('*').eq('owner_id', moi.session!.user.id).order('created_at');
    setFiches(data || []);
  }
  useEffect(() => { if (moi.session) charger(); }, [moi.session]);

  if (moi.chargement) return <Chargement />;
  if (!moi.session) return <Connexion titre="Espace commerçant" intro={<p class="muted">Connectez-vous avec l’adresse e-mail utilisée pour référencer votre commerce.</p>} />;
  if (fiches === null) return <Chargement />;

  if (fiches.length === 0) {
    return (
      <div class="card stack">
        <h1 style="font-size:2.4rem">Bienvenue !</h1>
        <p class="muted">Vous n’avez pas encore de fiche commerce. Quatre étapes depuis votre téléphone, et le bureau la met en ligne.</p>
        <a class="btn btn-vert" href="/espace/fiche">Référencer mon commerce</a>
      </div>
    );
  }

  const publiee = fiches.find((f) => f.statut === 'publiee');
  return (
    <div class="stack" style="gap:28px">
      <div>
        <p class="eyebrow">Espace commerçant</p>
        <h1 style="font-size:clamp(2.2rem,6vw,3.4rem)">Bonjour{moi.profil?.prenom ? ` ${moi.profil.prenom}` : ''}.</h1>
      </div>
      {fiches.map((f) => <CarteFiche f={f} />)}
      {publiee && <Stats commerceId={publiee.id} />}
      {fidelite && publiee && <Crediter commerces={fiches.filter((f) => f.statut === 'publiee')} />}
      <Evenements commerces={fiches} adherent={moi.adherent} />
      {moi.adherent && (
        <a class="card tuile" href="/comptoir"><span class="h-small">Adhérents</span><h3>Le Comptoir</h3><p class="muted">Bons plans, entraide, préparation des événements : la messagerie des adhérents.</p></a>
      )}
      <p class="hint">Plusieurs commerces ? <a href="/espace/fiche?nouveau=1">Référencer un autre commerce</a></p>
    </div>
  );
}

function CarteFiche({ f }: { f: any }) {
  const { pct, manque } = completude(f);
  const [lib, cls] = STATUT[f.statut] || ['', ''];
  return (
    <section class="card stack fiche-dash">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div class="row" style="gap:14px;align-items:center">
          {f.photos?.[0] && <img class="vignette" src={photoUrl(f.photos[0])} alt="" />}
          <div>
            <p class="h-small">Ma fiche</p>
            <h2 style="font-size:1.9rem">{f.nom || 'Sans nom'}</h2>
          </div>
        </div>
        <span class={`badge ${cls}`}>{lib}</span>
      </div>
      {f.statut === 'a_corriger' && <div class="alert alert-ko"><strong>Correction demandée :</strong> {f.commentaire_bureau}</div>}
      {f.statut === 'envoyee' && <p class="muted">Le bureau relit votre fiche. Vous serez en ligne dès sa validation.</p>}
      {f.statut === 'suspendue' && <p class="alert alert-ko">Votre fiche a été retirée du site par le bureau. Écrivez-lui pour en parler.</p>}
      <div>
        <p class="hint">Fiche complète à <strong>{pct} %</strong></p>
        <div class="progress"><span style={`width:${pct}%`} /></div>
        {manque.length > 0 && <p class="hint" style="margin-top:6px">À ajouter : {manque.join(', ')}.</p>}
      </div>
      <div class="row">
        <a class="btn btn-vert btn-petit" href={`/espace/fiche?id=${f.id}`}>{f.statut === 'brouillon' ? 'Continuer ma fiche' : f.statut === 'a_corriger' ? 'Corriger ma fiche' : 'Modifier ma fiche'}</a>
        {f.statut === 'publiee' && f.slug && <a class="btn btn-ligne btn-petit" href={`/commerces/${f.slug}`}>Voir en ligne</a>}
      </div>
    </section>
  );
}

function Stats({ commerceId }: { commerceId: string }) {
  const [lignes, setLignes] = useState<any[] | null>(null);
  useEffect(() => {
    const depuis = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    sb().from('stats_fiches').select('type,nb').eq('commerce_id', commerceId).gte('jour', depuis).then(({ data }) => setLignes(data || []));
  }, [commerceId]);
  if (!lignes) return null;
  const tot = lignes.reduce<Record<string, number>>((a, l) => ({ ...a, [l.type]: (a[l.type] || 0) + l.nb }), {});
  const cles = ['vue', 'itineraire', 'appel', ...Object.keys(tot).filter((k) => !['vue', 'itineraire', 'appel'].includes(k))];
  return (
    <section class="card stack">
      <p class="h-small">Ma fiche ces 30 derniers jours</p>
      <div class="stats">
        {cles.map((k) => <div><strong>{tot[k] || 0}</strong><span>{LIB_STATS[k] || k}</span></div>)}
      </div>
      <p class="hint">Comptage anonyme : nombre de fois où votre fiche a été ouverte et où un bouton a été touché.</p>
    </section>
  );
}

function Crediter({ commerces }: { commerces: any[] }) {
  const [code, setCode] = useState('');
  const [points, setPoints] = useState('10');
  const [commerce, setCommerce] = useState(commerces[0]?.id);
  const [msg, setMsg] = useState<[string, boolean] | null>(null);
  const [occupe, setOccupe] = useState(false);
  async function go(e: Event) {
    e.preventDefault();
    setOccupe(true); setMsg(null);
    const { data, error } = await sb().rpc('crediter_points', { p_code: code.trim().toUpperCase(), p_commerce: commerce, p_points: parseInt(points, 10) });
    setOccupe(false);
    if (error) return setMsg([messageErreur(error), false]);
    setMsg([`${points} points crédités à ${data.prenom}. Total chez vous : ${data.total}.`, true]);
    setCode('');
  }
  return (
    <section class="card stack">
      <p class="h-small">Fidélité</p>
      <h2 style="font-size:1.8rem">Créditer des points</h2>
      <form class="stack" onSubmit={go}>
        {commerces.length > 1 && (
          <label class="field"><span>Commerce</span>
            <select value={commerce} onChange={(e) => setCommerce((e.target as HTMLSelectElement).value)}>{commerces.map((c) => <option value={c.id}>{c.nom}</option>)}</select>
          </label>
        )}
        <label class="field"><span>Code membre du client</span>
          <input class="code-input" value={code} maxLength={6} autoCapitalize="characters" autoComplete="off" required
            onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="ABC234" />
        </label>
        <label class="field"><span>Points</span>
          <input type="number" min={1} max={1000} value={points} required onInput={(e) => setPoints((e.target as HTMLInputElement).value)} />
        </label>
        <button class="btn btn-vert" disabled={occupe || code.length !== 6}>{occupe ? '…' : 'Créditer'}</button>
      </form>
      {msg && <p class={`alert ${msg[1] ? 'alert-ok' : 'alert-ko'}`} role="status">{msg[0]}</p>}
    </section>
  );
}

function Evenements({ commerces, adherent }: { commerces: any[]; adherent: boolean }) {
  const [liste, setListe] = useState<any[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [f, setF] = useState({ titre: '', date: '', heure: '10:00', heureFin: '', lieu: '', description: '', categorie: 'Animation', commerce_id: commerces.find((c) => c.statut === 'publiee')?.id || '' });
  const [msg, setMsg] = useState<[string, boolean] | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function charger() {
    const { data } = await sb().from('evenements').select('*').order('debut', { ascending: false }).limit(20);
    setListe(data || []);
  }
  useEffect(() => { charger(); }, []);

  async function proposer(e: Event) {
    e.preventDefault();
    setOccupe(true); setMsg(null);
    const debut = new Date(`${f.date}T${f.heure}`);
    const fin = f.heureFin ? new Date(`${f.date}T${f.heureFin}`) : null;
    if (fin && fin < debut) { setOccupe(false); return setMsg(['L’heure de fin est avant l’heure de début.', false]); }
    const { error } = await sb().from('evenements').insert({
      titre: f.titre.trim(), description: f.description.trim(), debut: debut.toISOString(), fin: fin?.toISOString() || null,
      lieu: f.lieu.trim(), categorie: f.categorie, commerce_id: f.commerce_id || null,
    });
    setOccupe(false);
    if (error) return setMsg([messageErreur(error), false]);
    setMsg(['Événement envoyé au bureau. Il apparaîtra dans l’agenda après validation.', true]);
    setOuvert(false);
    setF({ ...f, titre: '', description: '', date: '' });
    charger();
  }
  const set = (k: string) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  return (
    <section class="card stack">
      <p class="h-small">Agenda</p>
      <div class="row" style="justify-content:space-between">
        <h2 style="font-size:1.8rem">Mes événements</h2>
        {adherent && !ouvert && <button class="btn btn-vert btn-petit" onClick={() => setOuvert(true)}>Proposer un événement</button>}
      </div>
      {!adherent && <p class="muted">Vous pourrez proposer des événements dès que votre fiche sera en ligne.</p>}
      {ouvert && (
        <form class="stack" onSubmit={proposer}>
          <label class="field"><span>Titre *</span><input required minLength={3} maxLength={120} value={f.titre} onInput={set('titre')} placeholder="Dégustation des vins de fête" /></label>
          <div class="grid grid-3">
            <label class="field"><span>Date *</span><input type="date" required value={f.date} onInput={set('date')} min={new Date().toISOString().slice(0, 10)} /></label>
            <label class="field"><span>Début *</span><input type="time" required value={f.heure} onInput={set('heure')} /></label>
            <label class="field"><span>Fin</span><input type="time" value={f.heureFin} onInput={set('heureFin')} /></label>
          </div>
          <label class="field"><span>Lieu</span><input maxLength={160} value={f.lieu} onInput={set('lieu')} placeholder="Dans la boutique, avenue des Mimosas…" /></label>
          <label class="field"><span>Type</span>
            <select value={f.categorie} onChange={set('categorie')}>{['Animation', 'Dégustation', 'Atelier', 'Soirée', 'Marché', 'Bon plan'].map((c) => <option>{c}</option>)}</select>
          </label>
          {commerces.length > 1 && (
            <label class="field"><span>Commerce</span>
              <select value={f.commerce_id} onChange={set('commerce_id')}><option value="">Aucun</option>{commerces.filter((c) => c.statut === 'publiee').map((c) => <option value={c.id}>{c.nom}</option>)}</select>
            </label>
          )}
          <label class="field"><span>Description</span><textarea maxLength={1200} value={f.description} onInput={set('description')} placeholder="Ce qu’on va vivre, pour qui, s’il faut réserver." /></label>
          <div class="row">
            <button class="btn btn-vert" disabled={occupe}>{occupe ? 'Envoi…' : 'Envoyer au bureau'}</button>
            <button type="button" class="btn btn-ligne" onClick={() => setOuvert(false)}>Annuler</button>
          </div>
        </form>
      )}
      {msg && <p class={`alert ${msg[1] ? 'alert-ok' : 'alert-ko'}`} role="status">{msg[0]}</p>}
      {liste.length > 0 && (
        <ul class="ev-liste">
          {liste.map((e) => {
            const [lib, cls] = STATUT_EV[e.statut];
            return (
              <li>
                <div><strong>{e.titre}</strong><p class="hint">{fmtCreneau(e.debut, e.fin)}</p>{e.statut === 'refuse' && e.commentaire_bureau && <p class="hint">Motif : {e.commentaire_bureau}</p>}</div>
                <span class={`badge ${cls}`}>{lib}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
