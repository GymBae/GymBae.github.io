# LiftLog: Gym Workout Tracker

A mobile-first gym tracker that runs entirely in the browser. It uses plain HTML, CSS and JavaScript (ES modules) with no frameworks, no npm and no build step. It works offline and can be installed on your phone's home screen.

**Features:** plans with demo GIFs, an exercise library, set/rep/kg steppers, a set stopwatch, a mandatory rest timer with sound and vibration, an end-of-exercise recap, history, personal records, progress charts, four themes (Girl/Bro × Light/Dark), and JSON backup/restore.

---

## File structure

```
index.html              App shell (+ inline script that applies the theme before first paint)
manifest.json           PWA manifest (install to home screen)
sw.js                   Service worker (offline support)
css/
  base.css              Reset, layout, typography
  themes.css            The 4 themes as CSS variables on [data-style] + [data-mode]
  components.css        Buttons, cards, stepper, modals, timer ring, charts…
  animations.css        Keyframes, View Transitions, reduced-motion rules
js/
  app.js                Entry point: routes, startup checks, service worker
  router.js             Hash router (#/plans …) + screen transitions
  store.js              The single JSON data object, localStorage, migration, import validation
  stats.js              Library, last performance, personal bests, PR detection
  timer.js              Timestamp-based ticker + Screen Wake Lock
  audio.js              Web Audio chime + vibration
  theme.js              Applies style/mode
  gifstore.js           Uploaded GIFs in IndexedDB
  workoutState.js       All changes to the in-progress workout
  workoutEngine.js      Ends rest on time, sound/vibrate, keeps the screen awake
  components/           stepper, modal, toast, gif, setEditor, exerciseDialog, chart, confetti, icons, ui
  ui/                   One module per screen (home, plans, planEditor, startWorkout,
                        workout + workoutSetup/Pick/Exercise/Recap, summary, history,
                        exerciseProgress, settings)
gifs/                   Put your own exercise GIFs here (see gifs/README.md)
icons/                  App icons
```

---

## Run it locally

ES modules and service workers **don't work from `file://`**, so double-clicking `index.html` won't work. Serve the folder with any static server instead:

```bash
# Python 3 (installed on most computers)
cd path/to/liftlog
python3 -m http.server 8000
```

Then open **http://localhost:8000** in your browser.

Other options: the VS Code "Live Server" extension, or `npx serve` if you have Node.

To test on your phone over Wi-Fi, open `http://<your-computer-ip>:8000`. Note that wake lock, installation and the service worker need **HTTPS** (or `localhost`), so test those features on GitHub Pages.

---

## Deploy to GitHub Pages (step by step)

1. **Create a repository.** On github.com, click **+ → New repository**, give it a name (for example `liftlog`), make it **Public**, and click **Create repository**.
2. **Upload the files.** On the new repo page, click **uploading an existing file**. Drag in *the contents* of the project folder (`index.html`, `manifest.json`, `sw.js`, `README.md` and the `css`, `js`, `gifs`, `icons` folders). `index.html` must sit at the root of the repo, not inside a sub-folder. Click **Commit changes**.
   *(Or with git: `git init && git add . && git commit -m "LiftLog" && git branch -M main && git remote add origin https://github.com/<you>/liftlog.git && git push -u origin main`)*
3. **Turn on Pages.** In the repo, go to **Settings → Pages**. Under **Build and deployment**, set **Source: Deploy from a branch**, then **Branch: `main`** and folder **`/ (root)`**, and click **Save**.
4. **Wait about a minute** and refresh the Pages settings. You'll see *"Your site is live at `https://<you>.github.io/liftlog/`"*.
5. Open that link. Done!

The app uses only relative paths and hash URLs (`#/plans`), so it works from the `/liftlog/` sub-path with no extra configuration.

### Updating the app later

Upload or commit the changed files. Then **bump `VERSION` in `sw.js`** (for example `liftlog-v1.0.1`) so phones pick up the new version. Users get the update on their next visit or the one after (the service worker refreshes in the background).

---

## Install it on your phone's home screen

**iPhone / iPad (Safari):** open your GitHub Pages link in **Safari**, tap the **Share** button, then **Add to Home Screen**, then **Add**.

**Android (Chrome):** open the link in **Chrome**, then tap **⋮ → Add to Home screen** (or **Install app**), then **Install**.

**Desktop (Chrome / Edge):** click the install icon in the address bar.

After the first load, the app works fully offline (in the gym basement too). It opens full-screen like a native app.

---

## How your data and backups work

- **Everything stays on your device.** There is no server and no account. All data is one JSON object:
  `{ schemaVersion, settings, plans, workouts, history }`, saved in the browser's `localStorage`.
- **Uploaded GIFs** are stored in the browser's **IndexedDB**, because localStorage is too small for them. The JSON only stores a reference id.
- **Export data** (Settings) downloads `liftlog-backup-YYYY-MM-DD.json`. Leave *"Include uploaded GIFs"* ticked to embed your uploaded GIFs in the file (this makes the file bigger).
- **Import data** reads a backup file, validates it, shows what it contains and **asks for confirmation before replacing** everything currently in the app.
- **Reset all data** deletes everything (plans, history, the current workout, GIFs, settings) after confirmation, and restores the two sample plans.
- **Export regularly.** Clearing your browser's site data, or uninstalling the home-screen app on some phones, deletes the data. A backup file is your safety net, and it's also how you move to a new phone.
- **Data format versioning:** `schemaVersion` plus the `migrate()` function in `js/store.js` let future versions upgrade old data and old backups automatically.
- If the saved data is ever damaged, the app starts fresh, tells you, and lets you download the damaged data.

---

## How a workout works

1. **Start workout**: pick a plan, or **Create one on the spot** for an ad-hoc workout.
2. **Set up**: for each exercise, choose the number of sets. Rows appear for each set: a name (Warm-up, 1, 2, 3…), reps, and weight in **kg** (in 2.5 kg steps). Values are pre-filled from the last time you did the exercise.
3. **Pick an exercise**: choose whichever machine is free. Done exercises are ticked. Skipped ones can be picked again later.
4. **Run each set**: **Start set** starts the stopwatch. **Done** stops it and starts the **rest countdown**.
5. **Rest is mandatory.** You can only add **+30s** or **+1 min**. **Start next set** / **Next exercise** stay locked until 0:00. Then a chime plays and the phone vibrates. Rest also follows the last set.
6. **Recap**: *"Did you complete the exercise like this?"* Tap **Yes, save**, or **Edit** to enter what you really did (for example, 8 reps instead of 12).
7. **Finish workout**: a summary shows total time, volume and any new personal records. Everything is saved to **History**, where tapping an exercise shows its progress charts.

Timers use timestamps, so they stay correct if the screen locks or you switch apps. The screen is kept awake during a workout where supported. If the page is refreshed or closed, the workout is saved and you're offered to resume it next time.

> Phones pause web pages in the background, so the chime may play when you return to the app rather than at exactly 0:00 if the screen was off. The timer itself is always accurate, and the screen stays on during a workout to avoid this.

---

## Customising

- **Default rest time, sound, vibration, style and mode**: Settings.
- **Colors**: edit the variables in `css/themes.css` (one block per theme).
- **Sample plans**: `samplePlans()` in `js/store.js`.
