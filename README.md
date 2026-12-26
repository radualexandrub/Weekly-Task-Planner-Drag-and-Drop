# Weekly Task Planner with Drag and Drop

A Kanban-style weekly planner built with Angular (standalone components, signals) and `@angular/cdk` (drag-drop + dialog).

All data lives in the browser's `localStorage` (no backend).

## Running the app

```bash
npm install
npm start        # http://localhost:4200
npm run build    # production build in dist/
```

## Features

- 7 weekday columns (Mon-Sun, ISO week numbers) with a title like `Week 49: 30 Nov - 6 Dec 2026`
- Previous / next week arrows, a **Today** button and a date picker to jump to any week
- Month view: overview of past and planned tasks, with drag and drop. Click a day number to open its week.
- **Unscheduled** box above the week for tasks without a date; tasks are grouped by their optional category
- **Common/Reusable tasks**: a toggleable section of repeating task templates; dragging copies them into weekdays or Unscheduled section
- Drag & drop tasks between weekdays and the Unscheduled box (both directions) and reorder inside a list
- While dragging, "previous week" / "next week" drop zones appear on both sides of the board (same weekday in the adjacent week; from the Unscheduled box the task lands on that week's Monday)
- Faint **+** button in every column opens the *Add task(s)* modal: date, multiple tasks, each with optional time, optional category and text color (default / yellow / green / red)
- Tasks can be marked as done in the Edit task modal or directly from weekday cards; completing an untimed weekday task adds the current time
- Clicking outside the modal **saves** it (Esc or Cancel discards). Click a task to edit it, hover it to delete it
- Tasks in a weekday are sorted by time (tasks without a time come last)
- **JSON export / import**: add only new tasks in weekdays, or update imported weekdays while keeping the other logged weekdays, or replace everything by also removing the logged tasks in the weekdays that are missing from the file; Unscheduled and Common tasks are also included
- Light / dark theme, based on the Mood Tracker styles (`src/styles.css`)
- Daily average temperature and simplified weather condition for the current day, fetched without credentials from Open-Meteo and shown in the week views
- Settings → Weather settings in the left navigation drawer let you disable weather requests or search for another location
- Settings → Past weather: fill in missing weather for any month since 2022
- Weather settings use `localStorage["weekly-planner-weather"]`; each fetched day's weather is stored in that date's planner entry and included in JSON exports
- Open-Meteo data is provided under CC BY 4.0; attribution is shown in the footer and settings drawer

## Stored format (`localStorage["weekly-planner"]`)

JSON exports use this stored format with `appId: "weekly-planner"` and `version: 1`.

```json
{
  "appId": "weekly-planner",
  "version": 1,
  "entries": {
    "2026-12-09": {
      "tasks": [
        { "text": "WFH", "color": "red", "time": "09:00" },
        { "text": "vacuum and mopping", "color": "default", "theme": "Clean" }
      ],
      "weather": { "condition": "sunny", "temperatureC": 8.4, "location": "Bucharest, Romania" }
    }
  },
  "unscheduled": [{ "text": "Buy a gift", "color": "yellow", "theme": "Shopping" }],
  "common": []
}
```

- `entries` follows the Mood Tracker app format (one entry per day)
- `time`, `theme`, `done`, and `color` on tasks
- top-level `unscheduled` list for one-off tasks and `common` list for reusable task templates
- optional `weather` per day: `condition` (`sunny`, `cloudy`, `rainy`, `snowy`, or `heat`), `temperatureC`, and `location`

Weather uses Open-Meteo's public forecast and geocoding APIs without an API key or account. Forecast requests include the selected coordinates and forecast parameters; location search text is sent only when the user submits a search. Forecasts are stored locally for the date they were requested. The service requests today's average temperature in Celsius and derives a simplified condition from temperature, daily precipitation, snowfall, sunshine, and daylight duration; temperatures above 36 °C are classified as extreme heat. Data attribution: [Open-Meteo](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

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

## License

Copyright (c) 2026 Radu-Alexandru Bulai

Released under [MIT License](./LICENSE)