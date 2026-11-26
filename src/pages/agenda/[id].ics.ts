// Fichier .ics d'un événement : « Ajouter à mon agenda » (iPhone, Android, Outlook).
import type { APIRoute } from 'astro';
import { getEvenement } from '../../lib/data';
import site from '../../data/site.json';

export const prerender = false;

const esc = (s: string) => (s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Lignes de 75 octets max (RFC 5545)
const fold = (line: string) => line.match(/.{1,70}/gu)?.join('\r\n ') ?? line;

export const GET: APIRoute = async ({ params }) => {
  const id = params.id || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Introuvable', { status: 404 });
  const e = await getEvenement(id);
  if (!e || !e.debut) return new Response('Introuvable', { status: 404 });

  const debut = new Date(e.debut);
  const fin = e.fin ? new Date(e.fin) : new Date(debut.getTime() + 2 * 3600 * 1000);
  const url = new URL('/agenda', site.url).href;
  const lieu = [e.lieu, e.commerce_nom].filter(Boolean).join(' · ') + (e.lieu?.includes('Balma') ? '' : ', Balma');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Esprit Balma//Agenda//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@espritbalma.fr`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(debut)}`,
    `DTEND:${stamp(fin)}`,
    `SUMMARY:${esc(e.titre)}`,
    `LOCATION:${esc(lieu)}`,
    `DESCRIPTION:${esc(`${e.description}\n\n${url}`)}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(fold).join('\r\n');

  return new Response(ics + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="esprit-balma-${e.id.slice(0, 8)}.ics"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
};
