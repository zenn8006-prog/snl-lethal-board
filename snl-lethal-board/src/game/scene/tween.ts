/** Animations driven by the render loop, so pause and game speed apply to all of them. */
export class Tweens {
  /** Skip: every step completes on its next frame, so a sequence still ends in the right state. */
  rush = false;
  private items: Array<{ elapsed: number; seconds: number; step: (u: number) => void; done: () => void }> = [];

  run(seconds: number, step: (u: number) => void = () => {}): Promise<void> {
    return new Promise((done) => this.items.push({ elapsed: 0, seconds, step, done }));
  }

  update(dt: number) {
    for (const item of [...this.items]) {
      item.elapsed += this.rush ? item.seconds : dt;
      const u = Math.min(1, item.elapsed / item.seconds);
      item.step(u);
      if (u >= 1) {
        this.items.splice(this.items.indexOf(item), 1);
        item.done();
      }
    }
  }

  /** Drops everything without resolving: the awaiting sequence is abandoned. */
  clear() { this.items = []; this.rush = false; }
}
