import { Platform } from "obsidian";

const THUMB_PX = 24; // visual thumb size used for position math
const HIT_PX = 30; // how far from the thumb center a touch still grabs it

function isTouchDevice(): boolean {
  if (Platform.isMobile) return true;
  try {
    return window.matchMedia?.("(pointer: coarse)").matches ?? false;
  } catch {
    return false;
  }
}

function num(s: string, fallback: number): number {
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Makes a range input safe on touch screens:
 * - the value only changes when the user grabs the thumb and drags it;
 * - taps or swipes on the track are ignored (the list keeps scrolling);
 * - touch gestures on the slider are not passed on to Obsidian
 *   (so dragging does not open the sidebar).
 * Existing `oninput` handlers keep working: they receive normal `input` events.
 */
export function makeTouchSafeSlider(input: HTMLInputElement): void {
  if (!isTouchDevice()) return;
  if (input.dataset.touchSafe === "1") return;
  input.dataset.touchSafe = "1";
  input.addClass("ttrpg-sb-touch-slider");

  let touchActive = false;
  let dragging = false;
  let startX = 0;
  let startVal = 0;
  let restore = input.value;
  let releaseTimer: number | null = null;

  const bounds = () => {
    const min = num(input.min, 0);
    const max = num(input.max, 100);
    return { min, max: max > min ? max : min + 1 };
  };

  // Block value changes coming from the browser's own slider handling
  // (taps on the track) while a touch is in progress and we are not dragging.
  // Capture listeners on the target run before the `oninput` handler.
  input.addEventListener(
    "input",
    (e) => {
      if (touchActive && !dragging) {
        input.value = restore;
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  input.addEventListener(
    "change",
    (e) => {
      if (touchActive && !dragging) e.stopImmediatePropagation();
    },
    true,
  );

  input.addEventListener(
    "touchstart",
    (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length !== 1) return;

      if (releaseTimer !== null) {
        window.clearTimeout(releaseTimer);
        releaseTimer = null;
      }

      const t = e.touches[0];
      const rect = input.getBoundingClientRect();
      const { min, max } = bounds();
      const v = Math.min(max, Math.max(min, num(input.value, min)));
      const ratio = (v - min) / (max - min);
      const cx = rect.left + THUMB_PX / 2 + ratio * Math.max(0, rect.width - THUMB_PX);

      touchActive = true;
      restore = input.value;

      if (Math.abs(t.clientX - cx) <= HIT_PX) {
        dragging = true;
        startX = t.clientX;
        startVal = v;
        input.addClass("is-dragging");
        e.preventDefault(); // no native jump, no scroll, no sidebar
      } else {
        dragging = false; // let the page scroll normally
      }
    },
    { passive: false },
  );

  input.addEventListener(
    "touchmove",
    (e: TouchEvent) => {
      e.stopPropagation();
      if (!dragging) return;
      e.preventDefault();

      const t = e.touches[0];
      if (!t) return;
      const rect = input.getBoundingClientRect();
      const { min, max } = bounds();
      const span = Math.max(1, rect.width - THUMB_PX);

      let v = startVal + ((t.clientX - startX) / span) * (max - min);
      v = Math.min(max, Math.max(min, v));
      const step = num(input.step, 0);
      if (step > 0) v = Math.round((v - min) / step) * step + min;

      const s = String(Number(v.toFixed(4)));
      if (s !== input.value) {
        input.value = s;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },
    { passive: false },
  );

  const end = (e: TouchEvent) => {
    e.stopPropagation();
    const wasDragging = dragging;
    dragging = false;
    input.removeClass("is-dragging");

    if (wasDragging) {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      input.value = restore;
    }

    // Some browsers fire the track "click" value change after touchend.
    releaseTimer = window.setTimeout(() => {
      touchActive = false;
      releaseTimer = null;
    }, 400);
  };

  input.addEventListener("touchend", end);
  input.addEventListener("touchcancel", end);
}
