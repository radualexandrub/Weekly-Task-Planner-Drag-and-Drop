import { Injectable, signal } from '@angular/core';
import { toKey } from './date-utils';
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

function firstNumber(daily: Record<string, unknown>, key: string): number {
  const values = daily[key];
  const value = Array.isArray(values) ? values[0] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Classifies a daily forecast, prioritizing extreme heat, snow, then rain. */
function toCondition(daily: Record<string, unknown>, temperatureC: number): WeatherCondition {
  if (temperatureC > 36) return 'heat';
  if (firstNumber(daily, 'snowfall_sum') >= 0.5) return 'snowy';
  if (firstNumber(daily, 'precipitation_sum') >= 1) return 'rainy';
  const daylight = firstNumber(daily, 'daylight_duration');
  const sunshine = firstNumber(daily, 'sunshine_duration');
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

  /** Fetches and saves today's forecast unless the existing entry is current. */
  async refreshToday(force = false): Promise<void> {
    const { enabled, location } = this.settings();
    if (!enabled) return;

    const key = toKey(new Date());
    const label = placeLabel(location);
    if (!force && this.store.weather(key)?.location === label) return;

    const params = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      temperature_unit: 'celsius',
      daily: 'temperature_2m_mean,precipitation_sum,snowfall_sum,sunshine_duration,daylight_duration',
      timezone: 'auto',
      start_date: key,
      end_date: key,
    });
    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
        signal: AbortSignal.timeout(8000),
        credentials: 'omit',
      });
      if (!response.ok) return;
      const payload: unknown = await response.json();
      const dailyValue = isRecord(payload) ? payload['daily'] : undefined;
      if (!isRecord(dailyValue)) return;
      const temperature = Array.isArray(dailyValue['temperature_2m_mean'])
        ? dailyValue['temperature_2m_mean'][0]
        : undefined;
      if (typeof temperature !== 'number' || !Number.isFinite(temperature)) return;
      if (!this.settings().enabled || this.settings().location !== location) return;

      const weather: DayWeather = {
        condition: toCondition(dailyValue, temperature),
        temperatureC: Math.round(temperature * 10) / 10,
        location: label,
      };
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
