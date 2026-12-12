"use client";

import {
  divIcon,
  featureGroup,
  map,
  marker,
  tileLayer,
  type Map as LeafletMap,
} from "leaflet";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import {
  STATION_MAP_ATTRIBUTION,
  STATION_MAP_COPY as text,
  STATION_MAP_TILES,
  STATION_MAP_VIEW as view,
} from "@/constants/station-map";
import type { StationMapProps } from "@/types/management-ui";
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
        icon: pin,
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
    for (const [id, point] of byId.current) {
      point.setIcon(id === selectedId ? selectedPin : pin);
    }
    const point = selectedId && byId.current.get(selectedId);
    if (point) instance.current?.panInside(point.getLatLng());
  }, [selectedId, stations]);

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
