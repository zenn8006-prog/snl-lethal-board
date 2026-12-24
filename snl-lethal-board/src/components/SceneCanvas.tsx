import { useEffect, useRef, useState, type RefObject } from 'react';
import { SceneManager } from '../game/SceneManager';
import { gameStore } from '../state/gameStore';

/** Mounts the Three.js scene once and feeds it store updates. React never re-renders it. */
export function SceneCanvas({ sceneRef }: { sceneRef: RefObject<SceneManager | null> }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let manager: SceneManager | null = null;
    let unsubscribe = () => {};
    let cancelled = false;
    // Wait for Cinzel so the carved tile numbers are drawn in the right font.
    const fonts = Promise.race([document.fonts.load('800 40px Cinzel'), new Promise((r) => setTimeout(r, 1200))]);
    void fonts.catch(() => {}).then(() => {
      if (cancelled || !host.current) return;
      try {
        manager = new SceneManager(host.current, gameStore.getState());
        sceneRef.current = manager;
        unsubscribe = gameStore.subscribe(() => manager!.sync(gameStore.getState()));
      } catch (err) {
        console.error('3D scene failed to start', err);
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
      manager?.dispose();
      sceneRef.current = null;
    };
  }, [sceneRef]);

  return (
    <div ref={host} className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 80%, #3a1408, #08070c 65%)' }}>
      {failed && <p className="absolute bottom-2 w-full text-center text-xs text-white/50">3D is unavailable on this device (WebGL could not start).</p>}
    </div>
  );
}
