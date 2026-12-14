const endpoint = 'https://geocoding-api.open-meteo.com/v1/search';
const normalize = value => String(value ?? '').normalize('NFKD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const aliases = { bangalore: 'bengaluru', bombay: 'mumbai', madras: 'chennai', calcutta: 'kolkata' };
const cityKey = value => aliases[normalize(value)] || normalize(value);

export async function findPlace(query, signal, countryCode = '') {
  const url = new URL(endpoint);
  url.searchParams.set('name', query);
  url.searchParams.set('count', '10');
  url.searchParams.set('language', 'en');
  if (countryCode) url.searchParams.set('countryCode', countryCode);
  const result = await fetch(url, { signal });
  if (!result.ok) throw new Error('Location lookup is temporarily unavailable.');
  const payload = await result.json();
  const name = normalize(query.split(',')[0]);
  const candidates = (payload.results ?? []).filter(place =>
    Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
  const exact = candidates.filter(place => normalize(place.name) === name);
  const match = exact.find(place => /^PPL/.test(place.feature_code)) ?? exact[0] ?? candidates[0];
  if (!match) return null;
  return {
    name: match.name, region: match.admin1 || '', country: match.country || '', code: match.country_code || '',
    latitude: match.latitude, longitude: match.longitude,
    label: [...new Set([match.name, match.admin1, match.country].filter(Boolean))].join(', ')
  };
}

export function distanceKm(origin, destination) {
  const rad = Math.PI / 180;
  const latitude = (destination.latitude - origin.latitude) * rad;
  const longitude = (destination.longitude - origin.longitude) * rad;
  const a = Math.sin(latitude / 2) ** 2 +
    Math.cos(origin.latitude * rad) * Math.cos(destination.latitude * rad) * Math.sin(longitude / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function locateEvents(origin, radius, signal) {
  const lookups = new Map();
  return async event => {
    if (!event.locality || event.mode === 'Online') return null;
    const city = cityKey(event.locality);
    const region = normalize(event.region);
    const samePlace = city === cityKey(origin.name) &&
      (!region || region.length === 2 || region === normalize(origin.region) || region === normalize(origin.country));
    let location = origin;
    if (!samePlace) {
      const query = [event.locality, event.region || origin.region].filter(Boolean).join(', ');
      if (!lookups.has(query)) {
        if (lookups.size >= 12) return null;
        lookups.set(query, findPlace(query, AbortSignal.any([signal, AbortSignal.timeout(5000)]), origin.code)
          .catch(() => null));
      }
      location = await lookups.get(query);
      if (!location || cityKey(location.name) !== city) return null;
    }
    const distance = distanceKm(origin, location);
    return distance <= radius ? { ...event, distanceKm: Math.round(distance), locality: location.name } : null;
  };
}
