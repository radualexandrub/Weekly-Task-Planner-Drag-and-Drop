import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, input, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCircleInfo, faCloud, faCloudRain, faSnowflake, faSun } from '@fortawesome/free-solid-svg-icons';
import { DayWeather, WeatherCondition } from './models';

@Component({
  selector: 'app-tooltip',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, FontAwesomeModule],
  templateUrl: './tooltip.html',
  styleUrl: './tooltip.css',
})
export class Tooltip {
  readonly weather = input<DayWeather>();
  readonly id = input.required<string>();
  readonly content = input<string>();
  readonly isOpen = signal(false);
  readonly icons = {
    sunny: faSun,
    cloudy: faCloud,
    rainy: faCloudRain,
    snowy: faSnowflake,
    heat: faSun,
  };
  readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];

  private lastPointerType: string | null = null;

  protected icon(condition: WeatherCondition) {
    return this.icons[condition];
  }

  protected triggerIcon() {
    const weather = this.weather();
    return weather ? this.icon(weather.condition) : faCircleInfo;
  }

  protected roundedTemperature(weather: DayWeather): number {
    return Math.round(weather.temperatureC);
  }

  protected conditionLabel(weather: DayWeather): string {
    const condition = weather.condition;
    return condition[0].toUpperCase() + condition.slice(1);
  }

  protected description(): string {
    const weather = this.weather();
    return weather
      ? `${weather.condition}, ${this.roundedTemperature(weather)} degrees Celsius`
      : this.content() ?? 'No details available';
  }

  onPointerDown(event: PointerEvent): void {
    this.lastPointerType = event.pointerType;
  }

  onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.isOpen.set(true);
  }

  onPointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.isOpen.set(false);
  }

  onClick(event: MouseEvent): void {
    if (event.detail === 0 || this.lastPointerType === 'touch' || this.lastPointerType === 'pen') {
      this.isOpen.update((open) => !open);
    }
    this.lastPointerType = null;
  }

  closeOnOutsideClick(): void {
    this.isOpen.set(false);
  }

  onOverlayKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.isOpen.set(false);
  }
}
