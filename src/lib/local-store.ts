"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * One small store over localStorage, read with useSyncExternalStore.
 *
 * - The server and the first browser render both see `null`, so pages can render on the server
 *   with no hydration mismatch. The saved value arrives in the next render.
 * - Writes happen in event handlers, never in effects.
 * - If the phone blocks storage, values stay in memory and `write` returns false, so the
 *   screen can say "not saved on phone" in place of a false promise.
 */

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const memory = new Map<string, string | null>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  let value: string | null = null;
  try {
    value = storage()?.getItem(key) ?? null;
  } catch {
    value = null;
  }
  memory.set(key, value);
  return value;
}

/** Saves a value (null removes it) and tells every reader. Returns false when the phone did not keep it. */
export function writeRaw(key: string, value: string | null): boolean {
  memory.set(key, value);
  let saved = false;
  try {
    const store = storage();
    if (store) {
      if (value === null) store.removeItem(key);
      else store.setItem(key, value);
      saved = true;
    }
  } catch {
    saved = false;
  }
  listeners.get(key)?.forEach((listener) => listener());
  return saved;
}

export function readJson<T>(key: string): T | null {
  const raw = readRaw(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const writeJson = (key: string, value: unknown) => writeRaw(key, value === null ? null : JSON.stringify(value));

/** All saved keys that start with `prefix`, from storage and from memory. */
export function keysWithPrefix(prefix: string): string[] {
  const keys = new Set<string>();
  try {
    const store = storage();
    if (store) for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key?.startsWith(prefix)) keys.add(key);
    }
  } catch {
    // Memory still has the keys of this page.
  }
  for (const [key, value] of memory) if (key.startsWith(prefix) && value !== null) keys.add(key);
  return [...keys].filter((key) => readRaw(key) !== null).sort();
}

function subscribe(key: string, listener: Listener) {
  const set = listeners.get(key) ?? new Set<Listener>();
  listeners.set(key, set);
  set.add(listener);
  // Another tab changed the value: forget the copy in memory and read again.
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      memory.delete(key);
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const serverSnapshot = () => null;

/** The saved JSON value for `key` (null on the server and in the first render), and a setter. */
export function useStoredJson<T>(key: string): [T | null, (next: T | null) => boolean] {
  const subscribeKey = useCallback((listener: Listener) => subscribe(key, listener), [key]);
  const raw = useSyncExternalStore(subscribeKey, () => readRaw(key), serverSnapshot);
  const value = useMemo(() => {
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }, [raw]);
  const set = useCallback((next: T | null) => writeJson(key, next), [key]);
  return [value, set];
}

/** For tests: forget the memory copy. */
export function resetMemoryForTests() {
  memory.clear();
  listeners.clear();
}
