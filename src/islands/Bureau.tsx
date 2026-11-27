import { useEffect, useState } from 'preact/hooks';
import { sb, photoUrl } from '../lib/supabase';
import { useMoi, Connexion, Chargement, messageErreur } from './lib/auth';
import { actionsCommerce, completude, fmtCreneau, fmtDate } from '../lib/format';

type Onglet = 'fiches' | 'evenements' | 'signalements';

export default function Bureau() {
  const moi = useMoi();
  const [onglet, setOnglet] = useState<Onglet>('fiches');
  const [fiches, setFiches] = useState<any[] | null>(null);
  const [evs, setEvs] = useState<any[] | null>(null);
  const [sigs, setSigs] = useState<any[] | null>(null);

  async function charger() {
    const [f, e, s] = await Promise.all([
      sb().from('commerces').select('*').order('updated_at', { ascending: false }),
      sb().from('evenements').select('*, commerces(nom)').order('debut', { ascending: false }).limit(100),
      sb().from('signalements').select('*, messages(id, texte, salon, fichier_nom, created_at, supprime_le, auteur_id)').eq('traite', false).order('created_at'),
    ]);
    setFiches(f.data || []); setEvs(e.data || []); setSigs(s.data || []);
  }
  useEffect(() => { if (moi.profil?.role === 'bureau') charger(); }, [moi.profil?.role]);

  if (moi.chargement) return <Chargement />;
  if (!moi.session) return <Connexion titre="Espace bureau" />;
  if (moi.profil?.role !== 'bureau') return <div class="alert alert-ko">Cet espace est réservé aux membres du bureau.</div>;
  if (!fiches || !evs || !sigs) return <Chargement />;

  const aTraiter = fiches.filter((f) => f.statut === 'envoyee').length + fiches.filter((f) => f.modifiee_apres_publication).length;
  const evAttente = evs.filter((e) => e.statut === 'propose').length;
  const onglets: [Onglet, string, number][] = [['fiches', 'Fiches', aTraiter], ['evenements', 'Événements', evAttente], ['signalements', 'Signalements', sigs.length]];

  return (
    <div class="stack" style="gap:24px">
      <div>
        <p class="eyebrow">Bureau</p>
        <h1 style="font-size:clamp(2.2rem,6vw,3.4rem)">Le tableau du bureau</h1>
      </div>
      <div class="tabs" role="tablist">
        {onglets.map(([k, l, n]) => (
          <button class="chip" role="tab" aria-selected={onglet === k} aria-pressed={onglet === k} onClick={() => setOnglet(k)}>
            {l}{n > 0 && <span class="badge badge-soleil" style="margin-left:8px;min-height:22px">{n}</span>}
          </button>
        ))}
      </div>
      {onglet === 'fiches' && <Fiches fiches={fiches} recharger={charger} />}
      {onglet === 'evenements' && <Evenements evs={evs} fiches={fiches} recharger={charger} />}
      {onglet === 'signalements' && <Signalements sigs={sigs} recharger={charger} />}
    </div>
  );
}

/* ---------- Fiches ---------- */
const GROUPES: [string, string, (f: any) => boolean][] = [
  ['envoyee', 'À valider', (f) => f.statut === 'envoyee'],
  ['modif', 'Modifiées depuis la validation', (f) => f.statut === 'publiee' && f.modifiee_apres_publication],
  ['a_corriger', 'Renvoyées en correction', (f) => f.statut === 'a_corriger'],
  ['publiee', 'En ligne', (f) => f.statut === 'publiee' && !f.modifiee_apres_publication],
  ['brouillon', 'Brouillons en cours', (f) => f.statut === 'brouillon'],
  ['suspendue', 'Suspendues', (f) => f.statut === 'suspendue'],
];

function Fiches({ fiches, recharger }: { fiches: any[]; recharger: () => void }) {
  const [ouverte, setOuverte] = useState<string | null>(null);
  return (
    <div class="stack" style="gap:28px">
      {GROUPES.map(([k, titre, test]) => {
        const l = fiches.filter(test);
        if (!l.length) return null;
        return (
          <section class="stack">
            <h2 class="h-small">{titre} ({l.length})</h2>
            {l.map((f) => (
              <div class="card bur-fiche">
                <button type="button" class="bur-tete" onClick={() => setOuverte(ouverte === f.id ? null : f.id)} aria-expanded={ouverte === f.id}>
                  {f.photos?.[0] ? <img class="vignette" src={photoUrl(f.photos[0])} alt="" /> : <span class="vignette vide" />}
                  <span><strong>{f.nom || 'Sans nom'}</strong><br /><span class="hint">{f.metier || f.categorie} · {fmtDate(f.updated_at, { day: 'numeric', month: 'short' })} · {completude(f).pct} %</span></span>
                </button>
                {ouverte === f.id && <DetailFiche f={f} recharger={recharger} />}
              </div>
            ))}
          </section>
        );
      })}
      {fiches.length === 0 && <p class="muted">Aucune fiche pour l’instant.</p>}
    </div>
  );
}

function DetailFiche({ f, recharger }: { f: any; recharger: () => void }) {
  const [comment, setComment] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  async function maj(patch: any) {
    setOccupe(true); setErr('');
    const { error } = await sb().from('commerces').update(patch).eq('id', f.id);
    setOccupe(false);
    if (error) return setErr(messageErreur(error));
    recharger();
  }
  const liens = actionsCommerce(f).filter((a) => !['itineraire', 'waze', 'plans'].includes(a.type));
  return (
    <div class="stack bur-detail">
      {f.photos?.length > 0 && <div class="bur-photos">{f.photos.map((p: string) => <a href={photoUrl(p)} target="_blank"><img src={photoUrl(p)} alt="" /></a>)}</div>}
      <dl class="bur-dl">
        <dt>Catégorie</dt><dd>{f.categorie || '—'} · {f.metier || '—'}</dd>
        <dt>Équipe</dt><dd>{f.equipe || '—'}</dd>
        <dt>Adresse</dt><dd>{f.adresse || '—'} {f.lat != null ? '✓ localisée' : '⚠ non localisée'}</dd>
        <dt>Téléphone</dt><dd>{f.telephone || '—'}</dd>
        <dt>E-mail</dt><dd>{f.email || '—'}</dd>
        <dt>Présentation</dt><dd style="white-space:pre-line">{f.description || '—'}</dd>
        <dt>Horaires</dt><dd style="white-space:pre-line">{f.horaires || '—'}</dd>
        <dt>Services</dt><dd>{(f.services || []).join(', ') || '—'}</dd>
        <dt>Liens</dt><dd class="row">{liens.length ? liens.map((a) => <a href={a.href} target="_blank" rel="noopener">{a.label}</a>) : '—'}</dd>
        <dt>Charte</dt><dd>{f.charte_acceptee_le ? `acceptée le ${fmtDate(f.charte_acceptee_le, { dateStyle: 'long' })}` : 'non acceptée'}</dd>
      </dl>
      {f.statut !== 'publiee' && f.statut !== 'brouillon' && (
        <label class="field"><span>Message au commerçant (obligatoire pour une correction)</span>
          <textarea value={comment} onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)} placeholder="Ex. : merci d’ajouter une photo de la vitrine et vos horaires." />
        </label>
      )}
      <div class="row">
        {f.statut !== 'publiee' && f.statut !== 'brouillon' && (
          <>
            <button class="btn btn-vert btn-petit" disabled={occupe} onClick={() => maj({ statut: 'publiee' })}>Publier</button>
            <button class="btn btn-ligne btn-petit" disabled={occupe || !comment.trim()} onClick={() => maj({ statut: 'a_corriger', commentaire_bureau: comment.trim() })}>Renvoyer en correction</button>
          </>
        )}
        {f.statut === 'publiee' && (
          <>
            {f.slug && <a class="btn btn-ligne btn-petit" href={`/commerces/${f.slug}`} target="_blank">Voir en ligne</a>}
            {f.modifiee_apres_publication && <button class="btn btn-vert btn-petit" disabled={occupe} onClick={() => maj({ modifiee_apres_publication: false })}>Modifications vues</button>}
            <button class="btn btn-brique btn-petit" disabled={occupe} onClick={() => confirm('Retirer cette fiche du site ?') && maj({ statut: 'suspendue' })}>Suspendre</button>
          </>
        )}
      </div>
      {f.statut === 'publiee' && f.modifiee_apres_publication && <p class="hint">Le commerçant a modifié sa fiche depuis la validation. Elle est restée en ligne : vérifiez puis cliquez « Modifications vues ».</p>}
      {err && <p class="alert alert-ko">{err}</p>}
    </div>
  );
}

/* ---------- Événements ---------- */
function Evenements({ evs, fiches, recharger }: { evs: any[]; fiches: any[]; recharger: () => void }) {
  const [nouveau, setNouveau] = useState(false);
  const attente = evs.filter((e) => e.statut === 'propose');
  const autres = evs.filter((e) => e.statut !== 'propose');
  return (
    <div class="stack" style="gap:28px">
      <div class="row" style="justify-content:space-between">
        <h2 class="h-small">À valider ({attente.length})</h2>
        {!nouveau && <button class="btn btn-vert btn-petit" onClick={() => setNouveau(true)}>Créer un événement</button>}
      </div>
      {nouveau && <NouvelEvenement fiches={fiches} fermer={() => { setNouveau(false); recharger(); }} />}
      {attente.length === 0 && <p class="muted">Rien en attente.</p>}
      {attente.map((e) => <LigneEv e={e} recharger={recharger} />)}
      <h2 class="h-small">Publiés et refusés</h2>
      {autres.map((e) => <LigneEv e={e} recharger={recharger} />)}
    </div>
  );
}

function LigneEv({ e, recharger }: { e: any; recharger: () => void }) {
  const [motif, setMotif] = useState('');
  const [err, setErr] = useState('');
  async function maj(patch: any) {
    const { error } = await sb().from('evenements').update(patch).eq('id', e.id);
    if (error) return setErr(messageErreur(error));
    recharger();
  }
  async function supprimer() {
    if (!confirm('Supprimer définitivement cet événement ?')) return;
    const { error } = await sb().from('evenements').delete().eq('id', e.id);
    if (error) return setErr(messageErreur(error));
    recharger();
  }
  return (
    <div class="card stack">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div>
          <strong style="font-size:1.15rem">{e.titre}</strong>
          <p class="hint">{fmtCreneau(e.debut, e.fin)}{e.lieu && ` · ${e.lieu}`}{e.commerces?.nom && ` · ${e.commerces.nom}`}</p>
        </div>
        <span class={`badge ${e.statut === 'publie' ? 'badge-vert' : e.statut === 'refuse' ? 'badge-brique' : 'badge-soleil'}`}>{e.statut === 'publie' ? 'Publié' : e.statut === 'refuse' ? 'Refusé' : 'En attente'}</span>
      </div>
      {e.description && <p style="white-space:pre-line">{e.description}</p>}
      {e.statut === 'propose' && (
        <>
          <input class="input" value={motif} onInput={(x) => setMotif((x.target as HTMLInputElement).value)} placeholder="Motif en cas de refus" />
          <div class="row">
            <button class="btn btn-vert btn-petit" onClick={() => maj({ statut: 'publie' })}>Publier</button>
            <button class="btn btn-ligne btn-petit" disabled={!motif.trim()} onClick={() => maj({ statut: 'refuse', commentaire_bureau: motif.trim() })}>Refuser</button>
          </div>
        </>
      )}
      {e.statut === 'publie' && <div class="row"><button class="lien" onClick={() => maj({ statut: 'propose' })}>Dépublier</button><button class="lien" style="color:var(--brique)" onClick={supprimer}>Supprimer</button></div>}
      {err && <p class="alert alert-ko">{err}</p>}
    </div>
  );
}

function NouvelEvenement({ fiches, fermer }: { fiches: any[]; fermer: () => void }) {
  const [f, setF] = useState({ titre: '', date: '', heure: '10:00', heureFin: '', lieu: 'Avenue des Mimosas', description: '', categorie: 'Animation', commerce_id: '' });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  async function go(e: Event) {
    e.preventDefault();
    const debut = new Date(`${f.date}T${f.heure}`);
    const fin = f.heureFin ? new Date(`${f.date}T${f.heureFin}`) : null;
    const { error } = await sb().from('evenements').insert({
      titre: f.titre.trim(), description: f.description.trim(), debut: debut.toISOString(), fin: fin?.toISOString() || null,
      lieu: f.lieu.trim(), categorie: f.categorie, commerce_id: f.commerce_id || null, statut: 'publie',
    });
    if (error) return setErr(messageErreur(error));
    fermer();
  }
  return (
    <form class="card stack" onSubmit={go}>
      <label class="field"><span>Titre *</span><input required minLength={3} maxLength={120} value={f.titre} onInput={set('titre')} placeholder="Le centre-ville sort dehors" /></label>
      <div class="grid grid-3">
        <label class="field"><span>Date *</span><input type="date" required value={f.date} onInput={set('date')} /></label>
        <label class="field"><span>Début *</span><input type="time" required value={f.heure} onInput={set('heure')} /></label>
        <label class="field"><span>Fin</span><input type="time" value={f.heureFin} onInput={set('heureFin')} /></label>
      </div>
      <label class="field"><span>Lieu</span><input value={f.lieu} onInput={set('lieu')} /></label>
      <label class="field"><span>Type</span><select value={f.categorie} onChange={set('categorie')}>{['Animation', 'Marché', 'Dégustation', 'Atelier', 'Soirée', 'Rencontre des adhérents', 'Bon plan'].map((c) => <option>{c}</option>)}</select></label>
      <label class="field"><span>Commerce associé</span><select value={f.commerce_id} onChange={set('commerce_id')}><option value="">Aucun (événement collectif)</option>{fiches.filter((x) => x.statut === 'publiee').map((x) => <option value={x.id}>{x.nom}</option>)}</select></label>
      <label class="field"><span>Description</span><textarea value={f.description} onInput={set('description')} maxLength={1200} /></label>
      <div class="row"><button class="btn btn-vert">Publier</button><button type="button" class="btn btn-ligne" onClick={fermer}>Annuler</button></div>
      {err && <p class="alert alert-ko">{err}</p>}
    </form>
  );
}

/* ---------- Signalements ---------- */
function Signalements({ sigs, recharger }: { sigs: any[]; recharger: () => void }) {
  if (!sigs.length) return <p class="muted">Aucun signalement en attente. Le Comptoir est calme.</p>;
  async function classer(id: number) { await sb().from('signalements').update({ traite: true }).eq('id', id); recharger(); }
  async function supprimer(mid: number) {
    if (!confirm('Supprimer ce message pour tout le monde ?')) return;
    await sb().rpc('supprimer_message', { p_id: mid }); recharger();
  }
  return (
    <div class="stack">
      {sigs.map((s) => (
        <div class="card stack">
          <p class="hint">#{s.messages?.salon} · {fmtDate(s.messages?.created_at, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          <blockquote class="bur-quote">{s.messages?.supprime_le ? 'Message déjà supprimé.' : (s.messages?.texte || s.messages?.fichier_nom)}</blockquote>
          {s.motif && <p><strong>Motif :</strong> {s.motif}</p>}
          <div class="row">
            {!s.messages?.supprime_le && <button class="btn btn-brique btn-petit" onClick={() => supprimer(s.message_id)}>Supprimer le message</button>}
            <button class="btn btn-ligne btn-petit" onClick={() => classer(s.id)}>Classer sans suite</button>
          </div>
        </div>
      ))}
    </div>
  );
}
