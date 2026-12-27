import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Marker } from 'maplibre-gl';
import { kindOf } from '../lib/reports.js';
import './reports.css';

// Um ponto do caminho no mapa da rota
function Pin({ map, report }) {
  const { id, kind, lng, lat } = report;
  const [el] = useState(() => { const d = document.createElement('div'); d.className = 'map-pin'; return d; });
  useEffect(() => { const marker = new Marker({ element: el }).setLngLat([lng, lat]).addTo(map); return () => { marker.remove(); }; }, [map, el, lng, lat]);
  const { icon: Icon, color, name } = kindOf(kind);
  return createPortal(<span className="report-pin" style={{ background: color }} title={name}><Icon aria-hidden size={20} /></span>, el, id);
}

// map: o mapa aberto (createMap), ou nada enquanto ele não existe. reports: o que veio de reportsOn
export default function ReportMarkers({ map, reports }) {
  if (!map) return null;
  return [...new Map(reports.map((r) => [r.id, r])).values()].map((r) => <Pin key={r.id} map={map} report={r} />);
}
