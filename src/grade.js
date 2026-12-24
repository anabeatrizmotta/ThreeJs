// Acabamento sombrio: cores frias e apagadas, vinheta e um leve grão de filme.
export const gradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, 0.55) * vec3(0.9, 0.97, 1.05);
      color *= 1.0 - 0.75 * smoothstep(0.25, 0.8, length(vUv - 0.5));
      float grain = fract(sin(dot(gl_FragCoord.xy + fract(time) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      color += (grain - 0.5) * 0.025;
      gl_FragColor = vec4(color, 1.0);
    }
  `,
};
