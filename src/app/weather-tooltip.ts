import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, HostListener, inject, input, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCloud, faCloudRain, faSnowflake, faSun } from '@fortawesome/free-solid-svg-icons';
import { DayWeather, WeatherCondition } from './models';

@Component({
  selector: 'app-weather-tooltip',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, FontAwesomeModule],
  templateUrl: './weather-tooltip.html',
  styleUrl: './weather-tooltip.css',
})
export class WeatherTooltip {
  readonly weather = input.required<DayWeather>();
  readonly dayKey = input.required<string>();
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

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastPointerType: string | null = null;

  protected icon(condition: WeatherCondition) {
    return this.icons[condition];
  }

  protected roundedTemperature(): number {
    return Math.round(this.weather().temperatureC);
  }

  protected conditionLabel(): string {
    const condition = this.weather().condition;
    return condition[0].toUpperCase() + condition.slice(1);
  }

  protected description(): string {
    return `${this.weather().condition}, ${this.roundedTemperature()} degrees Celsius`;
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

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Node && !this.element.nativeElement.contains(target)) this.isOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.isOpen.set(false);
  }
}
