/* ============================================================
   NEON BREAKOUT — obróbka obrazu (WebGL2) i automatyczna jakość
   Gra rysuje na #game w Canvas 2D, a ten plik bierze gotową klatkę
   jako teksturę i pokazuje ją na #fx: bloom, winieta, ekran CRT,
   fale uderzeniowe. Bez WebGL2 #fx znika i widać zwykłe #game.
   ============================================================ */
const NeonFX = (() => {
  'use strict';

  // ---------- Automatyczna jakość ----------
  const LEVELS = [
    { res: 1, post: true },
    { res: 0.7, post: true },
    { res: 0.6, post: false }
  ];
  const WINDOW = 90;   // klatek na jeden pomiar
  const SLOW_MS = 22;  // średnio wolniej niż ok. 45 kl./s

  function createQuality(apply) {
    let level = 0, sum = 0, n = 0, settling = false, locked = false, startAvg = 0;
    const set = (l) => { level = l; settling = true; apply(LEVELS[l], l); };
    return {
      get level() { return level; },
      sample(ms) {
        if (locked || ms > 250) return; // karta w tle albo zacięcie systemu
        sum += ms;
        if (++n < WINDOW) return;
        const avg = sum / n; sum = n = 0;
        if (settling) { settling = false; return; } // pierwszy pomiar po zmianie jest zaburzony
        if (avg <= SLOW_MS) return;
        if (level === 0) startAvg = avg;
        if (level < LEVELS.length - 1) { set(level + 1); return; }
        // Najniższy poziom nic nie dał: to limit odświeżania (np. oszczędzanie
        // baterii, 30 kl./s), a nie brak mocy. Wracamy do pełnej jakości.
        if (avg > startAvg * 0.9) { locked = true; set(0); }
      }
    };
  }

  // ---------- Shadery ----------
  const VERT = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const BRIGHT = `#version 300 es
precision mediump float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
void main() {
  vec3 c = texture(src, uv).rgb;
  float m = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(0.45, 0.95, m), 1.0);
}`;

  const BLUR = `#version 300 es
precision mediump float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec3 c = texture(src, uv).rgb * 0.227027;
  c += (texture(src, uv + dir * 1.384615).rgb + texture(src, uv - dir * 1.384615).rgb) * 0.316216;
  c += (texture(src, uv + dir * 3.230769).rgb + texture(src, uv - dir * 3.230769).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;

  const MAX_WAVES = 4;
  const FINAL = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D scene, glowA, glowB;
uniform vec4 waves[${MAX_WAVES}]; // x, y, wiek 0..1, siła
uniform float aspect, crt, split;
void main() {
  vec2 p = uv * 2.0 - 1.0;
  p *= 1.0 + crt * 0.035 * p.yx * p.yx;
  vec2 at = p * 0.5 + 0.5;

  vec2 push = vec2(0.0);
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 w = waves[i];
    if (w.w <= 0.0) continue;
    vec2 d = (at - w.xy) * vec2(aspect, 1.0);
    float dist = length(d) + 1e-4;
    float x = (dist - w.z * 0.55) / 0.045;
    push += d / dist * exp(-x * x) * w.w * (1.0 - w.z);
  }
  at -= push * 0.035;

  vec2 ca = push * 0.012 + (uv - 0.5) * split * 0.012;
  vec3 c = vec3(texture(scene, at + ca).r, texture(scene, at).g, texture(scene, at - ca).b);
  vec3 g = texture(glowA, at).rgb * 0.28 + texture(glowB, at).rgb * 0.5;
  c = 1.0 - (1.0 - c) * (1.0 - clamp(g, 0.0, 1.0));

  c *= 1.0 - 0.38 * smoothstep(0.45, 1.05, length((uv - 0.5) * vec2(1.1, 1.0)) * 1.3);
  c *= 1.0 - crt * 0.2 * (0.5 + 0.5 * cos(at.y * 640.0 * 6.28318 / 3.0));
  vec2 e = smoothstep(vec2(0.0), vec2(0.004), at) * smoothstep(vec2(0.0), vec2(0.004), 1.0 - at);
  o = vec4(c * mix(1.0, e.x * e.y, crt), 1.0);
}`;

  function createPost(canvas) {
    const waves = [];
    let gl = null, prog = null, sceneTex = null, targets = null, on = true, ready = false;

    function program(frag) {
      const p = gl.createProgram();
      for (const [type, srcText] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, srcText); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return { p, u: (name) => gl.getUniformLocation(p, name) };
    }
    function texture() {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    function target(w, h) {
      const tex = texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo, w, h };
    }

    function init() {
      ready = false;
      try {
        gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
        if (!gl) return;
        const f = program(FINAL), b = program(BRIGHT), l = program(BLUR);
        prog = {
          bright: b.p, blur: l.p, dir: l.u('dir'), final: f.p,
          waves: f.u('waves'), aspect: f.u('aspect'), crt: f.u('crt'), split: f.u('split')
        };
        gl.useProgram(f.p);
        gl.uniform1i(f.u('scene'), 0); gl.uniform1i(f.u('glowA'), 1); gl.uniform1i(f.u('glowB'), 2);
        gl.bindVertexArray(gl.createVertexArray());
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        sceneTex = texture();
        targets = null;
        ready = true;
      } catch (err) {
        console.warn('NeonFX: obróbka obrazu wyłączona', err);
      }
    }

    function allocate(w, h) {
      if (targets) for (const t of targets.all) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
      canvas.width = w; canvas.height = h;
      const mk = (div) => target(Math.max(1, Math.round(w / div)), Math.max(1, Math.round(h / div)));
      const [a1, a2, b1, b2] = [mk(4), mk(4), mk(10), mk(10)];
      targets = { a1, a2, b1, b2, all: [a1, a2, b1, b2] };
    }

    function pass(program, tex, out) {
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
      gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
      if (program !== prog.blur) gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function blur(from, tmp) {
      pass(prog.blur, from.tex, tmp);
      gl.uniform2f(prog.dir, 1 / from.w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      pass(prog.blur, tmp.tex, from);
      gl.uniform2f(prog.dir, 0, 1 / from.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const active = () => ready && on && !gl.isContextLost();
    const syncVisibility = () => { canvas.style.display = active() ? '' : 'none'; };

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; syncVisibility(); });
    canvas.addEventListener('webglcontextrestored', () => { init(); syncVisibility(); });
    init();
    syncVisibility();

    const waveData = new Float32Array(MAX_WAVES * 4);
    return {
      get active() { return active(); },
      setEnabled(v) { on = v; syncVisibility(); },
      // x, y w układzie 0..1 od lewego górnego rogu
      wave(x, y, strength) {
        if (waves.length >= MAX_WAVES) waves.shift();
        waves.push({ x, y, age: 0, strength });
      },
      // dt w klatkach 60 kl./s
      render(source, { dt, crt, split }) {
        for (let i = waves.length - 1; i >= 0; i--) if ((waves[i].age += dt / 42) >= 1) waves.splice(i, 1);
        if (!active()) return;
        if (!targets || canvas.width !== source.width || canvas.height !== source.height) allocate(source.width, source.height);
        const { a1, a2, b1, b2 } = targets;

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sceneTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        pass(prog.bright, sceneTex, a1);
        blur(a1, a2);
        // drugi, szerszy poziom powstaje z już rozmytego pierwszego
        pass(prog.bright, a1.tex, b1);
        blur(b1, b2);
        blur(b1, b2);

        waveData.fill(0);
        waves.forEach((w, i) => waveData.set([w.x, 1 - w.y, w.age, w.strength], i * 4));
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a1.tex);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, b1.tex);
        gl.useProgram(prog.final);
        gl.uniform4fv(prog.waves, waveData);
        gl.uniform1f(prog.aspect, source.width / source.height);
        gl.uniform1f(prog.crt, crt ? 1 : 0);
        gl.uniform1f(prog.split, split);
        pass(prog.final, sceneTex, null);
      }
    };
  }

  return { createQuality, createPost };
})();
if (typeof module !== 'undefined') module.exports = NeonFX; // test w Node
