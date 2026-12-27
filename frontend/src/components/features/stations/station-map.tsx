"use client";

import {
  divIcon,
  featureGroup,
  map,
  marker,
  tileLayer,
  type Map as LeafletMap,
} from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import {
  STATION_MAP_ATTRIBUTION,
  STATION_MAP_COPY as text,
  STATION_MAP_TILES,
  STATION_MAP_VIEW as view,
} from "@/constants/station-map";
import type { StationMapProps } from "@/types/management-ui";
import { safeMediaUrl } from "@/utils/station-media";
import { hasStationCoordinates } from "@/utils/station-management";

const pin = divIcon({
  className:
    "grid size-[30px] place-items-center rounded-full border-2 border-surface bg-brand text-sm font-bold text-on-brand shadow-md",
  html: "⚡",
  iconSize: [view.iconSize, view.iconSize],
});
const selectedPin = divIcon({
  ...pin.options,
  className:
    "grid size-[30px] place-items-center rounded-full border-2 border-white bg-ink text-sm font-bold text-white shadow-md ring-2 ring-brand",
});

function stationIcon(logo?: string | null, selected = false) {
  const url = logo && safeMediaUrl(logo);
  if (!url) return selected ? selectedPin : pin;
  const container = document.createElement("div");
  container.className = "relative grid size-[34px] place-items-center rounded-full border-2 border-brand bg-white shadow-md" + (selected ? " ring-2 ring-brand" : "");
  const fallback = document.createElement("span");
  fallback.textContent = "⚡";
  fallback.hidden = true;
  const image = document.createElement("img");
  image.alt = "";
  image.className = "size-6 rounded-full object-contain";
  image.onload = () => { fallback.hidden = true; };
  image.onerror = () => {
    container.replaceChildren(document.createTextNode("⚡"));
    container.className = selected ? selectedPin.options.className! : pin.options.className!;
  };
  image.src = url;
  const bolt = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  bolt.setAttribute("viewBox", "0 0 24 24");
  bolt.setAttribute("class", "absolute -right-1 -top-1 size-3 rounded-full bg-white");
  bolt.setAttribute("aria-hidden", "true");
  const stroke = document.createElementNS("http://www.w3.org/2000/svg", "path");
  stroke.setAttribute("d", "M13 2 3 14h8l-1 8 11-13h-9z");
  stroke.setAttribute("fill", "#dc2626");
  bolt.append(stroke);
  container.append(image, fallback, bolt);
  return divIcon({ html: container, className: "", iconSize: [34, 34], iconAnchor: [17, 17] });
}

export function StationMap({
  stations,
  selectedId,
  onSelect,
}: StationMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LeafletMap | null>(null);
  const markers = useRef<ReturnType<typeof featureGroup> | null>(null);
  const byId = useRef(new Map<string, ReturnType<typeof marker>>());
  const [tileError, setTileError] = useState(false);
  const previousSelection = useRef<string | undefined>(undefined);
  const stationById = useMemo(() => new Map(stations.map(station => [station.id, station])), [stations]);

  useEffect(() => {
    if (!container.current) return;
    const current = map(container.current).setView(
      [view.latitude, view.longitude],
      view.zoom,
    );
    instance.current = current;
    markers.current = featureGroup().addTo(current);
    const tiles = tileLayer(STATION_MAP_TILES, {
      attribution: STATION_MAP_ATTRIBUTION,
    });
    tiles.on("tileerror", () => setTileError(true));
    tiles.on("loading", () => setTileError(false));
    tiles.addTo(current);
    const resize = new ResizeObserver(() => current.invalidateSize());
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      tiles.off();
      current.remove();
    };
  }, []);

  useEffect(() => {
    const current = instance.current;
    const layer = markers.current;
    if (!current || !layer) return;
    layer.clearLayers();
    byId.current.clear();
    for (const station of stations.filter(hasStationCoordinates)) {
      const point = marker([station.lat, station.lng], {
        icon: stationIcon(station.operator_logo_url),
        title: station.name,
        alt: station.name,
      });
      const label = document.createElement("span");
      label.textContent = station.name;
      point
        .bindTooltip(label)
        .on("click", () => onSelect(station.id))
        .addTo(layer);
      byId.current.set(station.id, point);
    }
    const bounds = layer.getBounds();
    if (!bounds.isValid())
      current.setView([view.latitude, view.longitude], view.zoom);
    else if (bounds.getNorthEast().equals(bounds.getSouthWest()))
      current.setView(bounds.getCenter(), view.stationZoom);
    else
      current.fitBounds(bounds, {
        padding: [view.padding, view.padding],
        maxZoom: view.maxFitZoom,
      });
  }, [onSelect, stations]);

  useEffect(() => {
    const previous = previousSelection.current;
    if (previous) byId.current.get(previous)?.setIcon(stationIcon(stationById.get(previous)?.operator_logo_url));
    if (selectedId) {
      const point = byId.current.get(selectedId);
      if (point) {
        point.setIcon(stationIcon(stationById.get(selectedId)?.operator_logo_url, true));
        instance.current?.panInside(point.getLatLng());
      }
    }
    previousSelection.current = selectedId;
  }, [selectedId, stationById]);

  return (
    <div className="relative isolate min-w-0 overflow-hidden rounded-xl border border-line bg-surface-muted">
      <div
        ref={container}
        aria-label={text.map}
        className="h-104 w-full lg:h-132"
      />
      {tileError && (
        <p
          role="status"
          className="absolute inset-x-12 top-2 z-1000 rounded-lg border border-line bg-surface p-2 text-sm text-ink shadow-sm"
        >
          {text.tilesUnavailable}
        </p>
      )}
    </div>
  );
}
