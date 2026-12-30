import { Injectable, signal } from '@angular/core';
import { addDays, parseKey, toKey } from './date-utils';
import { DayWeather, WeatherCondition } from './models';
import { PlannerStore } from './planner-store';

/** A location returned by Open-Meteo's geocoding API. */
export interface Place {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

/** Persisted weather preferences for the planner. */
export interface WeatherSettings {
  enabled: boolean;
  location: Place;
}

const SETTINGS_KEY = 'weekly-planner-weather';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const HISTORY_URL = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
const DAILY_FIELDS = 'temperature_2m_mean,precipitation_sum,snowfall_sum,sunshine_duration,daylight_duration';
const DEFAULT_SETTINGS: WeatherSettings = {
  enabled: true,
  location: { name: 'Bucharest', country: 'Romania', latitude: 44.43, longitude: 26.10 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isPlace(value: unknown): value is Place {
  if (!isRecord(value)) return false;
  return typeof value['name'] === 'string'
    && (value['country'] === undefined || typeof value['country'] === 'string')
    && (value['admin1'] === undefined || typeof value['admin1'] === 'string')
    && typeof value['latitude'] === 'number' && Number.isFinite(value['latitude'])
    && typeof value['longitude'] === 'number' && Number.isFinite(value['longitude']);
}

function loadSettings(): WeatherSettings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (isRecord(saved) && typeof saved['enabled'] === 'boolean' && isPlace(saved['location'])) {
      return { enabled: saved['enabled'], location: saved['location'] };
    }
  } catch {
    // Invalid or unavailable storage falls back to the built-in defaults.
  }
  return structuredClone(DEFAULT_SETTINGS);
}

/** Formats a place name and country for display and saved forecasts. */
export function placeLabel(place: Place): string {
  return [place.name, place.country].filter(Boolean).join(', ');
}

function dailyNumber(daily: Record<string, unknown>, key: string, index: number): number {
  const values = daily[key];
  const value = Array.isArray(values) ? values[index] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Classifies a daily forecast, prioritizing extreme heat, snow, then rain. */
function toCondition(daily: Record<string, unknown>, index: number, temperatureC: number): WeatherCondition {
  if (temperatureC >= 28) return 'heat'; // average daily temperature of 28°C considered as heat wave
  if (dailyNumber(daily, 'snowfall_sum', index) >= 0.5) return 'snowy';
  if (dailyNumber(daily, 'precipitation_sum', index) >= 1) return 'rainy';
  const daylight = dailyNumber(daily, 'daylight_duration', index);
  const sunshine = dailyNumber(daily, 'sunshine_duration', index);
  return daylight > 0 && sunshine / daylight >= 0.5 ? 'sunny' : 'cloudy';
}

/** Loads today's forecast and persists weather preferences for the planner. */
@Injectable({ providedIn: 'root' })
export class WeatherService {
  /** Current preferences, initialized from local storage or defaults. */
  readonly settings = signal<WeatherSettings>(loadSettings());

  constructor(private readonly store: PlannerStore) {}

  /** Saves the enabled state and refreshes today's forecast when enabled. */
  setEnabled(enabled: boolean): void {
    this.saveSettings({ ...this.settings(), enabled });
    void this.refreshToday();
  }

  /** Saves a place and requests today's forecast for its coordinates. */
  setLocation(location: Place): void {
    this.saveSettings({ ...this.settings(), location });
    void this.refreshToday(true);
  }

  /** Lists past dates in a month that do not yet have a saved forecast. */
  missingDays(month: string): string[] {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
    const [year, monthNumber] = month.split('-').map(Number);
    const today = toKey(new Date());
    const keys: string[] = [];
    for (
      let date = new Date(year, monthNumber - 1, 1);
      date.getMonth() === monthNumber - 1;
      date = addDays(date, 1)
    ) {
      const key = toKey(date);
      if (key < today && !this.store.weather(key)) keys.push(key);
    }
    return keys;
  }

  /** Retrieves missing dates in a past month, preserving existing weather and partial results. */
  async backfill(month: string): Promise<{ added: number; failed: boolean }> {
    const { enabled, location } = this.settings();
    if (!enabled || month < '2022-01' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return { added: 0, failed: false };
    }

    const ranges: [string, string][] = [];
    for (const key of this.missingDays(month)) {
      const last = ranges.at(-1);
      if (last && toKey(addDays(parseKey(last[1]), 1)) === key) last[1] = key;
      else ranges.push([key, key]);
    }

    const found: [string, DayWeather][] = [];
    let failed = false;
    for (const [from, to] of ranges) {
      try {
        found.push(...await this.fetchDays(HISTORY_URL, location, from, to));
        if (!this.settings().enabled || this.settings().location !== location) {
          return { added: 0, failed: false };
        }
      } catch {
        failed = true;
        break;
      }
    }
    if (!this.settings().enabled || this.settings().location !== location) {
      return { added: 0, failed: false };
    }
    return { added: this.store.addWeather(found), failed };
  }

  /** Fetches and saves today's forecast unless the existing entry is current. */
  async refreshToday(force = false): Promise<void> {
    const { enabled, location } = this.settings();
    if (!enabled) return;

    const key = toKey(new Date());
    const label = placeLabel(location);
    if (!force && this.store.weather(key)?.location === label) return;

    try {
      const forecasts = await this.fetchDays(FORECAST_URL, location, key, key);
      const weather = forecasts[0]?.[1];
      if (!weather) return;
      if (!this.settings().enabled || this.settings().location !== location) return;
      this.store.setWeather(key, weather);
    } catch {
      // Offline and timeout errors are retried the next time the app is opened.
    }
  }

  /** Searches Open-Meteo for up to five matching locations. */
  async searchPlaces(name: string): Promise<Place[]> {
    const params = new URLSearchParams({ name, count: '5', language: 'en', format: 'json' });
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
      signal: AbortSignal.timeout(8000),
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Location search failed (${response.status}).`);
    const payload: unknown = await response.json();
    const results = isRecord(payload) && Array.isArray(payload['results']) ? payload['results'] : [];
    return results.filter(isPlace).map(({ name: placeName, country, admin1, latitude, longitude }) => ({
      name: placeName,
      ...(country ? { country } : {}),
      ...(admin1 ? { admin1 } : {}),
      latitude,
      longitude,
    }));
  }

  private async fetchDays(
    url: string,
    place: Place,
    from: string,
    to: string,
  ): Promise<[string, DayWeather][]> {
    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      temperature_unit: 'celsius',
      daily: DAILY_FIELDS,
      timezone: 'auto',
      start_date: from,
      end_date: to,
    });
    const response = await fetch(`${url}?${params}`, {
      signal: AbortSignal.timeout(8000),
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Weather request failed (${response.status}).`);
    const payload: unknown = await response.json();
    const daily = isRecord(payload) ? payload['daily'] : undefined;
    if (!isRecord(daily) || !Array.isArray(daily['time'])) {
      throw new Error('Weather response did not contain daily data.');
    }
    const times = daily['time'];
    const temperatures = daily['temperature_2m_mean'];
    if (!Array.isArray(temperatures)) return [];

    const label = placeLabel(place);
    const forecasts: [string, DayWeather][] = [];
    for (let index = 0; index < times.length; index++) {
      const day = times[index];
      const temperature = temperatures[index];
      if (typeof day !== 'string' || typeof temperature !== 'number' || !Number.isFinite(temperature)) continue;
      forecasts.push([day, {
        condition: toCondition(daily, index, temperature),
        temperatureC: Math.round(temperature * 10) / 10,
        location: label,
      }]);
    }
    return forecasts;
  }

  /** Updates in-memory preferences and persists them separately from planner data. */
  private saveSettings(settings: WeatherSettings): void {
    this.settings.set(settings);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Unable to save weather settings.', error);
    }
  }
}
