import { useEffect, useState } from 'react';

/** A setting kept between visits (localStorage). */
export function usePref<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`otv:${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`otv:${key}`, JSON.stringify(value));
    } catch {
      /* private mode */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

export function readPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`otv:${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: unknown) {
  try {
    localStorage.setItem(`otv:${key}`, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}
