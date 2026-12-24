/** Shared dark-fantasy design system. */
import { motion, useMotionValue, useSpring } from 'framer-motion';
import type { PointerEvent, ReactNode } from 'react';
import { sound } from '../../audio/SoundEngine';

export const spring = { type: 'spring', stiffness: 320, damping: 26 } as const;

interface ForgeButtonProps {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  quiet?: boolean; // use the softer "back" sound
  className?: string;
}

/** Leans toward the pointer and glows where it hovers. */
export function ForgeButton({ children, onClick, primary, quiet, className = '' }: ForgeButtonProps) {
  const x = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 });
  const y = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 });
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    e.currentTarget.style.setProperty('--mx', `${dx}px`);
    e.currentTarget.style.setProperty('--my', `${dy}px`);
    x.set((dx - r.width / 2) * 0.06);
    y.set((dy - r.height / 2) * 0.16);
  };
  return (
    <motion.button
      type="button"
      className={`forge pointer-events-auto min-h-12 px-6 py-3 ${primary ? 'forge-primary' : ''} ${className}`}
      style={{ x, y }}
      whileTap={{ scale: 0.95 }}
      transition={spring}
      onPointerMove={move}
      onPointerLeave={() => { x.set(0); y.set(0); }}
      onPointerEnter={() => sound.play('ui_hover')}
      onClick={() => {
        sound.unlock();
        sound.play(quiet ? 'ui_back' : 'ui_click');
        onClick();
      }}
    >
      <span className="relative">{children}</span>
    </motion.button>
  );
}

/** Full-screen page wrapper. Lets drags fall through to the 3D scene except on controls. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <motion.main
      className="pointer-events-none absolute inset-0"
      initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -16, filter: 'blur(8px)' }}
      transition={{ duration: 0.28 }}
    >
      {children}
    </motion.main>
  );
}

interface SheetProps { title: string; onBack: () => void; children: ReactNode; footer?: ReactNode; top?: string }

export function Sheet({ title, onBack, children, footer, top }: SheetProps) {
  return (
    <section className="sheet flex flex-col p-2 sm:p-4" style={{ ['--sheet-top' as string]: top }}>
      <div className="glass pointer-events-auto flex min-h-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-white/10 px-3 py-2">
          <ForgeButton quiet onClick={onBack} className="!min-h-10 !px-4 !py-1 text-sm">‹ Back</ForgeButton>
          <h1 className="font-display text-base font-extrabold tracking-[0.14em] text-gold uppercase sm:text-xl">{title}</h1>
        </header>
        <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">{children}</div>
        {footer && <footer className="border-t border-white/10 p-3">{footer}</footer>}
      </div>
    </section>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <h2 className="mb-1.5 font-ui text-xs font-bold tracking-[0.3em] text-white/55 uppercase">{children}</h2>;
}

interface Choice<T> { value: T; label: string; hint?: string; accent?: string }

export function Choices<T extends string | number>({ options, value, onChange, columns, disabled }: {
  options: Array<Choice<T>>; value: T; onChange: (v: T) => void; columns: number; disabled?: boolean;
}) {
  return (
    <div role="radiogroup" className={`grid gap-1.5 ${disabled ? 'opacity-35' : ''}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o.value === value;
        const accent = o.accent ?? 'var(--accent)';
        return (
          <motion.button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            whileHover={disabled ? undefined : { y: -2 }}
            whileTap={disabled ? undefined : { scale: 0.96 }}
            transition={spring}
            onPointerEnter={() => !disabled && sound.play('ui_hover')}
            onClick={() => { sound.unlock(); sound.play('ui_click'); onChange(o.value); }}
            className="min-h-11 cursor-pointer rounded-lg border px-2 py-1.5 text-center disabled:cursor-default"
            style={{
              borderColor: on ? accent : 'rgba(255,255,255,0.1)',
              background: on ? `color-mix(in srgb, ${accent} 20%, rgba(10,9,14,0.7))` : 'rgba(10,9,14,0.55)',
              boxShadow: on ? `0 0 18px color-mix(in srgb, ${accent} 45%, transparent)` : 'none',
            }}
          >
            <span className="block font-ui text-sm font-bold tracking-wider uppercase">{o.label}</span>
            {o.hint && <span className="block text-[11px] leading-tight text-white/55">{o.hint}</span>}
          </motion.button>
        );
      })}
    </div>
  );
}

export function Toggle({ label, on, onChange, locked }: { label: string; on: boolean; onChange: (v: boolean) => void; locked?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={locked}
      onClick={() => { sound.unlock(); sound.play('ui_click'); onChange(!on); }}
      className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 font-ui text-sm font-semibold tracking-wider uppercase disabled:cursor-default"
    >
      <span>{label}{locked && <span className="ml-2 text-[10px] text-white/45">locked on</span>}</span>
      <span className="flex h-6 w-11 items-center rounded-full p-0.5" style={{ background: on ? 'var(--accent)' : '#2a2833', justifyContent: on ? 'flex-end' : 'flex-start' }}>
        <motion.span layout transition={spring} className="h-5 w-5 rounded-full bg-white shadow" />
      </span>
    </button>
  );
}

export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block font-ui text-sm font-semibold tracking-wider uppercase">
      <span className="flex justify-between"><span>{label}</span><span className="text-gold">{Math.round(value * 100)}%</span></span>
      <input type="range" min={0} max={100} value={Math.round(value * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} />
    </label>
  );
}
