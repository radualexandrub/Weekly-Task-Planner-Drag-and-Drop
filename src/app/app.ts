import { Dialog } from '@angular/cdk/dialog';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { addDays, isKey, isoWeek, parseKey, startOfWeek, toKey } from './date-utils';
import { TaskDialog, TaskDialogData } from './dialog/task-dialog';
import { ImportDialog, ImportDialogResult } from './dialog/import-dialog';
import { Footer } from './footer';
import { EXPORT_APP_ID, ImportMode, ImportSummary } from './import-export';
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

const n = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
/** Formats the result counts for the selected import strategy. */
function importMessage(s: ImportSummary, mode: ImportMode, skipped: number): string {
  const parts = mode === 'add'
    ? [`${n(s.added, 'day')} added`, `${n(s.unchanged, 'day')} already existed and kept`]
    : mode === 'update'
      ? [`${n(s.added, 'day')} added`, `${n(s.replaced, 'day')} updated`, 'other logged days kept']
      : [`${n(s.replaced, 'day')} replaced`, `${n(s.removed, 'day')} removed (not in the file)`];
  if (skipped) parts.push(`${n(skipped, 'day')} invalid and skipped`);
  return `Import finished: ${parts.join(', ')}.`;
}

/** Downloads text content through a temporary browser object URL. */
function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url));
}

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
  protected readonly importStatus = signal('');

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

  /** Exports a sorted snapshot of all persisted planner data as a JSON file. */
  protected exportJson(): void {
    const snap = this.store.snapshot();
    snap.appId = EXPORT_APP_ID;
    snap.entries = Object.fromEntries(Object.entries(snap.entries).sort(([a], [b]) => a.localeCompare(b)));
    download(
      `weekly-task-planner_${toKey(new Date()).replaceAll('-', '_')}.json`,
      JSON.stringify(snap, null, 2),
      'application/json;charset=utf-8',
    );
  }

  /** Opens the JSON import dialog and applies its result when confirmed. */
  protected openImport(): void {
    const ref = this.dialog.open<ImportDialogResult>(ImportDialog, {
      autoFocus: '#import-file',
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'Import from JSON',
    });
    ref.closed.subscribe((result) => {
      if (!result) return;
      const summary = this.store.importData(result, result.mode);
      this.importStatus.set(importMessage(summary, result.mode, result.skippedDays));
    });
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
