import { Choices, Label, Page, Sheet, Slider, Toggle } from '../components/ui/kit';
import type { Quality } from '../game/core/types';
import { gameStore, useGame } from '../state/gameStore';

export function SettingsPage() {
  const settings = useGame((s) => s.settings);
  const set = (patch: Partial<typeof settings>) => gameStore.dispatch({ type: 'settings', patch });
  return (
    <Page>
      <Sheet title="Settings" onBack={() => gameStore.dispatch({ type: 'navigate', screen: 'title' })}>
        <div>
          <Label>Audio</Label>
          <Slider label="Master" value={settings.master} onChange={(master) => set({ master })} />
          <Slider label="Effects" value={settings.sfx} onChange={(sfx) => set({ sfx })} />
          <Slider label="Ambient" value={settings.ambient} onChange={(ambient) => set({ ambient })} />
          <Toggle label="Mute all" on={settings.muted} onChange={(muted) => set({ muted })} />
        </div>
        <div>
          <Label>Graphics quality</Label>
          <Choices<Quality>
            columns={3} value={settings.quality} onChange={(quality) => set({ quality })}
            options={[
              { value: 'ultra', label: 'Ultra', hint: 'Full res, bloom' },
              { value: 'high', label: 'High', hint: 'Bloom, lighter' },
              { value: 'balanced', label: 'Balanced', hint: 'Phones, no bloom' },
            ]}
          />
        </div>
        <Slider label="Camera shake" value={settings.cameraShake} onChange={(cameraShake) => set({ cameraShake })} />
        <div>
          <Label>Controls</Label>
          <ul className="space-y-1 text-sm text-white/70">
            <li><b>Touch:</b> drag to orbit, pinch to zoom, double-tap to reset the camera</li>
            <li><b>Mouse:</b> drag to orbit, wheel to zoom</li>
            <li><b>Space:</b> roll, keep a roll, or skip a kill scene</li>
            <li><b>R:</b> reset camera · <b>M:</b> mute · <b>Esc:</b> pause or go back</li>
          </ul>
        </div>
      </Sheet>
    </Page>
  );
}
