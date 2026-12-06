/**
 * ui/githubCard.js — "GitHub backup" card for the Settings screen.
 * Connects this device to the repo so saved plans are committed automatically.
 * The token is kept only on this device (see js/sync.js).
 */
import * as store from '../store.js';
import * as sync from '../sync.js';
import { h, fmtTime } from '../utils.js';
import { card, button, field } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/modal.js';

const STATE_ICON = { ok: 'check', error: 'alert', syncing: 'reset', pending: 'timer', local: 'info', idle: 'info' };

export function githubCard() {
  const cfg = sync.getConfig();
  const guess = sync.guessRepo();
  const profile = () => store.get().settings.profile;

  const owner = h('input', { id: 'gh-owner', class: 'input', type: 'text', autocapitalize: 'off', spellcheck: 'false', value: cfg?.owner || guess.owner, placeholder: 'your-github-username' });
  const repo = h('input', { id: 'gh-repo', class: 'input', type: 'text', autocapitalize: 'off', spellcheck: 'false', value: cfg?.repo || guess.repo, placeholder: 'gymbae' });
  const branch = h('input', { id: 'gh-branch', class: 'input', type: 'text', autocapitalize: 'off', spellcheck: 'false', value: cfg?.branch || 'main' });
  const token = h('input', { id: 'gh-token', class: 'input', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: cfg?.token || '', placeholder: 'github_pat_…' });

  const statusEl = h('p', { class: 'sync-status', role: 'status' });
  function renderStatus(st = sync.getStatus()) {
    const connected = !!sync.getConfig();
    let text = st.message;
    let state = st.state;
    if (!text) {
      text = connected ? 'Connected to GitHub.' : 'Not connected. Plans are saved on this device only.';
      state = connected ? 'ok' : 'local';
    }
    statusEl.className = `sync-status sync-status--${state}`;
    statusEl.replaceChildren(icon(STATE_ICON[state] || 'info'), h('span', null, text, st.at && st.message ? ` (${fmtTime(st.at)})` : ''));
  }
  renderStatus();
  const off = sync.onStatus(renderStatus);
  // Stop listening once this screen is replaced.
  new MutationObserver((_, obs) => { if (!statusEl.isConnected) { off(); obs.disconnect(); } })
    .observe(document.getElementById('app'), { childList: true, subtree: true });

  function read() {
    return { owner: owner.value, repo: repo.value, branch: branch.value, token: token.value };
  }

  async function saveAndTest(e) {
    const c = read();
    if (!c.owner.trim() || !c.repo.trim() || !c.token.trim()) { toast('Fill in owner, repository and token.', { type: 'error' }); return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    const res = await sync.testConnection({ ...c, owner: c.owner.trim(), repo: c.repo.trim(), token: c.token.trim() });
    btn.disabled = false;
    if (!res.ok) { toast(res.message, { type: 'error', duration: 8000 }); return; }
    sync.saveConfig(c);
    toast('GitHub connected', { type: 'success' });
    await syncNow();
  }

  async function syncNow() {
    const p = profile();
    if (!p) return;
    if (!sync.getConfig()) { toast('Connect GitHub first.', { type: 'error' }); return; }
    // Push this person's current plans, then pull to make sure we match GitHub.
    const res = await sync.pushNow(p);
    if (res.ok) toast('Plans saved to GitHub', { type: 'success' });
    else if (res.message !== 'offline') toast(res.message, { type: 'error', duration: 8000 });
  }

  async function disconnect() {
    const ok = await confirmDialog({
      title: 'Disconnect GitHub?',
      message: 'The token is removed from this device. Your plans stay here and in the repository, but new changes are no longer saved to GitHub.',
      confirmLabel: 'Disconnect', danger: true,
    });
    if (!ok) return;
    sync.clearConfig();
    token.value = '';
    renderStatus();
    toast('GitHub disconnected', { type: 'success' });
  }

  return card({ class: 'settings-card' },
    h('p', { class: 'muted' }, 'Every time you save or delete a plan it is committed to your repository, so it is still there on a new phone or after clearing the browser. The token is stored only on this device.'),
    statusEl,
    field('GitHub username (owner)', owner, { forId: 'gh-owner' }),
    field('Repository name', repo, { forId: 'gh-repo' }),
    field('Branch', branch, { forId: 'gh-branch' }),
    field('Access token', token, { forId: 'gh-token', hint: 'Fine-grained token for this repository only, with “Contents: Read and write”. See the README.' }),
    button({ label: 'Save & test connection', icon: 'check', variant: 'primary', block: true, onClick: saveAndTest }),
    button({ label: 'Save my plans to GitHub now', icon: 'upload', variant: 'secondary', block: true, onClick: syncNow }),
    button({ label: 'Disconnect', icon: 'x', variant: 'ghost', block: true, onClick: disconnect, cls: 'btn--danger-text' }));
}
