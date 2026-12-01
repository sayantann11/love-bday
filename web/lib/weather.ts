import "server-only";

export type Weather = { temp: number; code: number; is_day: boolean; city: string | null };

let cache: { key: string; at: number; value: Weather | null } | null = null;
const TTL_MS = 20 * 60_000;

/** Current weather from Open-Meteo (free, no key). Cached per server instance; never throws. */
export async function currentWeather(lat: number | null, lon: number | null, city: string | null): Promise<Weather | null> {
  if (lat == null || lon == null) return null;
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (cache && cache.key === key && Date.now() - cache.at < TTL_MS) return cache.value;
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      "&current=temperature_2m,weather_code,is_day&timezone=Asia%2FKolkata";
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number; is_day?: number } };
    const c = j.current;
    const value =
      c && typeof c.temperature_2m === "number"
        ? { temp: Math.round(c.temperature_2m), code: c.weather_code ?? 0, is_day: c.is_day === 1, city }
        : null;
    cache = { key, at: Date.now(), value };
    return value;
  } catch {
    // Keep showing the last reading for a while rather than nothing.
    return cache && cache.key === key ? cache.value : null;
  }
}

/** City name → coordinates via Open-Meteo geocoding. */
export async function geocodeCity(name: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(name)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!res.ok) return null;
  const j = (await res.json()) as { results?: { latitude: number; longitude: number; name: string; admin1?: string }[] };
  const r = j.results?.[0];
  return r ? { lat: r.latitude, lon: r.longitude, label: r.name } : null;
}
