import { Dialog } from '@angular/cdk/dialog';
import { Component, effect, inject, OnInit, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faGithub } from '@fortawesome/free-brands-svg-icons';
import { faExpand, faMoon, faPaintBrush } from '@fortawesome/free-solid-svg-icons';
import { AppsFromAuthorDialog } from './dialog/apps-from-author';

type Theme = 'light' | 'dark';
const THEME_KEY = 'weekly-planner-theme';

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

@Component({
  selector: 'app-footer',
  imports: [FontAwesomeModule],
  templateUrl: './footer.html',
  styleUrl: './footer.css',
})
export class Footer implements OnInit {
  private readonly dialog = inject(Dialog);
  readonly faGithub = faGithub;
  readonly faExpand = faExpand;
  readonly faMoon = faMoon;
  readonly faPaintBrush = faPaintBrush;
  accentColor = 'hsl(14, 28%, 32%)';
  private readonly theme = signal<Theme>(initialTheme());

  getCurrentYear(): number {
    return new Date().getFullYear();
  }

  openAppsFromAuthor(event: MouseEvent): void {
    event.preventDefault();
    this.dialog.open(AppsFromAuthorDialog, {
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'More apps by Radu-Alexandru',
    });
  }

  constructor() {
    effect(() => {
      document.documentElement.setAttribute('data-theme', this.theme());
      try {
        localStorage.setItem(THEME_KEY, this.theme());
      } catch {
        /* ignore */
      }
    });
  }

  ngOnInit(): void {
    try {
      const storedAccentColor = localStorage.getItem('weekly-planner-accent-color');
      if (storedAccentColor && /^#[\da-f]{6}$/i.test(storedAccentColor)) {
        this.accentColor = storedAccentColor;
        this.applyAccentColor(storedAccentColor);
      }
    } catch {
      /* ignore */
    }
  }

  onToggleDarkTheme(): void {
    this.theme.update((theme) => (theme === 'dark' ? 'light' : 'dark'));
  }

  onToggleAccentColor(): void {
    document.getElementById('accentColorInput')?.click();
  }

  onToggleFullscreen(): void {
    const fullscreenAction = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();

    void fullscreenAction.catch((error: unknown) => {
      console.error('Unable to toggle fullscreen mode.', error);
    });
  }

  onChangeAccentColor(colorValueEvent: Event): void {
    const input = colorValueEvent.target;
    if (!(input instanceof HTMLInputElement)) return;

    this.accentColor = input.value;
    this.applyAccentColor(this.accentColor);
    try {
      localStorage.setItem('weekly-planner-accent-color', this.accentColor);
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  }

  private applyAccentColor(color: string): void {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--primary', color);
    rootStyle.setProperty('--hue-primary', String(this.colorToHue(color)));
  }

  private colorToHue(color: string): number {
    const red = parseInt(color.slice(1, 3), 16) / 255;
    const green = parseInt(color.slice(3, 5), 16) / 255;
    const blue = parseInt(color.slice(5, 7), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;

    if (delta === 0) return 0;

    let hue: number;
    if (max === red) {
      hue = 60 * (((green - blue) / delta) % 6);
    } else if (max === green) {
      hue = 60 * ((blue - red) / delta + 2);
    } else {
      hue = 60 * ((red - green) / delta + 4);
    }

    return (hue + 360) % 360;
  }
}
