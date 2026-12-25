import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { addDays, isKey, isoWeek, parseKey, startOfWeek, toKey } from './date-utils';
import { TaskDialog, TaskDialogData, TaskDialogResult } from './dialog/task-dialog';
import { ImportDialog, ImportDialogResult } from './dialog/import-dialog';
import { UnfinishedDialog, UnfinishedDialogData, UnfinishedDialogResult } from './dialog/unfinished-dialog';
import { Footer } from './footer';
import { EXPORT_APP_ID, ImportMode, ImportSummary } from './import-export';
import { COMMON, INBOX, Task } from './models';
import { PlannerStore } from './planner-store';
import { TaskCard } from './task-card';
import { Tooltip } from './tooltip';
import { WeatherService } from './weather';
import { SettingsDrawer } from './dialog/settings-drawer';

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

interface MonthDay {
  key: string;
  num: number;
  monthLabel: string;
  label: string;
  today: boolean;
  weekend: boolean;
  outside: boolean;
}

interface UndoDelete {
  key: string;
  index: number;
  task: Task;
}

interface ToastMessage {
  message: string;
  undo?: UndoDelete;
}

/**
 * Minimal writable-stream surface used by the File System Access API.
 * The export serializes writes by writing the complete JSON string, then closing
 * the stream to commit the file.
 */
interface SaveFileWritable {
  /** Writes the serialized planner export to the selected file. */
  write(data: string): Promise<void>;
  /** Closes the stream and finalizes the selected file. */
  close(): Promise<void>;
}

/**
 * Minimal file-handle surface returned by `window.showSaveFilePicker`.
 * Keeping this local avoids depending on browser-specific File System Access
 * API declarations that are not present in every TypeScript DOM library.
 */
interface SaveFileHandle {
  /** Name selected for the saved file, used in the success status message. */
  name: string;
  /** Creates a writable stream for saving the export contents. */
  createWritable(): Promise<SaveFileWritable>;
}

/** Options passed to the browser's native save-file picker. */
interface SavePickerOptions {
  /** Stable picker identifier, allowing browsers to remember its last folder. */
  id: string;
  /** Suggested date-stamped JSON filename. */
  suggestedName: string;
  /** Initial picker location where supported by the browser. */
  startIn: 'documents';
  /** Accepted file type metadata shown by the picker. */
  types: { description: string; accept: Record<string, string[]> }[];
}

/**
 * Window augmented with the optional File System Access save picker.
 * The property is feature-detected at runtime because it is not universal.
 */
interface WindowWithSaveFilePicker extends Window {
  /** Opens a native save dialog and resolves to a handle for the chosen file. */
  showSaveFilePicker?: (options: SavePickerOptions) => Promise<SaveFileHandle>;
}

/** Type of view currently displayed (either 1 week, 2 weeks, or month) */
type View = 1 | 2 | 'month';
const WEEKS_KEY = 'weekly-planner-weeks-shown';
const COMMON_KEY = 'weekly-planner-common-visible';

const numberOfdays = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * Builds the completion message for an import operation.
 * @param s Per-mode counts of days added, kept, replaced, or removed.
 * @param mode Import strategy used to produce the summary.
 * @param skipped Number of invalid day entries skipped during parsing.
 * @returns A concise status message suitable for the page's live status region.
 */
function importMessage(s: ImportSummary, mode: ImportMode, skipped: number): string {
  const parts = mode === 'add'
    ? [`${numberOfdays(s.added, 'day')} added`, `${numberOfdays(s.unchanged, 'day')} already existed and kept`]
    : mode === 'update'
      ? [`${numberOfdays(s.added, 'day')} added`, `${numberOfdays(s.replaced, 'day')} updated`, 'other logged days kept']
      : [`${numberOfdays(s.replaced, 'day')} replaced`, `${numberOfdays(s.removed, 'day')} removed (not in the file)`];
  if (skipped) parts.push(`${numberOfdays(skipped, 'day')} invalid and skipped`);
  return `Import finished: ${parts.join(', ')}.`;
}

/** Reads the saved planner view, defaulting to one week when unavailable. */
function initialView(): View {
  try {
    const savedViewType = localStorage.getItem(WEEKS_KEY);
    return savedViewType === 'month' ? 'month' : savedViewType === '2' ? 2 : 1;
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
function buildDays(start: Date, todayKey: string): DayView[] {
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
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, TaskCard, Footer, Tooltip],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(document:visibilitychange)': 'onVisibility()' },
})
export class App {
  protected readonly store = inject(PlannerStore);
  protected readonly weather = inject(WeatherService);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);

  protected readonly INBOX = INBOX;
  protected readonly COMMON = COMMON;
  protected readonly denyDrop = () => false;
  /** Touch: hold briefly before a drag starts, so the page can still scroll */
  protected readonly dragDelay = { touch: 150, mouse: 0 };

  protected readonly weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  /** Any day of the week being shown */
  private readonly anchor = signal(new Date());
  private readonly weekStart = computed(() => startOfWeek(this.anchor()));
  protected readonly anchorKey = computed(() => toKey(this.anchor()));
  protected readonly view = signal<View>(initialView());
  protected readonly showCommon = signal(initialShowCommon());
  protected readonly importStatus = signal('');
  protected readonly today = signal(toKey(new Date()));
  protected readonly unfinished = computed(() => this.store.unfinishedBefore(this.today()));

  protected readonly weeks = computed<WeekView[]>(() =>
    Array.from({ length: this.view() === 2 ? 2 : 1 }, (_, i) => {
      const start = addDays(this.weekStart(), 7 * i);
      return { key: toKey(start), title: weekLabel(start), days: buildDays(start, this.today()) };
    }),
  );

  /** Whole Monday-to-Sunday weeks covering the anchor's month (4 to 6 rows). */
  protected readonly monthDays = computed<MonthDay[]>(() => {
    const a = this.anchor();
    const start = startOfWeek(new Date(a.getFullYear(), a.getMonth(), 1));
    const end = addDays(startOfWeek(new Date(a.getFullYear(), a.getMonth() + 1, 0)), 6);
    const lastDate = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    const todayKey = this.today();
    const days: MonthDay[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const key = toKey(d);
      days.push({
        key,
        num: d.getDate(),
        monthLabel: d.getMonth() === a.getMonth() && (d.getDate() === 1 || d.getDate() === lastDate)
          ? d.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)
          : '',
        label: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
        today: key === todayKey,
        weekend: d.getDay() === 0 || d.getDay() === 6,
        outside: d.getMonth() !== a.getMonth(),
      });
    }
    return days;
  });
  protected readonly monthCategorySummary = computed(() =>
    this.categorySummary(this.monthDays().filter((day) => !day.outside).map((day) => day.key)),
  );

  protected readonly title = computed(() =>
    this.view() === 'month'
      ? this.anchor().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
      : this.weeks()[0].title,
  );
  protected readonly period = computed(() => (this.view() === 'month' ? 'month' : 'week'));

  protected weekCategorySummary(week: WeekView): string {
    return this.categorySummary(week.days.map((day) => day.key));
  }

  private categorySummary(dayKeys: readonly string[]): string {
    const counts = new Map<string, number>();
    for (const key of dayKeys) {
      for (const task of this.store.tasks(key)) {
        if (task.theme) counts.set(task.theme, (counts.get(task.theme) ?? 0) + 1);
      }
    }
    return [...counts]
      .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
      .map(([theme, count]) => `${theme} ${count}`)
      .join(' · ') || 'No categorized tasks';
  }

  // Drag state: the "previous / next week" drop zones are only shown while dragging
  protected readonly dragging = signal(false);
  protected readonly toast = signal<ToastMessage | null>(null);
  protected readonly toastUndoable = signal(false);
  private justDragged = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    void this.weather.refreshToday();
    effect(() => {
      try {
        localStorage.setItem(WEEKS_KEY, String(this.view()));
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

  protected onVisibility(): void {
    if (document.visibilityState === 'visible') {
      this.today.set(toKey(new Date()));
      void this.weather.refreshToday();
    }
  }

  protected openSettings(): void {
    this.dialog.open(SettingsDrawer, {
      positionStrategy: this.overlay.position().global().left('0').top('0'),
      width: 'min(20rem, 88vw)',
      height: '100%',
      maxWidth: '100vw',
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'Settings',
    });
  }

  // ---- Week navigation ----
  /** Sets the planner's visible time period. */
  protected setView(v: View): void {
    this.view.set(v);
  }
  protected toggleCommon(): void {
    this.showCommon.update((visible) => !visible);
  }
  protected shift(step: number): void {
    if (this.view() !== 'month') {
      this.anchor.update((d) => addDays(d, step * 7));
      return;
    }
    const d = this.anchor();
    const target = new Date(d.getFullYear(), d.getMonth() + step, 1);
    const today = new Date();
    const isCurrent = target.getFullYear() === today.getFullYear() && target.getMonth() === today.getMonth();
    this.anchor.set(isCurrent ? today : target);
  }
  protected goToday(): void {
    this.anchor.set(new Date());
  }
  protected jump(value: string): void {
    if (isKey(value)) this.anchor.set(parseKey(value));
  }
  protected openWeek(key: string): void {
    this.anchor.set(parseKey(key));
    this.setView(1);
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

  protected deleteTask(key: string, index: number): void {
    const task = this.store.removeTask(key, index);
    if (task) this.showToast('Task deleted', false, { key, index, task });
  }

  protected markTaskDone(key: string, index: number): void {
    this.store.markDone(key, index);
  }

  protected undoDelete(): void {
    const undo = this.toast()?.undo;
    if (!undo) return;
    clearTimeout(this.toastTimer);
    this.toast.set(null);
    this.store.restoreTask(undo.key, undo.index, undo.task);
  }

  protected undoResolution(): void {
    if (!this.store.canUndo()) return;
    clearTimeout(this.toastTimer);
    this.store.undo();
    this.toast.set(null);
    this.toastUndoable.set(false);
  }

  private showToast(message: string, undoable = false, undo?: UndoDelete): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ message, undo });
    this.toastUndoable.set(undoable);
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
      this.toastUndoable.set(false);
    }, undoable ? 8000 : undo ? 5000 : 3500);
  }

  /**
   * Builds the canonical JSON export from a deep snapshot of persisted planner data.
   * Date entries are sorted chronologically, while task/list data and metadata are
   * retained. The generated filename uses the user's local date.
   * @returns The suggested filename and pretty-printed JSON document.
   */
  private buildExport(): { filename: string; json: string } {
    const snap = this.store.snapshot();
    snap.appId = EXPORT_APP_ID;
    snap.entries = Object.fromEntries(Object.entries(snap.entries).sort(([a], [b]) => a.localeCompare(b)));
    return {
      filename: `weekly-task-planner_${toKey(new Date()).replaceAll('-', '_')}.json`,
      json: JSON.stringify(snap, null, 2),
    };
  }

  /**
   * Downloads the planner snapshot as a JSON file using a temporary object URL.
   * This is the simple fallback export and does not invoke a share sheet or save
   * picker; use `saveOrShare()` when offering those browser APIs.
   */
  protected exportJson(): void {
    const { filename, json } = this.buildExport();
    this.download(filename, json, 'application/json;charset=utf-8');
  }

  /**
   * Offers the most suitable browser save/share workflow for the current device.
   * It builds the export before invoking a browser API so the API call remains
   * within the initiating click gesture. Coarse-pointer devices and browsers
   * without the save picker try Web Share; desktop browsers with the picker use
   * the native save dialog. If neither route is available or supported, a normal
   * JSON download is used. User cancellation (`AbortError`) is intentionally
   * silent; other API errors are logged before falling back to download.
   */
  protected async saveOrShare(): Promise<void> {
    const { filename, json } = this.buildExport();
    const picker = (window as WindowWithSaveFilePicker).showSaveFilePicker;
    const hasPicker = typeof picker === 'function';
    const touchFirst = matchMedia('(pointer: coarse)').matches || !hasPicker;
    try {
      if (!touchFirst) {
        await this.saveWithPicker(filename, json);
        return;
      }
      if (await this.share(filename, json)) return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
      console.error(e);
    }
    this.download(filename, json, 'application/json;charset=utf-8');
  }

  /**
   * Shares the export through the Web Share API when file sharing is supported.
   * It checks each candidate with `navigator.canShare()` and tries an
   * `application/json` file before a `.json.txt` plain-text file for browsers
   * with narrower file-type support.
   * @param filename The normal `.json` export filename.
   * @param json The complete serialized planner export.
   * @returns True after the share sheet completes; false if file sharing is not
   *          available or neither candidate can be shared.
   * @throws Re-throws errors from `navigator.share()` so the caller can handle
   *         cancellation separately from other failures.
   */
  private async share(filename: string, json: string): Promise<boolean> {
    if (!navigator.canShare || !navigator.share) return false;
    const candidates = [
      new File([json], filename, { type: 'application/json' }),
      new File([json], `${filename}.txt`, { type: 'text/plain' }),
    ];
    const file = candidates.find((candidate) => navigator.canShare?.({ files: [candidate] }));
    if (!file) return false;
    await navigator.share({ files: [file], title: 'Weekly Task Planner export' });
    return true;
  }

  /**
   * Saves the export with the File System Access API's native save dialog.
   * The picker receives a stable ID so supporting browsers can remember the
   * previously selected folder. Once selected, the file is written and closed,
   * then its actual name is shown in the page status.
   * @param filename Date-stamped suggested filename for the export.
   * @param json Complete serialized planner data.
   * @throws If the picker is unavailable, the user cancels, or writing fails.
   */
  private async saveWithPicker(filename: string, json: string): Promise<void> {
    const picker = (window as WindowWithSaveFilePicker).showSaveFilePicker;
    if (!picker) throw new Error('The file save picker is unavailable.');
    const handle = await picker.call(window, {
      id: 'weekly-planner-export',
      suggestedName: filename,
      startIn: 'documents',
      types: [{ description: 'JSON export', accept: { 'application/json': ['.json'] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
    this.importStatus.set(`Saved ${handle.name}.`);
  }

  /**
   * Starts a browser download from text content without a server.
   * The temporary object URL is revoked after the browser has had time to begin
   * downloading the Blob.
   * @param name Suggested filename shown by the browser.
   * @param content Text content to package in the Blob.
   * @param type Blob MIME type, including an optional charset.
   */
  private download(name: string, content: string, type: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  /**
   * Opens the JSON import dialog and applies its result only after confirmation.
   * Closing the dialog without a result (Cancel, X, Escape, or backdrop) leaves
   * planner data unchanged. A confirmed result is merged by the store and the
   * resulting counts are announced through the status region.
   */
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

  protected openUnfinished(): void {
    const ref = this.dialog.open<UnfinishedDialogResult, UnfinishedDialogData>(UnfinishedDialog, {
      data: { tasks: this.unfinished(), todayKey: this.today() },
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'Unfinished tasks',
    });
    ref.closed.subscribe((result) => {
      if (!result) return;
      this.store.resolvePast(result.picked, result.action);
      const count = numberOfdays(result.picked.length, 'task');
      const message = result.action === 'done'
        ? `${count} marked done`
        : `${count} moved to ${result.action === 'today' ? 'today' : 'Unscheduled'}`;
      this.showToast(message, true);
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
    const ref = this.dialog.open<TaskDialogResult, TaskDialogData>(TaskDialog, {
      data,
      // Backdrop clicks are handled by the dialog itself: they save the tasks
      disableClose: true,
      autoFocus: '.task-text',
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: data.index === undefined ? 'Add tasks' : 'Edit task',
    });
    ref.closed.subscribe((result) => {
      if (result?.deleted) {
        const { key, index, task } = result.deleted;
        this.showToast('Task deleted', false, { key, index, task });
      }
    });
  }
}
