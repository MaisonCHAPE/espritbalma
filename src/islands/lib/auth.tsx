import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Session } from '@supabase/supabase-js';
import { sb, supabaseConfigured } from '../../lib/supabase';

export interface Profil {
  id: string;
  email: string;
  prenom: string | null;
  role: 'particulier' | 'commercant' | 'bureau';
  code_membre: string;
}

export interface Moi {
  session: Session | null;
  profil: Profil | null;
  adherent: boolean;
  chargement: boolean;
  recharger: () => Promise<void>;
}

export function useMoi(): Moi {
  const [session, setSession] = useState<Session | null>(null);
  const [profil, setProfil] = useState<Profil | null>(null);
  const [adherent, setAdherent] = useState(false);
  const [chargement, setChargement] = useState(true);

  async function charger(s: Session | null) {
    setSession(s);
    if (!s) { setProfil(null); setAdherent(false); setChargement(false); return; }
    const [{ data: p }, { data: a }] = await Promise.all([
      sb().from('profiles').select('id,email,prenom,role,code_membre').eq('id', s.user.id).maybeSingle(),
      sb().rpc('is_adherent'),
    ]);
    setProfil(p as Profil | null);
    setAdherent(!!a);
    setChargement(false);
  }

  useEffect(() => {
    if (!supabaseConfigured) { setChargement(false); return; }
    sb().auth.getSession().then(({ data }) => charger(data.session));
    const { data: sub } = sb().auth.onAuthStateChange((evt, s) => {
      if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') charger(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, profil, adherent, chargement, recharger: async () => charger((await sb().auth.getSession()).data.session) };
}

/** Connexion par code à 6 chiffres reçu par e-mail : fonctionne aussi dans l'app installée (iPhone). */
export function Connexion({ titre = 'Connexion', intro }: { titre?: string; intro?: ComponentChildren }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [etape, setEtape] = useState<'email' | 'code'>('email');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  async function envoyer(e: Event) {
    e.preventDefault();
    setErreur(''); setOccupe(true);
    const { error } = await sb().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    setOccupe(false);
    if (error) {
      setErreur(/rate|limit|seconds/i.test(error.message)
        ? 'Trop de demandes d’affilée. Patientez une minute avant de redemander un code.'
        : 'Envoi impossible. Vérifiez l’adresse e-mail et réessayez.');
      return;
    }
    setEtape('code');
  }

  async function verifier(e: Event) {
    e.preventDefault();
    setErreur(''); setOccupe(true);
    const { error } = await sb().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setOccupe(false);
    if (error) setErreur('Code incorrect ou expiré. Vérifiez le dernier e-mail reçu, ou redemandez un code.');
  }

  if (!supabaseConfigured) {
    return <div class="alert">L’espace membre ouvre très bientôt.</div>;
  }

  return (
    <div class="card stack connexion">
      <h2 style="font-size:2rem">{titre}</h2>
      {intro}
      {etape === 'email' ? (
        <form class="stack" onSubmit={envoyer}>
          <label class="field">
            <span>Votre adresse e-mail</span>
            <input type="email" required autoComplete="email" inputMode="email" value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)} placeholder="prenom@exemple.fr" />
          </label>
          <button class="btn btn-vert" disabled={occupe}>{occupe ? 'Envoi…' : 'Recevoir mon code'}</button>
          <p class="hint">Pas de mot de passe : on vous envoie un code à usage unique. Si vous n’avez pas encore de compte, il est créé automatiquement.</p>
        </form>
      ) : (
        <form class="stack" onSubmit={verifier}>
          <p>Code envoyé à <strong>{email}</strong>. Regardez aussi dans les indésirables.</p>
          <label class="field">
            <span>Code reçu par e-mail</span>
            <input class="code-input" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}"
              maxLength={10} value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value.replace(/\D/g, ''))} />
          </label>
          <button class="btn btn-vert" disabled={occupe || code.length < 6}>{occupe ? 'Vérification…' : 'Me connecter'}</button>
          <div class="row">
            <button type="button" class="lien" onClick={() => { setEtape('email'); setCode(''); }}>Changer d’adresse</button>
            <button type="button" class="lien" onClick={envoyer as any}>Renvoyer un code</button>
          </div>
        </form>
      )}
      {erreur && <p class="alert alert-ko" role="alert">{erreur}</p>}
    </div>
  );
}

export function Chargement() {
  return <div class="spinner" role="status" aria-label="Chargement" />;
}

export async function deconnexion() {
  await sb().auth.signOut();
  location.href = '/';
}

export function messageErreur(e: any): string {
  const m = e?.message || String(e || '');
  if (/row-level security|permission denied/i.test(m)) return 'Action non autorisée pour votre compte.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Connexion internet instable. Réessayez.';
  return m;
}
