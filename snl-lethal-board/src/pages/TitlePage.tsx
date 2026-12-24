import { motion } from 'framer-motion';
import { ForgeButton, Page, spring } from '../components/ui/kit';
import type { Screen } from '../game/core/types';
import { gameStore } from '../state/gameStore';

const MENU: Array<{ label: string; screen: Screen }> = [
  { label: 'Heroes', screen: 'heroes' },
  { label: 'Arena & Rules', screen: 'setup' },
  { label: 'Stats', screen: 'stats' },
  { label: 'Settings', screen: 'settings' },
];

export function TitlePage() {
  const go = (screen: Screen) => gameStore.dispatch({ type: 'navigate', screen });
  return (
    <Page>
      <div className="title-layout">
        <motion.div initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.1 }} className="text-center">
          <p className="font-ui text-xs font-bold tracking-[0.6em] text-white/70 uppercase sm:text-sm">Snakes &amp; Ladders</p>
          <h1 className="metal-text text-[clamp(3rem,min(13vw,15vh),7rem)] leading-none">SNL</h1>
          <h2 className="metal-text text-[clamp(1.6rem,min(7.5vw,7vh),3.4rem)] leading-tight tracking-[0.08em] whitespace-nowrap">LETHAL BOARD</h2>
          <p className="font-ui text-xs tracking-[0.35em] text-white/55 uppercase">Dark Fantasy Edition</p>
        </motion.div>
        <motion.nav
          className="grid w-[min(20rem,86vw)] grid-cols-2 gap-2"
          initial="hidden" animate="shown"
          variants={{ shown: { transition: { staggerChildren: 0.06, delayChildren: 0.2 } } }}
        >
          {[{ label: 'Play', screen: 'setup' as Screen }, ...MENU].map((item, i) => (
            <motion.div
              key={item.label}
              className={`grid ${i === 0 ? 'col-span-2' : ''}`}
              variants={{ hidden: { opacity: 0, x: -30 }, shown: { opacity: 1, x: 0 } }}
              transition={spring}
            >
              <ForgeButton primary={i === 0} onClick={() => go(item.screen)} className={i === 0 ? '!min-h-14 text-2xl' : '!px-2 text-sm'}>
                {item.label}
              </ForgeButton>
            </motion.div>
          ))}
        </motion.nav>
      </div>
    </Page>
  );
}
