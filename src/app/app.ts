import { Dialog } from '@angular/cdk/dialog';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { addDays, isKey, isoWeek, parseKey, startOfWeek, toKey } from './date-utils';
import { TaskDialog, TaskDialogData } from './dialog/task-dialog';
import { Footer } from './footer';
import { COMMON, INBOX } from './models';
import { PlannerStore } from './planner-store';
import { TaskCard } from './task-card';

interface DayView {
  key: string;
  weekday: string;
  label: string;
  today: boolean;
  weekend: boolean;
}

interface WeekView {
  key: string;
  title: string;
  days: DayView[];
}

type WeeksShown = 1 | 2;
const WEEKS_KEY = 'weekly-planner-weeks-shown';
const COMMON_KEY = 'weekly-planner-common-visible';

/** Reads the saved number of visible weeks, defaulting to one when unavailable. */
function initialWeeks(): WeeksShown {
  try {
    return localStorage.getItem(WEEKS_KEY) === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

/** Reads whether the Common tasks section is visible, defaulting to hidden. */
function initialShowCommon(): boolean {
  try {
    return localStorage.getItem(COMMON_KEY) === '1';
  } catch {
    return false;
  }
}

/** Formats the heading for a week beginning on the supplied date. */
function weekLabel(start: Date): string {
  const end = addDays(start, 6);
  const fmt = (d: Date, withYear: boolean) => {
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
    if (withYear) options.year = 'numeric';
    return d.toLocaleDateString('en-GB', options);
  };
  const sameYear = start.getFullYear() === end.getFullYear();
  return `Week ${isoWeek(start)}: ${fmt(start, !sameYear)} - ${fmt(end, true)}`;
}

/** Builds the seven weekday columns and their date-specific display state. */
function buildDays(start: Date): DayView[] {
  const todayKey = toKey(new Date());
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const key = toKey(date);
    return {
      key,
      weekday: date.toLocaleDateString('en-GB', { weekday: 'short' }),
      label: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      today: key === todayKey,
      weekend: i >= 5,
    };
  });
}

@Component({
  selector: 'app-root',
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, TaskCard, Footer],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly store = inject(PlannerStore);
  private readonly dialog = inject(Dialog);

  protected readonly INBOX = INBOX;
  protected readonly COMMON = COMMON;
  protected readonly denyDrop = () => false;
  /** Touch: hold briefly before a drag starts, so the page can still scroll */
  protected readonly dragDelay = { touch: 150, mouse: 0 };

  /** Any day of the week being shown */
  private readonly anchor = signal(new Date());
  private readonly weekStart = computed(() => startOfWeek(this.anchor()));
  protected readonly anchorKey = computed(() => toKey(this.anchor()));
  protected readonly weeksShown = signal<WeeksShown>(initialWeeks());
  protected readonly showCommon = signal(initialShowCommon());

  protected readonly weeks = computed<WeekView[]>(() =>
    Array.from({ length: this.weeksShown() }, (_, i) => {
      const start = addDays(this.weekStart(), 7 * i);
      return { key: toKey(start), title: weekLabel(start), days: buildDays(start) };
    }),
  );

  // Drag state: the "previous / next week" drop zones are only shown while dragging
  protected readonly dragging = signal(false);
  protected readonly toast = signal('');
  private justDragged = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(WEEKS_KEY, String(this.weeksShown()));
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    });
    effect(() => {
      try {
        localStorage.setItem(COMMON_KEY, this.showCommon() ? '1' : '0');
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    });
  }

  // ---- Week navigation ----
  /** Sets how many consecutive weeks the planner displays. */
  protected setWeeks(n: WeeksShown): void {
    this.weeksShown.set(n);
  }
  protected toggleCommon(): void {
    this.showCommon.update((visible) => !visible);
  }
  protected shift(weeks: number): void {
    this.anchor.update((d) => addDays(d, weeks * 7));
  }
  protected goToday(): void {
    this.anchor.set(new Date());
  }
  protected jump(value: string): void {
    if (isKey(value)) this.anchor.set(parseKey(value));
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

    if (to === COMMON) return;
    const copying = from === COMMON;

    if (to === 'prev' || to === 'next') {
      const weeks = this.weeks();
      const edge = parseKey(to === 'prev' ? weeks[0].key : weeks[weeks.length - 1].key);
      const targetWeek = addDays(edge, to === 'prev' ? -7 : 7);
      const offset = from === INBOX || from === COMMON ? 0 : (parseKey(from).getDay() + 6) % 7;
      const target = toKey(addDays(targetWeek, offset));
      if (copying) this.store.copyTask(from, event.previousIndex, target, 0);
      else this.store.move(from, event.previousIndex, target, 0);
      const when = parseKey(target).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      this.showToast(`${copying ? 'Copied' : 'Moved'} to ${when} (${to === 'prev' ? 'previous' : 'next'} week)`);
      return;
    }
    if (copying) {
      this.store.copyTask(from, event.previousIndex, to, event.currentIndex);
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
