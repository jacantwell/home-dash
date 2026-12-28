"use client";

import "leaflet/dist/leaflet.css";

import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";

import type { Pub } from "@/lib/api";
import { pubSprite, spriteSvg } from "@/lib/pub-sprites";
import { LONDON, pubScore, scoreTier } from "@/lib/pubs";

type L = typeof Leaflet;

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const PIN = 48;

interface PubMapProps {
  pubs: Pub[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function PubMap({ pubs, selectedId, onSelect }: PubMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const fitted = useRef(false);
  const latest = useRef({ pubs, onSelect });
  const [leaflet, setLeaflet] = useState<L | null>(null);

  useEffect(() => {
    latest.current = { pubs, onSelect };
  });

  // Leaflet touches `window` on import, so it only loads in the browser.
  useEffect(() => {
    let live = true;
    let created: Leaflet.Map | null = null;
    import("leaflet").then((mod) => {
      const lib = ((mod as { default?: L }).default ?? mod) as L;
      if (!live || !el.current) return;
      created = lib.map(el.current, { zoomControl: true }).setView(LONDON, 12);
      lib.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(created);
      layer.current = lib.layerGroup().addTo(created);
      map.current = created;
      setLeaflet(lib);
    });
    return () => {
      live = false;
      created?.remove();
      map.current = null;
      layer.current = null;
      fitted.current = false;
    };
  }, []);

  useEffect(() => {
    const group = layer.current;
    if (!leaflet || !map.current || !group) return;
    group.clearLayers();
    for (const pub of pubs) {
      const selected = pub.id === selectedId;
      const icon = leaflet.divIcon({
        className: "pub-pin-wrap",
        html: `<span class="pub-pin" data-tier="${scoreTier(pubScore(pub))}"${selected ? " data-selected" : ""}>${spriteSvg(pubSprite(pub))}</span>`,
        iconSize: [PIN, PIN],
        iconAnchor: [PIN / 2, PIN],
      });
      leaflet
        .marker([pub.lat, pub.lng], {
          icon,
          title: pub.name,
          alt: pub.name,
          zIndexOffset: selected ? 1000 : 0,
        })
        .on("click", () => latest.current.onSelect(pub.id))
        .addTo(group);
    }
    if (!fitted.current && pubs.length > 0) {
      fitted.current = true;
      const bounds = leaflet.latLngBounds(pubs.map((p) => [p.lat, p.lng]));
      map.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  }, [leaflet, pubs, selectedId]);

  // Park the picked pub in the top half, clear of the sheet that slides up over the map.
  useEffect(() => {
    const m = map.current;
    const pub = latest.current.pubs.find((p) => p.id === selectedId);
    if (!leaflet || !m || !pub) return;
    const zoom = Math.max(m.getZoom(), 15);
    const point = m.project([pub.lat, pub.lng], zoom).add([0, m.getSize().y * 0.25]);
    m.setView(m.unproject(point, zoom), zoom);
  }, [leaflet, selectedId]);

  return <div ref={el} className="pubs-map" role="region" aria-label="Map of pubs" />;
}
