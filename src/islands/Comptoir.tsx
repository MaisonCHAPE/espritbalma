import { useEffect, useRef, useState } from 'preact/hooks';
import { sb } from '../lib/supabase';
import { useMoi, Connexion, Chargement, messageErreur } from './lib/auth';
import { fmtDate } from '../lib/format';

interface Salon { slug: string; nom: string; description: string; ecriture_bureau: boolean }
interface Message {
  id: number; salon: string; auteur_id: string | null; texte: string | null; created_at: string;
  fichier_chemin: string | null; fichier_nom: string | null; fichier_type: string | null; fichier_taille: number | null; supprime_le: string | null;
}
interface Membre { id: string; prenom: string; commerce: string | null; bureau: boolean }

const TYPES_OK = 'image/jpeg,image/png,image/webp,image/heic,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods';
const MAX = 10 * 1024 * 1024;

export default function Comptoir() {
  const moi = useMoi();
  const [salons, setSalons] = useState<Salon[]>([]);
  const [salon, setSalon] = useState('general');
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [membres, setMembres] = useState<Record<string, Membre>>({});
  const bas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moi.session || !moi.adherent) return;
    sb().from('salons').select('*').order('ordre').then(({ data }) => setSalons(data || []));
    sb().from('membres_comptoir').select('*').then(({ data }) => setMembres(Object.fromEntries((data || []).map((m: Membre) => [m.id, m]))));
    const h = location.hash.slice(1);
    if (h) setSalon(h);
  }, [moi.session, moi.adherent]);

  useEffect(() => {
    if (!moi.session || !moi.adherent) return;
    setMessages(null);
    sb().from('messages').select('*').eq('salon', salon).order('created_at', { ascending: false }).limit(100)
      .then(({ data }) => setMessages(((data || []) as Message[]).reverse()));
    const ch = sb().channel(`salon-${salon}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `salon=eq.${salon}` }, (p) => {
        setMessages((m) => (m && !m.some((x) => x.id === (p.new as Message).id) ? [...m, p.new as Message] : m));
        const a = (p.new as Message).auteur_id;
        if (a && !membres[a]) sb().from('membres_comptoir').select('*').eq('id', a).maybeSingle().then(({ data }) => data && setMembres((ms) => ({ ...ms, [a]: data })));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `salon=eq.${salon}` }, (p) => {
        setMessages((m) => m?.map((x) => (x.id === (p.new as Message).id ? (p.new as Message) : x)) || m);
      })
      .subscribe();
    history.replaceState(null, '', `#${salon}`);
    return () => { sb().removeChannel(ch); };
  }, [salon, moi.session, moi.adherent]);

  useEffect(() => { bas.current?.scrollIntoView({ block: 'end' }); }, [messages?.length]);

  if (moi.chargement) return <Chargement />;
  if (!moi.session) return <div class="wrap" style="max-width:720px;padding-top:32px"><Connexion titre="Le Comptoir" intro={<p class="muted">La messagerie d’entraide des commerçants adhérents.</p>} /></div>;
  if (!moi.adherent) {
    return (
      <div class="wrap" style="max-width:720px;padding-top:32px">
        <div class="card stack">
          <h1 style="font-size:2.4rem">Le Comptoir est réservé aux adhérents.</h1>
          <p class="muted">Il s’ouvre dès que votre fiche commerce est validée par le bureau.</p>
          <div class="row"><a class="btn btn-vert" href="/espace">Mon espace commerçant</a><a class="btn btn-ligne" href="/adherer">Adhérer</a></div>
        </div>
      </div>
    );
  }

  const s = salons.find((x) => x.slug === salon);
  const bureau = moi.profil?.role === 'bureau';
  const peutEcrire = !s?.ecriture_bureau || bureau;

  return (
    <div class="comptoir">
      <aside class="salons" aria-label="Salons">
        <p class="h-small salons-t">Le Comptoir</p>
        <div class="salons-l">
          {salons.map((x) => (
            <button type="button" class={`salon ${x.slug === salon ? 'on' : ''}`} onClick={() => setSalon(x.slug)} aria-current={x.slug === salon ? 'true' : undefined}>
              #{x.nom}
            </button>
          ))}
        </div>
      </aside>
      <section class="fil" aria-label={`Messages #${s?.nom || salon}`}>
        <header class="fil-h">
          <h1>#{s?.nom || salon}</h1>
          {s?.description && <p class="hint">{s.description}</p>}
        </header>
        <div class="msgs" role="log" aria-live="polite">
          {messages === null ? <Chargement /> : messages.length === 0 ? <p class="muted vide">Aucun message pour l’instant. Lancez la conversation !</p> :
            messages.map((m, i) => (
              <Bulle m={m} prev={messages[i - 1]} membre={m.auteur_id ? membres[m.auteur_id] : undefined}
                moi={m.auteur_id === moi.session!.user.id} bureau={bureau} />
            ))}
          <div ref={bas} />
        </div>
        {peutEcrire ? <Composer salon={salon} nom={s?.nom || salon} userId={moi.session.user.id} /> : <p class="lecture-seule">Salon réservé aux annonces du bureau.</p>}
      </section>
    </div>
  );
}

function Bulle({ m, prev, membre, moi, bureau }: { m: Message; prev?: Message; membre?: Membre; moi: boolean; bureau: boolean }) {
  const [url, setUrl] = useState('');
  const [menu, setMenu] = useState(false);
  const [info, setInfo] = useState('');
  const groupe = prev && prev.auteur_id === m.auteur_id && Date.parse(m.created_at) - Date.parse(prev.created_at) < 5 * 60000;
  const nouveauJour = !prev || fmtDate(prev.created_at, { dateStyle: 'short' }) !== fmtDate(m.created_at, { dateStyle: 'short' });

  useEffect(() => {
    if (m.fichier_chemin) sb().storage.from('comptoir').createSignedUrl(m.fichier_chemin, 3600).then(({ data }) => setUrl(data?.signedUrl || ''));
  }, [m.fichier_chemin]);

  async function supprimer() {
    if (!confirm('Supprimer ce message ?')) return;
    const { error } = await sb().rpc('supprimer_message', { p_id: m.id });
    if (error) setInfo(messageErreur(error));
    setMenu(false);
  }
  async function signaler() {
    const motif = prompt('Pourquoi signaler ce message au bureau ? (facultatif)') ?? null;
    if (motif === null) return;
    const { error } = await sb().from('signalements').insert({ message_id: m.id, motif: motif.slice(0, 300) });
    setInfo(error ? (/duplicate/i.test(error.message) ? 'Déjà signalé.' : messageErreur(error)) : 'Signalé au bureau. Merci.');
    setMenu(false);
  }

  const image = m.fichier_type?.startsWith('image/') && m.fichier_type !== 'image/heic';
  return (
    <>
      {nouveauJour && <p class="jour"><span>{fmtDate(m.created_at, { weekday: 'long', day: 'numeric', month: 'long' })}</span></p>}
      <article class={`msg ${groupe && !nouveauJour ? 'suite' : ''} ${moi ? 'moi' : ''}`}>
        {(!groupe || nouveauJour) && (
          <p class="msg-a">
            <strong>{membre?.prenom || 'Adhérent'}</strong>
            {membre?.commerce && <span> · {membre.commerce}</span>}
            {membre?.bureau && <span class="badge badge-vert" style="margin-left:6px;min-height:20px">Bureau</span>}
            <time dateTime={m.created_at}>{fmtDate(m.created_at, { hour: '2-digit', minute: '2-digit' })}</time>
          </p>
        )}
        {m.supprime_le ? <p class="msg-t supprime">Message supprimé.</p> : (
          <>
            {m.texte && <p class="msg-t">{m.texte}</p>}
            {m.fichier_chemin && (image && url ? (
              <a href={url} target="_blank" rel="noopener"><img class="msg-img" src={url} alt={m.fichier_nom || 'Photo'} loading="lazy" /></a>
            ) : (
              <a class="msg-f" href={url || '#'} target="_blank" rel="noopener">📎 {m.fichier_nom}{m.fichier_taille ? ` · ${Math.ceil(m.fichier_taille / 1024)} Ko` : ''}</a>
            ))}
            <div class="msg-menu">
              <button type="button" class="lien" aria-expanded={menu} onClick={() => setMenu(!menu)} aria-label="Actions sur le message">⋯</button>
              {menu && (
                <span class="row" style="gap:12px">
                  {!moi && <button type="button" class="lien" onClick={signaler}>Signaler</button>}
                  {(moi || bureau) && <button type="button" class="lien" style="color:var(--brique)" onClick={supprimer}>Supprimer</button>}
                </span>
              )}
            </div>
          </>
        )}
        {info && <p class="hint">{info}</p>}
      </article>
    </>
  );
}

function Composer({ salon, nom, userId }: { salon: string; nom: string; userId: string }) {
  const [texte, setTexte] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);

  async function envoyer(e?: Event) {
    e?.preventDefault();
    if (!texte.trim() && !fichier) return;
    setOccupe(true); setErr('');
    try {
      let f: any = {};
      if (fichier) {
        if (fichier.size > MAX) throw new Error('Fichier trop lourd (10 Mo maximum).');
        const propre = fichier.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
        const chemin = `${userId}/${salon}/${Date.now()}-${propre}`;
        const { error } = await sb().storage.from('comptoir').upload(chemin, fichier, { contentType: fichier.type || undefined });
        if (error) throw new Error(/mime|type/i.test(error.message) ? 'Type de fichier non accepté (photos, PDF, documents bureautiques).' : error.message);
        f = { fichier_chemin: chemin, fichier_nom: fichier.name.slice(0, 120), fichier_type: fichier.type, fichier_taille: fichier.size };
      }
      const { error } = await sb().from('messages').insert({ salon, texte: texte.trim() || null, ...f });
      if (error) throw error;
      setTexte(''); setFichier(null);
      ta.current?.focus();
    } catch (x) { setErr(messageErreur(x)); }
    setOccupe(false);
  }

  return (
    <form class="composer" onSubmit={envoyer}>
      {fichier && <p class="hint">📎 {fichier.name} <button type="button" class="lien" onClick={() => setFichier(null)}>retirer</button></p>}
      {err && <p class="alert alert-ko">{err}</p>}
      <div class="composer-l">
        <label class="pj" title="Joindre une photo ou un document">
          <input type="file" class="sr-only" accept={TYPES_OK} onChange={(e) => { setFichier((e.target as HTMLInputElement).files?.[0] || null); (e.target as HTMLInputElement).value = ''; }} />
          <span aria-hidden="true">＋</span><span class="sr-only">Joindre un fichier</span>
        </label>
        <textarea ref={ta} rows={1} maxLength={4000} value={texte} placeholder={`Écrire dans #${nom}`}
          onInput={(e) => { const t = e.target as HTMLTextAreaElement; setTexte(t.value); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 900px)').matches) { e.preventDefault(); envoyer(); } }} />
        <button class="btn btn-vert btn-petit" disabled={occupe || (!texte.trim() && !fichier)}>{occupe ? '…' : 'Envoyer'}</button>
      </div>
      <p class="hint charte-c">Les messages ne sont pas modifiables. Restez courtois : <a href="/cgu#comptoir">règles du Comptoir</a>.</p>
    </form>
  );
}
