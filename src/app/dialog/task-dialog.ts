import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import { isKey, parseKey } from '../date-utils';
import { INBOX, MAX_DAY_THEMES, TASK_COLORS, THEMES, Task, TaskColor } from '../models';
import { PlannerStore } from '../planner-store';

export interface TaskDialogData {
  /** "YYYY-MM-DD" of the clicked column, or INBOX for the Unscheduled box */
  key: string;
  /** Set when editing an existing task */
  index?: number;
}

interface Row {
  id: number;
  text: string;
  color: TaskColor;
  time: string;
  theme: string;
}

let nextId = 0;
const blankRow = (): Row => ({ id: nextId++, text: '', color: 'default', time: '', theme: '' });
const toTask = (r: Row): Task => {
  const task: Task = { text: r.text.trim(), color: r.color };
  if (r.time) task.time = r.time;
  if (r.theme) task.theme = r.theme;
  return task;
};

@Component({
  selector: 'app-task-dialog',
  imports: [FormsModule],
  templateUrl: './task-dialog.html',
  styleUrl: './task-dialog.css',
})
export class TaskDialog {
  private readonly ref = inject(DialogRef);
  private readonly data = inject<TaskDialogData>(DIALOG_DATA);
  private readonly store = inject(PlannerStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly themes = THEMES;
  protected readonly colors = TASK_COLORS;
  protected readonly maxThemes = MAX_DAY_THEMES;
  protected readonly editing = this.data.index !== undefined;

  /** "" means: no date yet -> the task goes to the Unscheduled box */
  protected readonly date = signal(this.data.key === INBOX ? '' : this.data.key);
  protected readonly selected = signal<string[]>([...this.store.themes(this.date())]);
  protected readonly rows = signal<Row[]>(this.initialRows());

  protected readonly subtitle = computed(() =>
    this.date()
      ? parseKey(this.date()).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : 'No date yet (Unscheduled)',
  );

  constructor() {
    // Clicking outside the modal saves it; Escape discards it
    this.ref.backdropClick.subscribe(() => this.save());
    this.ref.keydownEvents.pipe(filter((e) => e.key === 'Escape')).subscribe(() => this.cancel());
  }

  protected onDate(value: string): void {
    const date = isKey(value) ? value : '';
    this.date.set(date);
    this.selected.set([...this.store.themes(date)]); // show the themes already stored for that day
  }

  protected toggleTheme(theme: string): void {
    this.selected.update((list) =>
      list.includes(theme) ? list.filter((t) => t !== theme) : list.length < this.maxThemes ? [...list, theme] : list,
    );
  }

  protected addRow(): void {
    this.rows.update((rows) => [...rows, blankRow()]);
    afterNextRender(
      () => {
        const inputs = this.host.nativeElement.querySelectorAll<HTMLInputElement>('.task-text');
        inputs[inputs.length - 1]?.focus();
      },
      { injector: this.injector },
    );
  }

  protected removeRow(id: number): void {
    this.rows.update((rows) => (rows.length > 1 ? rows.filter((r) => r.id !== id) : [blankRow()]));
  }

  protected onEnter(event: Event): void {
    event.preventDefault();
    if (!this.editing && this.rows().at(-1)?.text.trim()) this.addRow();
  }

  protected save(): void {
    const date = this.date();
    const tasks = this.rows().filter((r) => r.text.trim()).map(toTask);
    const target = date || INBOX;

    if (date) this.store.setThemes(date, this.selected());
    if (tasks.length) {
      if (this.data.index !== undefined) this.store.replaceTask(this.data.key, this.data.index, target, tasks[0]);
      else this.store.addTasks(target, tasks);
    }
    this.ref.close();
  }

  protected remove(): void {
    if (this.data.index !== undefined) this.store.removeTask(this.data.key, this.data.index);
    this.ref.close();
  }

  protected cancel(): void {
    this.ref.close();
  }

  private initialRows(): Row[] {
    const task = this.data.index === undefined ? undefined : this.store.tasks(this.data.key)[this.data.index];
    return [task ? { id: nextId++, text: task.text, color: task.color, time: task.time ?? '', theme: task.theme ?? '' } : blankRow()];
  }
}
