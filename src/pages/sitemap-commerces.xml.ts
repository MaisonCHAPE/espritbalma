// Plan du site des fiches commerces (rendues à la demande, donc absentes du sitemap statique).
import type { APIRoute } from 'astro';
import { getCommerces } from '../lib/data';
import site from '../data/site.json';

export const prerender = false;

export const GET: APIRoute = async () => {
  const commerces = (await getCommerces()).filter((c) => !c.exemple);
  const urls = ['/commerces', '/agenda', '/plan', ...commerces.map((c) => `/commerces/${c.slug}`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${new URL(u, site.url).href}</loc></url>`).join('\n')}
</urlset>`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};
