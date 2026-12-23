import { Component, computed, input, output } from '@angular/core';
import { Task, themeHue } from './models';

/** One task chip. The parent puts `cdkDrag` on this element, so it must stay a real element in the drop list. */
@Component({
  selector: 'app-task-card',
  host: { '(contextmenu)': '$event.preventDefault()' },
  template: `
    <div class="task" [class.done]="task().done" [class.can-complete]="showMarkDone() && !task().done" [class.compact]="compact()" [attr.title]="compact() ? task().text : null" [attr.data-color]="task().color">
      @if (task().time) {
        <span class="time">{{ task().time }}</span>
      }
      <span class="text">{{ task().text }}</span>
      @if (task().theme && !compact()) {
        <span class="badge" [style.--h]="hue()">{{ task().theme }}</span>
      }
      @if (showMarkDone() && !task().done) {
        <button
          type="button"
          class="complete"
          [attr.aria-label]="'Mark ' + task().text + ' as done'"
          (click)="onMarkDone($event)"
          (keydown.enter)="$event.stopPropagation()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6" /></svg>
        </button>
      }
      @if (!compact()) {
        <button type="button" class="del" aria-label="Delete task" (click)="onDelete($event)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .task {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.1rem 0.4rem;
      padding: 0.35rem 1.4rem 0.35rem 0.5rem;
      border: 1px solid var(--border);
      border-left: 3px solid var(--task-color, var(--text));
      border-radius: 6px;
      background: var(--surface-control);
      color: var(--task-color, var(--text));
      font-size: 0.82rem;
      font-weight: 600;
      line-height: 1.3;
      overflow-wrap: anywhere;
      cursor: grab;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    .task.can-complete { padding-right: 2.7rem; }
    .task.compact { gap: 0 0.25rem; padding: 0.1rem 0.3rem; font-size: 0.72rem; }
    .task.compact .time { font-size: 0.65rem; }
    .task.compact .text {
      display: -webkit-box;
      min-width: 0;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }
    .task:hover { background: var(--primary-soft); }
    .task.done {
      opacity: 0.5;
    }
    .task.done:hover {
      opacity: 0.8;
    }
    .task.done .text,
    .task.done .time {
      text-decoration: line-through;
    }
    .time {
      font-size: 0.7rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }
    .badge {
      padding: 0 0.4rem;
      border: 1px solid hsl(var(--h) 45% 50% / 0.55);
      border-radius: 999px;
      background: color-mix(in srgb, hsl(var(--h) 55% 50%) 20%, var(--surface));
      color: var(--text);
      font-size: 0.62rem;
      font-weight: 600;
    }
    .del {
      position: absolute;
      top: 0.2rem;
      right: 0.2rem;
      display: grid;
      width: 1.1rem;
      height: 1.1rem;
      padding: 0.15rem;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text);
      opacity: 0;
    }
    .complete {
      position: absolute;
      top: 0.2rem;
      right: 1.45rem;
      display: grid;
      width: 1.1rem;
      height: 1.1rem;
      padding: 0.15rem;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--primary);
      opacity: 0;
    }
    .task:hover .del, .del:focus-visible { opacity: 0.6; }
    .task:hover .complete, .complete:focus-visible { opacity: 0.8; }
    .del:hover { opacity: 1; background: var(--surface-overlay); }
    .complete:hover { opacity: 1; background: var(--surface-overlay); }
    .del svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: 3; }
    .complete svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    @media (hover: none) {
      .del { opacity: 0.5; }
      .complete { opacity: 0.7; }
    }
  `,
})
export class TaskCard {
  readonly task = input.required<Task>();
  readonly showMarkDone = input(false);
  readonly compact = input(false);
  readonly remove = output<void>();
  readonly markDone = output<void>();
  protected readonly hue = computed(() => themeHue(this.task().theme));

  protected onMarkDone(event: Event): void {
    event.stopPropagation();
    this.markDone.emit();
  }

  protected onDelete(event: Event): void {
    event.stopPropagation(); // do not open the edit dialog
    this.remove.emit();
  }
}
