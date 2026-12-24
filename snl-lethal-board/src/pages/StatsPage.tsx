import { Label, Page, Sheet } from '../components/ui/kit';
import { gameStore } from '../state/gameStore';

const BADGES = [
  ['Bitten', 'Suffer a Venom Fang Strike'],
  ['Crushed', 'Survive a Serpent Coil'],
  ['Devoured', 'Be swallowed by an Elder Snake'],
  ['Devastator', 'Land a knockback finisher'],
];

export function StatsPage() {
  return (
    <Page>
      <Sheet title="Stats" onBack={() => gameStore.dispatch({ type: 'navigate', screen: 'title' })}>
        <div>
          <Label>Match history</Label>
          <p className="text-sm text-white/65">No battles recorded. Matches are tracked once the board opens.</p>
        </div>
        <div>
          <Label>Kill badges</Label>
          <ul className="grid grid-cols-2 gap-2">
            {BADGES.map(([name, how]) => (
              <li key={name} className="rounded-lg border border-white/10 bg-black/45 p-3 opacity-60">
                <span className="font-display font-extrabold tracking-wider">🔒 {name}</span>
                <span className="block text-xs text-white/60">{how}</span>
              </li>
            ))}
          </ul>
        </div>
      </Sheet>
    </Page>
  );
}
