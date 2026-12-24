import { Choices, ForgeButton, Label, Page, Sheet, Toggle } from '../components/ui/kit';
import { THEMES, THEME_ORDER } from '../game/core/themes';
import type { GameMode, KillSceneMode, PlayStyle } from '../game/core/types';
import { gameStore, useGame } from '../state/gameStore';

export function SetupPage() {
  const config = useGame((s) => s.config);
  const players = useGame((s) => s.players);
  const { dispatch } = gameStore;
  const demo = config.mode === 'demo';
  const vsBots = demo || config.playStyle === 'vsComputer';

  return (
    <Page>
      <Sheet
        title="Mode & Arena"
        onBack={() => dispatch({ type: 'navigate', screen: 'title' })}
        footer={
          <ForgeButton primary className="w-full !px-2 text-sm !tracking-[0.12em]" onClick={() => dispatch({ type: 'navigate', screen: 'heroes' })}>
            Choose champions · {players.length} players
          </ForgeButton>
        }
      >
        <div>
          <Label>Mode</Label>
          <Choices<GameMode>
            columns={2} value={config.mode} onChange={(mode) => dispatch({ type: 'configure', patch: { mode } })}
            options={[
              { value: 'classic', label: 'Classic Lethal', hint: '100 tiles' },
              { value: 'quick', label: 'Quick Duel', hint: '50 tiles' },
              { value: 'chaos', label: 'Chaos Traps', hint: '100 tiles, traps armed' },
              { value: 'demo', label: 'Watch / Demo', hint: 'AI against AI' },
            ]}
          />
        </div>
        <div>
          <Label>Play style</Label>
          <Choices<PlayStyle>
            columns={3} disabled={demo} value={config.playStyle}
            onChange={(playStyle) => dispatch({ type: 'configure', patch: { playStyle } })}
            options={[
              { value: 'vsComputer', label: 'Vs AI', hint: '1–3 bots' },
              { value: 'passAndPlay', label: 'One phone', hint: 'Pass & play' },
              { value: 'hotseat', label: 'PC Hotseat', hint: '2–4 players' },
            ]}
          />
        </div>
        <div>
          <Label>{vsBots ? (demo ? 'AI fighters' : 'AI opponents') : 'Players'}</Label>
          {vsBots ? (
            <Choices
              columns={3} value={config.botCount}
              onChange={(botCount) => dispatch({ type: 'configure', patch: { botCount } })}
              options={[1, 2, 3].map((n) => ({ value: n, label: String(demo ? n + 1 : n) }))}
            />
          ) : (
            <Choices
              columns={3} value={config.humanCount}
              onChange={(humanCount) => dispatch({ type: 'configure', patch: { humanCount } })}
              options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
            />
          )}
          {vsBots && <p className="mt-1 text-xs text-white/50">Pick each bot’s personality on the champion screen.</p>}
        </div>
        <div>
          <Label>Board theme</Label>
          <Choices
            columns={2} value={config.theme}
            onChange={(theme) => dispatch({ type: 'configure', patch: { theme } })}
            options={THEME_ORDER.map((id) => ({ value: id, label: THEMES[id].name, hint: THEMES[id].blurb, accent: THEMES[id].accent }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Rules</Label>
          <Toggle label="Knockback kill" on={config.rules.knockback} onChange={(knockback) => dispatch({ type: 'rules', patch: { knockback } })} />
          <Toggle label="Trap tiles" on={config.rules.trapTiles} locked={config.mode === 'chaos'} onChange={(trapTiles) => dispatch({ type: 'rules', patch: { trapTiles } })} />
          <Toggle label="Fate rerolls · 3 each" on={config.rules.rerolls} onChange={(rerolls) => dispatch({ type: 'rules', patch: { rerolls } })} />
          <Toggle label="Hitstop slow-mo" on={config.rules.hitstop} onChange={(hitstop) => dispatch({ type: 'rules', patch: { hitstop } })} />
          <Label>Kill scenes &amp; finishers</Label>
          <Choices<KillSceneMode>
            columns={3} value={config.rules.killScenes}
            onChange={(killScenes) => dispatch({ type: 'rules', patch: { killScenes } })}
            options={[{ value: 'cinematic', label: 'Cinematic' }, { value: 'fast', label: 'Fast' }, { value: 'off', label: 'Off' }]}
          />
        </div>
      </Sheet>
    </Page>
  );
}
