import { useEffect, useRef } from 'preact/hooks';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Point { slug: string; nom: string; metier: string; adresse: string; lat: number; lng: number }

// Centre-ville de Balma (avenue des Mimosas)
const CENTRE: [number, number] = [43.6093, 1.4956];

const pin = L.divIcon({
  className: 'eb-pin',
  html: '<svg viewBox="0 0 40 52" width="34" height="44" aria-hidden="true"><path d="M20 51s17-17.6 17-30A17 17 0 0 0 3 21c0 12.4 17 30 17 30z" fill="#1F4D33" stroke="#F6F1E6" stroke-width="2.5"/><path d="M10 18h20l-2.5-6h-15z" fill="#F6F1E6"/><path d="M13 18v8h14v-8" fill="none" stroke="#F6F1E6" stroke-width="2.5"/></svg>',
  iconSize: [34, 44],
  iconAnchor: [17, 43],
  popupAnchor: [0, -38],
});

const esc = (s: string) => s.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]!));

export default function Carte({ points }: { points: Point[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { scrollWheelZoom: false, tap: true } as any).setView(CENTRE, 16);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const markers = points.map((p) =>
      L.marker([p.lat, p.lng], { icon: pin, title: p.nom, alt: p.nom })
        .addTo(map)
        .bindPopup(`<strong>${esc(p.nom)}</strong><br>${esc(p.metier)}<br><a href="/commerces/${encodeURIComponent(p.slug)}">Voir la fiche →</a>`),
    );
    if (markers.length > 1) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.25), { maxZoom: 17 });
    else if (markers.length === 1) map.setView([points[0].lat, points[0].lng], 17);
    // Liste → carte
    const onFocus = (e: Event) => {
      const slug = (e as CustomEvent).detail;
      const i = points.findIndex((p) => p.slug === slug);
      if (i >= 0) { map.setView([points[i].lat, points[i].lng], 18); markers[i].openPopup(); el.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    };
    window.addEventListener('eb:focus', onFocus);
    return () => { window.removeEventListener('eb:focus', onFocus); map.remove(); };
  }, []);
  return <div ref={el} class="eb-map" role="region" aria-label="Plan des commerces du centre-ville" />;
}
