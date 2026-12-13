const tileKey = process.env.EXPO_PUBLIC_VIETMAP_TILE_KEY?.trim();

export const vietmapStyleUrl = tileKey
  ? `https://maps.vietmap.vn/maps/styles/tm/style.json?apikey=${encodeURIComponent(tileKey)}`
  : undefined;
