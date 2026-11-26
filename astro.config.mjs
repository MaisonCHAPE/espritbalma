import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import preact from '@astrojs/preact';
import vercel from '@astrojs/vercel';

// Clés Supabase : on accepte les noms posés par l'intégration Vercel ↔ Supabase
// (NEXT_PUBLIC_…, SUPABASE_…) comme ceux d'un .env local (PUBLIC_…).
// Seules l'URL et la clé publique (anon / publishable) sont utilisées : jamais la clé service_role.
const pick = (...names) => names.map((n) => process.env[n]).find(Boolean) || '';
const SUPABASE_URL = pick('PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL');
const SUPABASE_KEY = pick(
  'PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY',
  'PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEY',
);

const PRIVE = ['/compte', '/espace', '/comptoir', '/bureau'];

export default defineConfig({
  site: 'https://espritbalma.fr',
  trailingSlash: 'ignore',
  // Pages statiques par défaut ; annuaire, fiches, agenda et plan sont rendus à la demande
  // puis mis en cache 5 minutes (ISR) : une fiche validée par le bureau apparaît sans redéployer.
  adapter: vercel({
    isr: { expiration: 300 },
    webAnalytics: { enabled: true },
  }),
  integrations: [
    preact(),
    sitemap({ filter: (page) => !PRIVE.some((p) => new URL(page).pathname.startsWith(p)) }),
  ],
  vite: {
    define: {
      __SUPABASE_URL__: JSON.stringify(SUPABASE_URL),
      __SUPABASE_KEY__: JSON.stringify(SUPABASE_KEY),
    },
  },
});
