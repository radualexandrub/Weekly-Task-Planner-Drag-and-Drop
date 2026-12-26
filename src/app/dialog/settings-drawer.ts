import { DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { toKey } from '../date-utils';
import { PlannerStore } from '../planner-store';
import { Place, placeLabel, WeatherService } from '../weather';

@Component({
  selector: 'app-settings-drawer',
  templateUrl: './settings-drawer.html',
  styleUrl: './settings-drawer.css',
})
export class SettingsDrawer {
  private readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly weather = inject(WeatherService);
  protected readonly store = inject(PlannerStore);
  protected readonly results = signal<Place[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchMessage = signal('');
  protected readonly currentMonth = toKey(new Date()).slice(0, 7);
  protected readonly month = signal(this.currentMonth);
  protected readonly missing = computed(() => this.weather.missingDays(this.month()).length);
  protected readonly busy = signal(false);
  protected readonly result = signal<{ added: number; failed: boolean } | null>(null);
  protected searchText = '';
  protected readonly placeLabel = placeLabel;

  protected setEnabled(event: Event): void {
    this.weather.setEnabled((event.target as HTMLInputElement).checked);
  }

  protected async search(): Promise<void> {
    const query = this.searchText.trim();
    this.results.set([]);
    this.searchMessage.set('');
    if (!query) return;

    this.searching.set(true);
    this.searchMessage.set('Searching…');
    try {
      const places = await this.weather.searchPlaces(query);
      this.results.set(places);
      this.searchMessage.set(places.length ? '' : 'No matches');
    } catch {
      this.searchMessage.set('Search failed. Please try again.');
    } finally {
      this.searching.set(false);
    }
  }

  protected updateSearchText(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) this.searchText = target.value;
  }

  protected selectLocation(place: Place): void {
    this.weather.setLocation(place);
    this.results.set([]);
    this.searchMessage.set('');
  }

  protected placeDetails(place: Place): string {
    return [place.admin1, place.country].filter(Boolean).join(', ');
  }

  protected updateMonth(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    this.month.set(target.value);
    this.result.set(null);
  }

  protected async retrievePastWeather(): Promise<void> {
    if (this.busy() || !this.weather.settings().enabled || this.missing() === 0
      || this.month() < '2022-01') return;
    this.busy.set(true);
    this.result.set(null);
    try {
      this.result.set(await this.weather.backfill(this.month()));
    } catch (error) {
      console.error('Unable to retrieve past weather.', error);
      this.result.set({ added: 0, failed: true });
    } finally {
      this.busy.set(false);
    }
  }

  protected undoPastWeather(): void {
    if (!this.store.canUndo()) return;
    this.store.undo();
    this.result.set(null);
  }

  protected close(): void {
    this.ref.close();
  }
}
