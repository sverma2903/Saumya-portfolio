/**
 * hero/floor-shadow.ts · v2 WP1 (SPEC-V2 §3.3). The floor's shadow: a contact-hardening (PCSS) shadow, ported from the
 * MONOLITH prototype, so it is sharp where the slab meets the page and soft where it runs away from it.
 *   1. a depth-only pass of the casters from the sun into a 1024² DepthTexture (orthographic, ±5.4);
 *   2. blocker search: 20 Vogel taps, turned per pixel by interleaved-gradient noise, within the largest penumbra;
 *   3. penumbra = (receiver − blocker depth) · tan(sun radius 0.085), at most 1.8 units;
 *   4. PCF: a Vogel disk of uSamples taps (16 while moving, 48 on the settle frame);
 *   5. the further the shadow runs, the lighter it gets, down to nothing over uFadeLen units (11; 8 stacked), so it
 *      never reaches the edge of its stage;
 *   6. footprint AO: exp(−6·d) · 0.42 from the slab's rounded-rect footprint, in slab space;
 *   7. premultiplied warm umber (#5A2A14) at alpha 1 − (1 − 0.34 · shadow)(1 − ao), on a 260² plane at y = 0.
 */
import { Color, Matrix4, ShaderMaterial, Vector2, type DepthTexture } from 'three';

export const PCF_MOVING = 16;
export const PCF_SETTLED = 48;

export function makeFloorMaterial(depth: DepthTexture): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uDepth: { value: depth },
      uLightVP: { value: new Matrix4() },
      uDepthRange: { value: 1 },
      uFrustumW: { value: 1 },
      uTanSun: { value: 0.085 },
      uMaxPen: { value: 1.8 },
      uColor: { value: new Color('#5A2A14') },
      uOpacity: { value: 0.34 },
      uSlabInv: { value: new Matrix4() },
      uHalf: { value: new Vector2(2.6, 0.5) },
      uAO: { value: 0.42 },
      uSamples: { value: PCF_MOVING },
      uFadeLen: { value: 11 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uDepth; uniform mat4 uLightVP; uniform float uDepthRange; uniform float uFrustumW;
      uniform float uTanSun; uniform float uMaxPen; uniform vec3 uColor; uniform float uOpacity;
      uniform mat4 uSlabInv; uniform vec2 uHalf; uniform float uAO; uniform int uSamples; uniform float uFadeLen;
      varying vec3 vW;
      float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      vec2 vogel(int i, int n, float phi) {
        float r = sqrt((float(i) + 0.5) / float(n));
        float t = float(i) * 2.39996323 + phi;
        return vec2(cos(t), sin(t)) * r;
      }
      void main() {
        float shadow = 0.0;
        vec4 lp = uLightVP * vec4(vW, 1.0);
        vec3 sc = lp.xyz / lp.w * 0.5 + 0.5;
        if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0) {
          float phi = ign(gl_FragCoord.xy) * 6.2831853;
          float zR = sc.z;
          float searchUV = uMaxPen / uFrustumW;
          float sumB = 0.0, nB = 0.0;
          for (int i = 0; i < 20; i++) {
            float d = texture(uDepth, sc.xy + vogel(i, 20, phi) * searchUV).r;
            if (d < zR - 0.0004) { sumB += d; nB += 1.0; }
          }
          if (nB > 0.0) {
            float dist = (zR - sumB / nB) * uDepthRange;
            float pen = clamp(dist * uTanSun, 0.012, uMaxPen) / uFrustumW;
            float occ = 0.0;
            for (int i = 0; i < ${PCF_SETTLED}; i++) {
              if (i >= uSamples) break;
              float d = texture(uDepth, sc.xy + vogel(i, uSamples, phi + 1.7) * pen).r;
              occ += step(d, zR - 0.0004);
            }
            shadow = occ / float(uSamples);
            shadow *= mix(1.0, 0.0, clamp(dist / uFadeLen, 0.0, 1.0));
          }
        }
        vec3 s = (uSlabInv * vec4(vW, 1.0)).xyz;
        vec2 q = abs(s.xz) - uHalf;
        float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        float ao = exp(-max(sd, 0.0) * 6.0) * uAO;
        float a = 1.0 - (1.0 - shadow * uOpacity) * (1.0 - ao);
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
}
