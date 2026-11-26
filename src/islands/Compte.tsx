import { useEffect, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import { sb } from '../lib/supabase';
import { useMoi, Connexion, Chargement, deconnexion, messageErreur } from './lib/auth';
import { fmtDate } from '../lib/format';

interface Props { fidelite: boolean; email: string }

export default function Compte({ fidelite, email }: Props) {
  const moi = useMoi();
  if (moi.chargement) return <Chargement />;
  if (!moi.session || !moi.profil) {
    return (
      <Connexion
        titre="Mon compte"
        intro={<p class="muted">{fidelite ? 'Votre carte de fidélité Esprit Balma, vos commerces, l’espace commerçant : tout part d’ici.' : 'Habitant ou commerçant : un seul compte pour tout Esprit Balma.'}</p>}
      />
    );
  }
  const p = moi.profil;
  return (
    <div class="stack" style="gap:24px">
      <Bienvenue prenom={p.prenom} onSave={moi.recharger} />
      {fidelite && <MaCarte code={p.code_membre} prenom={p.prenom} />}
      <div class="grid grid-2">
        {(p.role === 'commercant' || p.role === 'bureau') ? (
          <a class="card tuile" href="/espace"><span class="h-small">Commerçant</span><h3>Mon espace commerçant</h3><p class="muted">Ma fiche, mes événements, mes statistiques.</p></a>
        ) : (
          <a class="card tuile" href="/espace/fiche"><span class="h-small">Vous êtes commerçant ?</span><h3>Référencer mon commerce</h3><p class="muted">4 étapes depuis votre téléphone, sauvegarde automatique.</p></a>
        )}
        {moi.adherent && (
          <a class="card tuile" href="/comptoir"><span class="h-small">Adhérents</span><h3>Le Comptoir</h3><p class="muted">La messagerie d’entraide entre commerçants.</p></a>
        )}
        {p.role === 'bureau' && (
          <a class="card tuile tuile-vert" href="/bureau"><span class="h-small">Bureau</span><h3>Espace bureau</h3><p>Valider les fiches, publier les événements, modérer.</p></a>
        )}
      </div>
      <div class="card stack">
        <p class="h-small">Mon compte</p>
        <p>Connecté avec <strong>{p.email}</strong></p>
        <div class="row">
          <button class="btn btn-ligne btn-petit" onClick={deconnexion}>Me déconnecter</button>
          <a class="lien" href={`mailto:${email}?subject=${encodeURIComponent('Suppression de mon compte Esprit Balma')}&body=${encodeURIComponent(`Bonjour,\n\nMerci de supprimer mon compte et mes données (adresse : ${p.email}).\n`)}`}>Supprimer mon compte</a>
        </div>
      </div>
    </div>
  );
}

function Bienvenue({ prenom, onSave }: { prenom: string | null; onSave: () => Promise<void> }) {
  const [edit, setEdit] = useState(!prenom);
  const [v, setV] = useState(prenom || '');
  const [err, setErr] = useState('');
  async function save(e: Event) {
    e.preventDefault();
    const { data } = await sb().auth.getUser();
    const { error } = await sb().from('profiles').update({ prenom: v.trim() }).eq('id', data.user!.id);
    if (error) return setErr(messageErreur(error));
    setEdit(false); onSave();
  }
  if (!edit) {
    return (
      <div>
        <p class="hand" style="font-size:1.8rem;color:var(--vert)">Bonjour {prenom} !</p>
        <button class="lien" onClick={() => setEdit(true)}>Modifier mon prénom</button>
      </div>
    );
  }
  return (
    <form class="card stack" onSubmit={save}>
      <label class="field"><span>Votre prénom</span><input required maxLength={60} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} autoComplete="given-name" /></label>
      <small class="hint">Il s’affiche auprès des commerçants quand ils créditent vos points, et au Comptoir pour les adhérents.</small>
      <button class="btn btn-vert">Enregistrer</button>
      {err && <p class="alert alert-ko">{err}</p>}
    </form>
  );
}

interface Ligne { id: number; points: number; created_at: string; commerce_id: string }

function MaCarte({ code, prenom }: { code: string; prenom: string | null }) {
  const [qr, setQr] = useState('');
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [noms, setNoms] = useState<Record<string, string>>({});

  useEffect(() => {
    QRCode.toString(code, { type: 'svg', margin: 1, color: { dark: '#1B1B1B', light: '#FFFFFF' } }).then(setQr);
    (async () => {
      const { data } = await sb().from('points').select('id,points,created_at,commerce_id').order('created_at', { ascending: false }).limit(200);
      const l = (data || []) as Ligne[];
      setLignes(l);
      const ids = [...new Set(l.map((x) => x.commerce_id))];
      if (ids.length) {
        const { data: cs } = await sb().from('commerces_publics').select('id,nom').in('id', ids);
        setNoms(Object.fromEntries((cs || []).map((c: any) => [c.id, c.nom])));
      }
    })();
  }, [code]);

  const parCommerce = Object.entries(
    (lignes || []).reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.commerce_id]: (acc[l.commerce_id] || 0) + l.points }), {}),
  ).sort((a, b) => b[1] - a[1]);
  const total = parCommerce.reduce((s, [, n]) => s + n, 0);

  return (
    <section class="carte-fid">
      <div class="cf-recto">
        <div>
          <p class="h-small" style="color:var(--soleil)">Ma carte Esprit Balma</p>
          <p class="cf-nom">{prenom || 'Membre'}</p>
          <p class="cf-code" aria-label={`Code membre ${code.split('').join(' ')}`}>{code}</p>
          <p class="cf-total"><strong>{total}</strong> point{total > 1 ? 's' : ''}</p>
        </div>
        <div class="cf-qr" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR code de votre code membre" role="img" />
      </div>
      <p class="hint" style="margin-top:10px">Montrez ce code en caisse chez un commerçant adhérent : il crédite vos points.</p>
      {lignes === null ? <Chargement /> : lignes.length === 0 ? null : (
        <div class="card stack" style="margin-top:16px">
          <p class="h-small">Mes points par commerce</p>
          <ul class="cf-liste">{parCommerce.map(([id, n]) => <li><span>{noms[id] || 'Commerce'}</span><strong>{n}</strong></li>)}</ul>
          <details>
            <summary class="lien">Historique</summary>
            <ul class="cf-liste cf-histo">
              {lignes.map((l) => <li><span>{fmtDate(l.created_at, { day: 'numeric', month: 'short', year: 'numeric' })} · {noms[l.commerce_id] || 'Commerce'}</span><strong>+{l.points}</strong></li>)}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
