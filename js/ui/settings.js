/**
 * ui/settings.js — who is using the app, theme, rest times, sound, vibration,
 * GitHub backup of plans and data (export / import / reset).
 */
import * as store from '../store.js';
import { h, fmtClock, isoDate, downloadFile, plural } from '../utils.js';
import { screen, header, body, button, segmented, toggle, sectionTitle, card } from '../components/ui.js';
import { createStepper } from '../components/stepper.js';
import { confirmDialog, alertDialog } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { applyTheme } from '../theme.js';
import { playTestSound, vibrate, vibrationSupported, audioSupported, unlockAudio } from '../audio.js';
import { exportMedia, importMedia, clearGifs, storageEstimate } from '../gifstore.js';
import { navigate } from '../router.js';
import { githubCard } from './githubCard.js';
import { syncProfile } from '../sync.js';

export function render(root) {
  const s = store.get().settings;

  const setTheme = (patch) => {
    store.updateSettings(patch);
    applyTheme(store.get().settings, { animate: true });
  };

  /* ---- rest ---- */
  const rest = createStepper({
    value: s.restSeconds, min: 15, max: 600, step: 15, label: 'Rest between sets',
    format: (v) => fmtClock(v * 1000), unit: 'min',
    onChange: (v) => store.updateSettings({ restSeconds: v }),
  });

  const exerciseRest = createStepper({
    value: s.exerciseRestSeconds, min: 15, max: 900, step: 15, label: 'Rest between exercises',
    format: (v) => fmtClock(v * 1000), unit: 'min',
    onChange: (v) => store.updateSettings({ exerciseRestSeconds: v }),
  });

  /* ---- data ---- */
  const includeMedia = h('input', { type: 'checkbox', id: 'export-media', class: 'checkbox', checked: true });
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' });
  const storageInfo = h('p', { class: 'field__hint' });

  storageEstimate().then((est) => {
    if (!est?.usage) return;
    const mb = (n) => (n / 1024 / 1024).toFixed(1);
    storageInfo.textContent = `Using about ${mb(est.usage)} MB of storage on this device${est.quota ? ` (of ${mb(est.quota)} MB available)` : ''}.`;
  });

  async function doExport() {
    let media = {};
    if (includeMedia.checked) {
      try { media = await exportMedia(store.collectGifIds()); }
      catch { toast('Uploaded GIFs could not be included.', { type: 'error' }); }
    }
    const json = JSON.stringify(store.buildExport(media), null, 2);
    downloadFile(`gymbae-backup-${isoDate()}.json`, json, 'application/json');
    toast('Backup downloaded', { type: 'success' });
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      alertDialog({ title: 'Can’t read this file', message: 'That file isn’t valid JSON. Choose a backup exported from GymBae.' });
      return;
    }
    const res = store.validateImport(parsed);
    if (!res.ok) { alertDialog({ title: 'Invalid backup', message: res.error }); return; }
    const gifCount = Object.keys(res.media).length;
    const ok = await confirmDialog({
      title: 'Replace all data?',
      message: `This backup contains ${plural(res.data.plans.length, 'plan')}, ${plural(res.data.history.length, 'workout')}${gifCount ? ` and ${plural(gifCount, 'GIF')}` : ''}. It will REPLACE everything currently in the app. This can’t be undone — export a backup first if unsure.`,
      confirmLabel: 'Replace my data', danger: true,
    });
    if (!ok) return;
    if (gifCount) {
      try { await importMedia(res.media); }
      catch { toast('Some GIFs could not be restored.', { type: 'error' }); }
    }
    store.replaceAll(res.data);
    applyTheme(res.data.settings, { animate: true });
    toast('Backup restored', { type: 'success' });
    navigate('/settings');
  });

  async function doReset() {
    const ok = await confirmDialog({
      title: 'Reset all data?',
      message: 'This deletes ALL plans, history, the current workout, uploaded GIFs and settings, and restores the sample plans. This can’t be undone.',
      confirmLabel: 'Delete everything', danger: true,
    });
    if (!ok) return;
    try { await clearGifs(); } catch { /* IndexedDB unavailable — nothing stored */ }
    store.resetAll();
    applyTheme(store.get().settings, { animate: true });
    toast('All data was reset', { type: 'success' });
    navigate('/');
  }

  root.append(screen('',
    header({ title: 'Settings' }),
    body(
      sectionTitle('Who’s training'),
      card({ class: 'settings-card' },
        segmented({
          legend: 'Profile', name: 'profile', value: s.profile || 'ness',
          options: [{ value: 'ness', label: 'Ness', icon: 'heart' }, { value: 'oussama', label: 'Oussama', icon: 'bolt' }],
          onChange: async (who) => {
            store.setProfile(who);
            // each person gets their own default theme when switching
            setTheme({ style: who === 'ness' ? 'girl' : 'bro', mode: 'dark' });
            await syncProfile(who);
            toast(`Hi ${store.PROFILE_LABEL[who]}!`, { type: 'success' });
            navigate('/settings');
          },
        }),
        h('p', { class: 'field__hint' }, 'Plans are shown per person. Switching changes the theme to that person’s default.')),

      sectionTitle('Look'),
      card({ class: 'settings-card' },
        segmented({
          legend: 'Style', name: 'style', value: s.style,
          options: [{ value: 'girl', label: 'Girl', icon: 'heart' }, { value: 'bro', label: 'Bro', icon: 'bolt' }],
          onChange: (v) => setTheme({ style: v, onboarded: true }),
        }),
        segmented({
          legend: 'Mode', name: 'mode', value: s.mode,
          options: [{ value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'auto', label: 'Auto', icon: 'auto' }],
          onChange: (v) => setTheme({ mode: v }),
        }),
        h('p', { class: 'field__hint' }, 'Auto follows your phone’s light/dark setting.')),

      sectionTitle('Workout'),
      card({ class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', null,
            h('span', { class: 'setting-row__label', id: 'rest-label' }, 'Rest between sets'),
            h('span', { class: 'field__hint' }, 'Rest can’t be skipped — only extended.')),
          rest.el),
        h('div', { class: 'setting-row' },
          h('div', null,
            h('span', { class: 'setting-row__label' }, 'Rest between exercises'),
            h('span', { class: 'field__hint' }, 'After the last set of an exercise, before the next one.')),
          exerciseRest.el),
        toggle({
          label: 'Sound', description: audioSupported() ? 'Chime when rest is over' : 'Not supported in this browser',
          checked: s.sound, ic: 'volume', onChange: (v) => store.updateSettings({ sound: v }),
        }),
        button({ label: 'Test sound', icon: 'volume', variant: 'secondary', size: 'sm', onClick: () => { unlockAudio(); playTestSound(); } }),
        toggle({
          label: 'Vibration', description: vibrationSupported() ? 'Buzz when rest is over' : 'Not supported on this device',
          checked: s.vibration, ic: 'vibrate', onChange: (v) => { store.updateSettings({ vibration: v }); if (v) vibrate(200); },
        })),

      sectionTitle('GitHub backup of plans'),
      githubCard(),

      sectionTitle('Your data'),
      card({ class: 'settings-card' },
        h('p', { class: 'muted' }, 'Everything is stored only on this device. Export a backup regularly — and before clearing your browser data.'),
        button({ label: 'Export data', icon: 'download', variant: 'secondary', block: true, onClick: doExport }),
        h('label', { class: 'check-row', for: 'export-media' }, includeMedia, h('span', null, 'Include uploaded GIFs in the backup')),
        button({ label: 'Import data', icon: 'upload', variant: 'secondary', block: true, onClick: () => fileInput.click() }),
        fileInput,
        button({ label: 'Reset all data', icon: 'reset', variant: 'ghost', block: true, onClick: doReset, cls: 'btn--danger-text' }),
        storageInfo),

      h('p', { class: 'about muted' }, `GymBae · data format v${store.SCHEMA_VERSION} · works offline`))));
}
