// 入門: what the learner said they already play, and the lessons done - on
// this phone only.

import type { Background } from "./coach";

const KEY = "mjwaits.learn";

export interface LearnProgress {
  bg: Background | null;
  done: string[];
}

const BGS: Background[] = ["new", "hk", "hktw", "both"];

export function loadLearn(): LearnProgress {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<LearnProgress> | null;
    return {
      bg: raw && BGS.includes(raw.bg as Background) ? (raw.bg as Background) : null,
      done: Array.isArray(raw?.done) ? raw.done.filter((x): x is string => typeof x === "string") : [],
    };
  } catch {
    return { bg: null, done: [] };
  }
}

export function saveLearn(p: LearnProgress) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private mode / full: just this visit.
  }
}

export function markDone(id: string): LearnProgress {
  const p = loadLearn();
  const next = { ...p, done: p.done.includes(id) ? p.done : [...p.done, id] };
  saveLearn(next);
  return next;
}
