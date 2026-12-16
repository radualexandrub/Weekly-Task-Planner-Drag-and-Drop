# Weekly Task Planner with Drag and Drop

A Kanban-style weekly planner built with Angular (standalone components, signals) and `@angular/cdk` (drag-drop + dialog).
All data lives in the browser's `localStorage` - no backend.

## Run

```bash
npm install
npm start        # http://localhost:4200
npm run build    # production build in dist/
```

## Features

- 7 weekday columns (Mon-Sun, ISO week numbers) with a title like `Week 49: 30 Nov - 6 Dec 2026`
- Previous / next week arrows, a **Today** button and a date picker to jump to any week
- **Unscheduled** box above the week for tasks without a date; tasks are grouped by their optional category
- Drag & drop tasks between weekdays and the Unscheduled box (both directions) and reorder inside a list
- While dragging, "previous week" / "next week" drop zones appear on both sides of the board
  (same weekday in the adjacent week; from the Unscheduled box the task lands on that week's Monday)
- Faint **+** button in every column opens the *Add task(s)* modal: date, day themes, multiple tasks,
  each with optional time, optional category and text color (default / yellow / green / red)
- Clicking outside the modal **saves** it (Esc or Cancel discards). Click a task to edit it, hover it to delete it
- Tasks in a weekday are sorted by time (tasks without a time come last)
- Light / dark theme, based on the Mood Tracker styles (`src/styles.css`)

## Stored format (`localStorage["weekly-planner"]`)

```json
{
  "appId": "weekly-planner",
  "version": 1,
  "entries": {
    "2026-12-09": {
      "themes": ["Work", "Clean"],
      "tasks": [
        { "text": "WFH", "color": "red", "time": "09:00" },
        { "text": "vacuum and mopping", "color": "default", "theme": "Clean" }
      ]
    }
  },
  "unscheduled": [{ "text": "Buy a gift", "color": "yellow", "theme": "Shopping" }]
}
```

`entries` follows the Mood Tracker format (one entry per day). Extra, optional fields added by this app:
`time` and `theme` on tasks, the `yellow` color, and the top-level `unscheduled` list.
Fields written by other apps (for example a `mood` on a day) are preserved when a day is edited.

## Project layout

```
src/app/
  app.ts / app.html / app.css      week navigation, board, drag & drop
  planner-store.ts                 signal store + localStorage persistence
  task-card.ts                     one draggable task chip
  dialog/task-dialog.*             Add / Edit task(s) modal (CDK Dialog)
  models.ts                        THEMES, types, constants
  date-utils.ts                    local-date helpers, ISO week number
```
