// آب‌حساب — نقشه تعاملی ایران (Leaflet واقعی + تصاویر ماهواره‌ای)
"use client";
import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";

export type FieldLite = { id: string; name: string; cropType: string; areaHa: number; polygon: [number, number][]; centroidLat: number; centroidLon: number; farmName?: string };

type Props = {
  fields?: FieldLite[];
  drawMode: boolean;
  onPolygon: (ring: [number, number][]) => void;
  selectedFieldId?: string | null;
  onSelectField?: (id: string) => void;
  overlay?: { url: string; bounds: { w: number; s: number; e: number; n: number } } | null;
  center?: [number, number];
};

export function IranMap({ fields = [], drawMode, onPolygon, selectedFieldId, onSelectField, overlay, center = [32.4, 53.7] }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{ base: Record<string, L.TileLayer>; fields: Record<string, L.Polygon>; draw: L.LayerGroup | null; overlay: L.ImageOverlay | null }>({ base: {}, fields: {}, draw: null, overlay: null });
  const [base, setBase] = useState<"sat" | "osm">("sat");
  const drawPtsRef = useRef<[number, number][]>([]);
  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const onPolygonRef = useRef(onPolygon);
  onPolygonRef.current = onPolygon;
  const onSelectFieldRef = useRef(onSelectField);
  onSelectFieldRef.current = onSelectField;
  const initialCenterRef = useRef(center);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { center: initialCenterRef.current, zoom: 5 });
    mapRef.current = map;
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 17, attribution: "Esri World Imagery" }).addTo(map);
    const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" });
    layersRef.current.base = { sat, osm };
    layersRef.current.draw = L.layerGroup().addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      if (!drawModeRef.current) return;
      drawPtsRef.current.push([e.latlng.lng, e.latlng.lat]);
      renderDraw();
    });
    map.on("dblclick", () => {
      if (drawModeRef.current && drawPtsRef.current.length >= 3) {
        onPolygonRef.current(drawPtsRef.current);
        drawPtsRef.current = [];
        renderDraw();
      }
    });
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // switch basemap
  useEffect(() => {
    const ls = layersRef.current.base;
    if (!ls.sat || !mapRef.current) return;
    const map = mapRef.current;
    if (base === "sat") { map.removeLayer(ls.osm); ls.sat.addTo(map); }
    else { map.removeLayer(ls.sat); ls.osm.addTo(map); }
  }, [base]);

  // render fields
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const lg = layersRef.current;
    for (const k of Object.keys(lg.fields)) { map.removeLayer(lg.fields[k]); delete lg.fields[k]; }
    for (const f of fields) {
      const poly = L.polygon(f.polygon.map(([lon, lat]) => [lat, lon] as [number, number]), {
        color: selectedFieldId === f.id ? "#0e7c5a" : "#0b3d5c",
        weight: selectedFieldId === f.id ? 3 : 2,
        fillOpacity: selectedFieldId === f.id ? 0.28 : 0.12,
      }).addTo(map)
        .bindTooltip(`${f.name} · ${f.cropType} · ${f.areaHa} هکتار`, { direction: "top" });
      poly.on("click", () => onSelectFieldRef.current?.(f.id));
      lg.fields[f.id] = poly;
    }
  }, [fields, selectedFieldId]);

  // render NDVI overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const lg = layersRef.current;
    if (lg.overlay) { map.removeLayer(lg.overlay); lg.overlay = null; }
    if (overlay?.url) {
      lg.overlay = L.imageOverlay(overlay.url, [[overlay.bounds.s, overlay.bounds.w], [overlay.bounds.n, overlay.bounds.e]], { opacity: 0.82 }).addTo(map);
    }
  }, [overlay]);

  function renderDraw() {
    const g = layersRef.current.draw;
    if (!g) return;
    g.clearLayers();
    const pts = drawPtsRef.current;
    if (pts.length === 1) {
      L.circleMarker([pts[0][1], pts[0][0]], { radius: 5, color: "#0e7c5a" }).addTo(g);
    }
    if (pts.length >= 2) {
      L.polyline(pts.map(([lon, lat]) => [lat, lon]), { color: "#0e7c5a", weight: 2, dashArray: "5 6" }).addTo(g);
    }
    if (pts.length >= 3) {
      L.polygon(pts.map(([lon, lat]) => [lat, lon]), { color: "#2fe6a0", weight: 2, fillOpacity: 0.15, dashArray: "4 6" }).addTo(g);
    }
  }

  function undo() { drawPtsRef.current.pop(); renderDraw(); }
  function clear() { drawPtsRef.current = []; renderDraw(); }

  return (
    <div className="relative">
      <div ref={ref} className="h-[68vh] w-full rounded-2xl overflow-hidden border border-[color:var(--card-border)] z-0" />
      <div className="absolute top-3 left-3 z-[500] flex flex-col gap-2">
        <div className="glass px-2 py-1.5 flex gap-1">
          <button onClick={() => setBase("sat")} className={`text-[11px] px-2.5 py-1 rounded-lg ${base === "sat" ? "bg-[color:var(--accent)] text-white" : "text-[color:var(--accent2)]"}`}>ماهواره‌ای</button>
          <button onClick={() => setBase("osm")} className={`text-[11px] px-2.5 py-1 rounded-lg ${base === "osm" ? "bg-[color:var(--accent)] text-white" : "text-[color:var(--accent2)]"}`}>نقشه</button>
        </div>
        {drawMode && (
          <div className="glass px-2.5 py-2 text-[11px] space-y-2 max-w-[180px]">
            <div className="font-bold text-[color:var(--accent2)]">ترسیم محدوده</div>
            <div className="text-[color:var(--text-dim)] leading-relaxed">کلیک: رأس جدید · دابل‌کلیک: پایان</div>
            <div className="flex gap-1">
              <button onClick={undo} className="px-2 py-1 rounded-lg border border-[color:var(--card-border)]">حذف آخرین</button>
              <button onClick={clear} className="px-2 py-1 rounded-lg border border-[color:var(--card-border)]">پاک‌سازی</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
