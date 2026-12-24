/** Raw GLSL for every custom effect. Kept free of imports so it can be compiled and tested alone. */
export const NOISE = /* glsl */ `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** Tone mapping and colour space so shaders match lit materials with or without post-processing. */
export const OUTPUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

export const VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewDir;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

/** Shared header for one-shot effects: uLife runs 0..1. */
const HEAD = /* glsl */ `
uniform float uTime, uLife, uSeed; uniform vec3 uColor;
varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewDir;
${NOISE}
`;

const frag = (body: string) => `${HEAD}\nvoid main(){\n${body}\n${OUTPUT}\n}`;

export const EFFECT_SHADERS = {
  /** uv.x across the ribbon, uv.y along it: SDF glow core, fBm edge flicker, exposure spike. */
  lightning: frag(/* glsl */ `
    float wobble = (fbm(vec2(vUv.y*14.0 + uSeed, uTime*11.0)) - 0.5) * 0.5;
    float d = abs(vUv.x - 0.5 + wobble*0.35);
    float core = smoothstep(0.07, 0.0, d);
    float glow = 0.035 / (d*d*9.0 + 0.04) * smoothstep(0.5, 0.25, d);
    float spike = 1.0 + 3.0*smoothstep(0.25, 0.0, uLife);
    float a = clamp(core + glow*0.45, 0.0, 1.0) * (1.0 - smoothstep(0.55, 1.0, uLife));
    gl_FragColor = vec4((uColor*2.2 + vec3(core*3.0)) * spike, a);`),

  /** Billboard fire plume: white core, orange body, smoke as it ages. */
  plume: frag(/* glsl */ `
    float n = fbm(vec2(vUv.x*3.5 + uSeed, vUv.y*3.0 - uTime*2.6));
    vec2 p = vUv - vec2(0.5, 0.42); p.x *= 1.0 + vUv.y*0.9;
    float body = smoothstep(0.5, 0.08, length(p) + (n - 0.5)*0.55);
    float heat = body * (1.0 - uLife) * (1.25 - vUv.y);
    vec3 col = mix(vec3(0.06,0.04,0.035), uColor, smoothstep(0.02, 0.35, heat));
    col = mix(col, vec3(1.0,0.93,0.72), smoothstep(0.5, 0.85, heat));
    float a = body * smoothstep(0.25, 0.6, n + 0.25 - uLife*0.3) * (1.0 - smoothstep(0.6, 1.0, uLife));
    gl_FragColor = vec4(col * (0.7 + heat*3.0), a);`),

  /** Fresnel shell for shockwaves and the fire dome. */
  shock: frag(/* glsl */ `
    float fres = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.2);
    float n = fbm(vec2(vUv.x*18.0 + uSeed, vUv.y*9.0 - uTime*2.0));
    float a = (fres*(0.6 + n) + smoothstep(0.62, 0.85, n)*0.35) * (1.0 - uLife);
    gl_FragColor = vec4(uColor * (1.4 + fres*1.8), clamp(a, 0.0, 1.0));`),

  /** Swirling toxic or shadow fog puff. */
  fog: frag(/* glsl */ `
    vec2 p = vUv - 0.5; float r = length(p);
    float ang = atan(p.y, p.x) + (0.5 - r)*5.0 + uTime*1.2;
    float n = fbm(vec2(cos(ang), sin(ang))*r*7.0 + uSeed + uTime*0.4);
    float a = smoothstep(0.5, 0.1, r) * smoothstep(0.3, 0.75, n) * (1.0 - uLife) * smoothstep(0.0, 0.15, uLife);
    gl_FragColor = vec4(mix(uColor*0.25, uColor*1.3, n), a);`),

  /** Blade trail: uv.x along the arc, uv.y across. Reveals then dissolves. */
  slash: frag(/* glsl */ `
    float head = smoothstep(0.0, 0.3, uLife) * 1.15;
    float shown = smoothstep(head, head - 0.12, vUv.x);
    float edge = pow(sin(vUv.y*3.14159), 2.0);
    float n = fbm(vec2(vUv.x*7.0 - uTime*3.0 + uSeed, vUv.y*3.0));
    float hot = smoothstep(0.75, 1.0, vUv.y) * (1.0 - smoothstep(1.0, 0.93, vUv.y)*0.3);
    float a = shown * (edge*0.7 + hot) * smoothstep(uLife - 0.45, uLife + 0.15, n + 0.1) * sin(vUv.x*3.14159);
    gl_FragColor = vec4(uColor * (1.2 + hot*3.0), clamp(a, 0.0, 1.0));`),

  /** Ladder ascend column with rising streaks. */
  beam: frag(/* glsl */ `
    float streak = fbm(vec2(vUv.x*40.0 + uSeed, vUv.y*3.0 - uTime*4.0));
    float fres = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.5);
    float a = (fres*0.35 + smoothstep(0.55, 0.8, streak)*0.8) * (1.0 - vUv.y) * sin(uLife*3.14159);
    gl_FragColor = vec4(uColor*2.0, clamp(a, 0.0, 1.0));`),
} as const;

export type EffectKind = keyof typeof EFFECT_SHADERS;

/** Fullscreen impact grade: chromatic pulse, scene dim, vignette, white flash and blackout. */
export const POST = {
  vertex: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragment: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uCA, uDim, uFlash, uBlack, uVignette; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      vec2 off = d * uCA * 0.035;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float r = length(d);
      col *= 1.0 - uDim * smoothstep(0.1, 0.55, r);
      col *= 1.0 - uVignette * smoothstep(0.25, 0.75, r);
      col = mix(col, vec3(4.0), uFlash);
      col *= 1.0 - uBlack;
      gl_FragColor = vec4(col, 1.0);
    }`,
};
