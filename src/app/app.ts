import { Dialog } from '@angular/cdk/dialog';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { addDays, isKey, isoWeek, parseKey, startOfWeek, toKey } from './date-utils';
import { TaskDialog, TaskDialogData } from './dialog/task-dialog';
import { INBOX, themeHue } from './models';
import { PlannerStore } from './planner-store';
import { TaskCard } from './task-card';

interface DayView {
  key: string;
  weekday: string;
  label: string;
  today: boolean;
  weekend: boolean;
}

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
  selector: 'app-root',
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, TaskCard],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly store = inject(PlannerStore);
  private readonly dialog = inject(Dialog);

  protected readonly INBOX = INBOX;
  protected readonly hue = themeHue;
  /** Touch: hold 200 ms before a drag starts, so the page can still scroll */
  protected readonly dragDelay = { touch: 200, mouse: 0 };

  /** Any day of the week being shown */
  private readonly anchor = signal(new Date());
  private readonly weekStart = computed(() => startOfWeek(this.anchor()));
  protected readonly anchorKey = computed(() => toKey(this.anchor()));

  protected readonly weekTitle = computed(() => {
    const start = this.weekStart();
    const end = addDays(start, 6);
    const fmt = (d: Date, withYear: boolean) => {
      const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
      if (withYear) options.year = 'numeric';
      return d.toLocaleDateString('en-GB', options);
    };
    const sameYear = start.getFullYear() === end.getFullYear();
    return `Week ${isoWeek(start)}: ${fmt(start, !sameYear)} - ${fmt(end, true)}`;
  });

  protected readonly days = computed<DayView[]>(() => {
    const todayKey = toKey(new Date());
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(this.weekStart(), i);
      const key = toKey(date);
      return {
        key,
        weekday: date.toLocaleDateString('en-GB', { weekday: 'short' }),
        label: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        today: key === todayKey,
        weekend: i >= 5,
      };
    });
  });

  // Drag state: the "previous / next week" drop zones are only shown while dragging
  protected readonly dragging = signal(false);
  protected readonly toast = signal('');
  private justDragged = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  protected readonly theme = signal<Theme>(initialTheme());

  constructor() {
    effect(() => {
      document.documentElement.dataset['theme'] = this.theme();
      try {
        localStorage.setItem(THEME_KEY, this.theme());
      } catch {
        /* ignore */
      }
    });
  }

  // ---- Week navigation ----
  protected shift(weeks: number): void {
    this.anchor.update((d) => addDays(d, weeks * 7));
  }
  protected goToday(): void {
    this.anchor.set(new Date());
  }
  protected jump(value: string): void {
    if (isKey(value)) this.anchor.set(parseKey(value));
  }
  protected toggleTheme(): void {
    this.theme.update((t) => (t === 'dark' ? 'light' : 'dark'));
  }

  // ---- Drag & drop ----
  protected dragEnded(): void {
    this.dragging.set(false);
    // A drag that ends over the same card would otherwise also fire a click (= open the editor)
    this.justDragged = true;
    setTimeout(() => (this.justDragged = false));
  }

  protected drop(event: CdkDragDrop<string>): void {
    const from = event.previousContainer.data;
    const to = event.container.data;

    if (to === 'prev' || to === 'next') {
      // Same weekday in the adjacent week; tasks from the Unscheduled box land on that week's Monday
      const offset = to === 'prev' ? -7 : 7;
      const base = from === INBOX ? this.weekStart() : parseKey(from);
      const target = toKey(addDays(base, offset));
      this.store.move(from, event.previousIndex, target, 0);
      const when = parseKey(target).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      this.showToast(`Moved to ${when} (${to === 'prev' ? 'previous' : 'next'} week)`);
      return;
    }
    if (from === to && event.previousIndex === event.currentIndex) return;
    this.store.move(from, event.previousIndex, to, event.currentIndex);
  }

  private showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }

  // ---- Dialog ----
  protected openAdd(key: string): void {
    this.open({ key });
  }
  protected openEdit(key: string, index: number): void {
    if (!this.justDragged) this.open({ key, index });
  }
  private open(data: TaskDialogData): void {
    this.dialog.open(TaskDialog, {
      data,
      // Backdrop clicks are handled by the dialog itself: they save the tasks
      disableClose: true,
      autoFocus: '.task-text',
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: data.index === undefined ? 'Add tasks' : 'Edit task',
    });
  }
}
