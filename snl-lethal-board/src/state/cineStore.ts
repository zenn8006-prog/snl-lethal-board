/** Presentation-only state for cinematics. Deliberately outside the serializable game state. */
import { useSyncExternalStore } from 'react';

export interface Cine {
  playing: boolean; // a scene that can be skipped is running
  letterbox: boolean;
  callout: { id: number; text: string; color: string } | null;
}

const idle: Cine = { playing: false, letterbox: false, callout: null };
let state = idle;
let calloutId = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<Cine>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const cineStore = {
  begin: (letterbox: boolean) => set({ playing: true, letterbox, callout: null }),
  callout: (text: string, color: string) => set({ callout: { id: ++calloutId, text, color } }),
  /** The callout outlives the scene and clears itself through its CSS animation. */
  end: () => set({ playing: false, letterbox: false }),
  reset: () => set(idle),
};

export function useCine() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
}
