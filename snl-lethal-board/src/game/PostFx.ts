/** Drives the fullscreen impact pass. Timed in real seconds, so it keeps fading during hitstop. */
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { POST } from './vfx/shaders';

export class PostFx {
  readonly pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, uCA: { value: 0 }, uDim: { value: 0 }, uFlash: { value: 0 },
      uBlack: { value: 0 }, uVignette: { value: 0.1 },
    },
    vertexShader: POST.vertex,
    fragmentShader: POST.fragment,
  });
  private dimGoal = 0;
  private blackGoal = 0;
  private flashFrames = 0;

  dim(amount: number) { this.dimGoal = amount; }
  blackout(amount: number) { this.blackGoal = amount; }
  pulse(strength = 1) { this.pass.uniforms.uCA.value = strength; }
  flash(strength = 0.85) {
    this.pass.uniforms.uFlash.value = strength;
    this.flashFrames = 2; // hold the white frame before it fades
  }

  update(dt: number) {
    const u = this.pass.uniforms;
    const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate));
    u.uDim.value = ease(u.uDim.value, this.dimGoal, 7);
    u.uBlack.value = ease(u.uBlack.value, this.blackGoal, 18);
    u.uCA.value = ease(u.uCA.value, 0, 6);
    u.uVignette.value = ease(u.uVignette.value, this.dimGoal ? 0.45 : 0.1, 5);
    if (this.flashFrames > 0) this.flashFrames--;
    else u.uFlash.value = ease(u.uFlash.value, 0, 22);
  }

  reset() {
    this.dimGoal = this.blackGoal = this.flashFrames = 0;
    const u = this.pass.uniforms;
    u.uDim.value = u.uBlack.value = u.uFlash.value = u.uCA.value = 0;
  }
}
