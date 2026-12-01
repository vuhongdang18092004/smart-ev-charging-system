import { WEB_ROLE } from "@/constants/web-auth";
import type { Station } from "@/types/management";
import type { WebUser } from "@/types/web-auth";

export function canManageStation(user: WebUser, station: Station) {
  return (
    user.role === WEB_ROLE.admin ||
    (user.role === WEB_ROLE.operator && station.operator_id === user.id)
  );
}

export function hasStationCoordinates(station: Station) {
  return (
    Number.isFinite(station.lat) &&
    Math.abs(station.lat) <= 90 &&
    Number.isFinite(station.lng) &&
    Math.abs(station.lng) <= 180
  );
}
