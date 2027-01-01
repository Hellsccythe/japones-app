// Tauri bridge and small UI helpers shared by every tab.

export const { invoke } = window.__TAURI__.core;
export const { listen } = window.__TAURI__.event;
export const dialog = window.__TAURI__.dialog;

export const $ = (s) => document.querySelector(s);

/** Is a window over the page? The shortcuts of the page wait meanwhile. */
export const windowOpen = () => !!$('.overlay:not(.hidden)');

// AnkiConnect and the VOICEVOX program only exist on the PC.
export const isAndroid = /Android/i.test(navigator.userAgent);

let toastTimer;
/** `actions`: buttons shown after the text, `[{ label, run }]`; clicking one closes the toast. */
export function toast(msg, isError = false, actions = []) {
  const t = $('#toast');
  t.textContent = msg;
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'secondary';
    b.textContent = a.label;
    b.addEventListener('click', () => {
      t.classList.add('hidden');
      a.run();
    });
    t.append(b);
  }
  t.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), actions.length ? 12000 : isError ? 7000 : 3500);
}

/** Runs `fn` with the button disabled; shows errors as a toast. */
/** Runs `fn` with the button spinning; `label` says what is going on meanwhile. */
export async function busy(btn, fn, label) {
  btn.disabled = true;
  btn.classList.add('busy');
  const text = label && btn.querySelector('span:not([data-icon])');
  const before = text?.textContent;
  if (text) text.textContent = label;
  try {
    return await fn();
  } catch (e) {
    toast(String(e), true);
  } finally {
    btn.disabled = false;
    btn.classList.remove('busy');
    if (text) text.textContent = before;
  }
}

export { escapeHtml, gb } from './render.js';


let currentAudio;
export async function play(text, btn) {
  await busy(btn, async () => {
    const b64 = await invoke('speak', { text });
    currentAudio?.pause();
    currentAudio = new Audio('data:audio/wav;base64,' + b64);
    await currentAudio.play();
  });
}

export const stopAudio = () => currentAudio?.pause();

/** Plays a ready audio URL (a file from Anki), stopping any other. */
export function playUrl(url) {
  currentAudio?.pause();
  currentAudio = new Audio(url);
  return currentAudio.play();
}
