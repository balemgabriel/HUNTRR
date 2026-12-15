import type { IUniform } from 'three';
import { Vector2 } from 'three';

/**
 * ShaderPass-compatible shader: Color quantization + 4x4 Bayer ordered dithering.
 * Apply after rendering. Combine with a low-resolution render target for pixelation.
 */
export interface RetroShaderDefinition {
  uniforms: Record<string, IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export function createRetroPostProcessShader(): RetroShaderDefinition {
  return {
    uniforms: {
      tDiffuse: { value: null },
      resolution: { value: new Vector2(1, 1) },
      colorLevels: { value: 32.0 }, // levels per channel (lower = harsher quantization)
      ditherStrength: { value: 0.85 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 resolution;
      uniform float colorLevels;
      uniform float ditherStrength;
      varying vec2 vUv;

      // 4x4 Bayer matrix (ordered dithering)
      float bayer4(vec2 pos) {
        int x = int(mod(pos.x, 4.0));
        int y = int(mod(pos.y, 4.0));
        int index = x + y * 4;
        // Matrix values 0..15 normalized to -0.5..0.5
        float m[16];
        m[0]  =  0.0; m[1]  =  8.0; m[2]  =  2.0; m[3]  = 10.0;
        m[4]  = 12.0; m[5]  =  4.0; m[6]  = 14.0; m[7]  =  6.0;
        m[8]  =  3.0; m[9]  = 11.0; m[10] =  1.0; m[11] =  9.0;
        m[12] = 15.0; m[13] =  7.0; m[14] = 13.0; m[15] =  5.0;
        float v = 0.0;
        for (int i = 0; i < 16; i++) {
          if (i == index) { v = m[i]; }
        }
        return (v / 16.0 - 0.5);
      }

      void main() {
        vec4 color = texture2D(tDiffuse, vUv);

        // Subtle vignette for atmosphere
        vec2 centered = vUv - 0.5;
        float vignette = 1.0 - dot(centered, centered) * 0.45;
        color.rgb *= clamp(vignette, 0.0, 1.0);

        // Ordered dithering
        float threshold = bayer4(gl_FragCoord.xy) * ditherStrength;
        float levels = max(colorLevels, 2.0);
        vec3 quantized = floor((color.rgb + threshold / levels) * levels + 0.5) / levels;

        // Slight warm/forest tint to reinforce mood
        quantized.r *= 1.02;
        quantized.g *= 1.01;
        quantized.b *= 0.96;

        gl_FragColor = vec4(clamp(quantized, 0.0, 1.0), color.a);
      }
    `,
  };
}
