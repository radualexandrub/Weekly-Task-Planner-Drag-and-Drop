import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { Place, placeLabel, WeatherService } from '../weather';

@Component({
  selector: 'app-settings-drawer',
  templateUrl: './settings-drawer.html',
  styleUrl: './settings-drawer.css',
})
export class SettingsDrawer {
  private readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly weather = inject(WeatherService);
  protected readonly results = signal<Place[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchMessage = signal('');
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

  protected close(): void {
    this.ref.close();
  }
}
