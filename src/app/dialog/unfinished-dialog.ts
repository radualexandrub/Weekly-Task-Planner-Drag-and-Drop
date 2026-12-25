import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { addDays, parseKey, toKey } from '../date-utils';
import { PastTask, ResolveAction } from '../planner-store';

export interface UnfinishedDialogData {
  tasks: PastTask[];
  todayKey: string;
}

export interface UnfinishedDialogResult {
  action: ResolveAction;
  picked: PastTask[];
}

interface PastTaskGroup {
  key: string;
  label: string;
  tasks: PastTask[];
}

const taskId = ({ key, index }: PastTask): string => `${key}#${index}`;

@Component({
  selector: 'app-unfinished-dialog',
  templateUrl: './unfinished-dialog.html',
  styleUrl: './unfinished-dialog.css',
})
export class UnfinishedDialog {
  private readonly ref = inject(DialogRef<UnfinishedDialogResult>);
  protected readonly data = inject<UnfinishedDialogData>(DIALOG_DATA);
  protected readonly selected = signal(new Set(
    this.data.tasks
      .filter(({ key }) => key >= toKey(addDays(parseKey(this.data.todayKey), -14)))
      .map(taskId),
  ));
  protected readonly groups = computed<PastTaskGroup[]>(() => {
    const groups = new Map<string, PastTaskGroup>();
    for (const task of this.data.tasks) {
      let group = groups.get(task.key);
      if (!group) {
        group = {
          key: task.key,
          label: parseKey(task.key).toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'long',
          }),
          tasks: [],
        };
        groups.set(task.key, group);
      }
      group.tasks.push(task);
    }
    return [...groups.values()];
  });
  protected readonly selectedTasks = computed(() =>
    this.data.tasks.filter((task) => this.selected().has(taskId(task))),
  );

  protected taskId(task: PastTask): string {
    return taskId(task);
  }

  protected setTaskSelected(id: string, checked: boolean): void {
    this.selected.update((selected) => {
      const next = new Set(selected);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected onCheckboxChange(id: string, event: Event): void {
    this.setTaskSelected(id, (event.target as HTMLInputElement).checked);
  }

  protected selectAll(): void {
    this.selected.set(new Set(this.data.tasks.map(taskId)));
  }

  protected selectNone(): void {
    this.selected.set(new Set());
  }

  protected submit(action: ResolveAction): void {
    const picked = this.selectedTasks();
    if (picked.length) this.ref.close({ action, picked });
  }

  protected cancel(): void {
    this.ref.close();
  }
}
