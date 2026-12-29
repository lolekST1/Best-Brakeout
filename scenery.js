/* ============================================================
   NEON BREAKOUT — tła motywów
   Część nieruchoma jest rysowana raz do bufora, na klatkę
   zostaje tylko to, co się porusza.
   ============================================================ */
window.NeonScenery = (() => {
  'use strict';

  const TAU = Math.PI * 2;
  const BLEED = 40; // zapas poza krawędzią, żeby wstrząs ekranu nie odsłaniał pustki

  const stars = Array.from({ length: 140 }, () => ({
    x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, r: 0.4 + Math.random() * 1.4
  }));

  function buffer(w, h, px, draw) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w * px));
    cv.height = Math.max(1, Math.ceil(h * px));
    const c = cv.getContext('2d');
    c.scale(px, px);
    draw(c);
    return cv;
  }

  // ---------- Elementy wspólne ----------
  function drawStars(c, W, H, T, time, energy) {
    const boost = 1 + energy * 1.5;
    for (let layer = 0; layer < 2; layer++) {
      c.fillStyle = T.stars[layer ? 0 : 1];
      for (const s of stars) {
        if ((s.z > 0.7) !== !!layer) continue;
        const y = (s.y * H + time * 0.015 * s.z) % H;
        c.globalAlpha = 0.3 + s.z * 0.6;
        c.beginPath(); c.arc(s.x * W, y, s.r * s.z * boost, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  // Podłoga w perspektywie: linie poziome jadą w stronę gracza
  function drawFloor(c, W, H, T, time, energy) {
    const top = H * 0.74, depth = H - top + BLEED;
    c.strokeStyle = T.accentColor;
    c.lineWidth = 1;
    c.globalAlpha = 0.16 + energy * 0.2;
    c.beginPath();
    for (let i = -14; i <= 14; i++) {
      c.moveTo(W / 2 + i * 34, top);
      c.lineTo(W / 2 + i * 150, H + BLEED);
    }
    c.stroke();
    const rows = 9, phase = (time * 0.0005) % 1;
    for (let i = 0; i < rows; i++) {
      const z = Math.pow((i + phase) / rows, 2.2);
      c.globalAlpha = (0.06 + z * 0.3) * (1 + energy);
      c.beginPath();
      c.moveTo(-BLEED, top + depth * z);
      c.lineTo(W + BLEED, top + depth * z);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function sky(c, W, H, stops) {
    const g = c.createLinearGradient(0, 0, 0, H);
    stops.forEach(([at, col]) => g.addColorStop(at, col));
    c.fillStyle = g;
    c.fillRect(-BLEED, -BLEED, W + BLEED * 2, H + BLEED * 2);
  }

  function horizonGlow(c, W, H, color) {
    const y = H * 0.74, g = c.createLinearGradient(0, y - 90, 0, y + 30);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.75, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(-BLEED, y - 90, W + BLEED * 2, 120);
  }

  // ---------- Matrix: gotowe paski znaków, przesuwane skokami co jeden znak ----------
  const CELL = 18, STRIP = 16;
  const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃ0123456789:=*+';
  const drops = Array.from({ length: 48 }, (_, i) => ({
    col: i, kind: i % 6, speed: 0.004 + Math.random() * 0.007, off: Math.random() * 70
  }));
  function rainStrip(px) {
    return buffer(CELL, CELL * STRIP, px, (c) => {
      c.font = '15px monospace';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i < STRIP; i++) {
        const head = i === STRIP - 1;
        c.fillStyle = head ? 'rgba(200,255,200,0.75)' : `rgba(57,255,20,${(i / STRIP) * 0.38})`;
        c.fillText(GLYPHS[(Math.random() * GLYPHS.length) | 0], CELL / 2, CELL * (i + 0.5));
      }
    });
  }

  // ---------- CRT: wiązka radaru ----------
  const RADAR = 270;
  function radarSweep(px) {
    return buffer(RADAR * 2, RADAR * 2, px, (c) => {
      c.translate(RADAR, RADAR);
      c.fillStyle = '#ffb000';
      const n = 48, arc = 1.1;
      for (let i = 0; i < n; i++) {
        c.globalAlpha = 0.2 * Math.pow(i / n, 2);
        c.beginPath(); c.moveTo(0, 0);
        c.arc(0, 0, RADAR, -arc + (arc * i) / n, -arc + (arc * (i + 1)) / n);
        c.closePath(); c.fill();
      }
    });
  }
  const blips = Array.from({ length: 7 }, () => ({
    a: Math.random() * TAU, d: 0.25 + Math.random() * 0.65
  }));

  // ---------- Motywy ----------
  const SCENES = {
    neon: {
      still(c, W, H) {
        sky(c, W, H, [[0, '#0d0628'], [0.74, '#06021a'], [1, '#04101f']]);
        horizonGlow(c, W, H, 'rgba(0, 200, 255, 0.13)');
      },
      live(c, W, H, T, time, energy) {
        drawStars(c, W, H, T, time, energy);
        drawFloor(c, W, H, T, time, energy);
      }
    },
    vapor: {
      still(c, W, H) {
        sky(c, W, H, [[0, '#12062e'], [0.5, '#2c0b4a'], [0.74, '#4a1052'], [0.741, '#14052a'], [1, '#0a0320']]);
        // słońce z wyciętymi pasami, przygaszone, żeby nie konkurowało z piłką
        const hor = H * 0.74, r = 150, cy = hor - 46;
        c.save();
        c.beginPath(); c.rect(0, 0, W, hor); c.clip();
        const g = c.createLinearGradient(0, cy - r, 0, hor);
        g.addColorStop(0, 'rgba(255, 190, 110, 0.32)');
        g.addColorStop(1, 'rgba(255, 60, 170, 0.32)');
        c.fillStyle = g;
        c.beginPath();
        let y = cy - r;
        for (let i = 0; y < hor; i++) {
          const band = i === 0 ? r * 0.95 : Math.max(5, 20 - i * 2.4);
          c.rect(W / 2 - r, y, r * 2, band);
          y += band + 3 + i * 1.3;
        }
        c.clip();
        c.beginPath(); c.arc(W / 2, cy, r, 0, TAU); c.fill();
        c.restore();
        horizonGlow(c, W, H, 'rgba(255, 119, 230, 0.2)');
      },
      live(c, W, H, T, time, energy) {
        drawStars(c, W, H * 0.72, T, time * 0.4, energy);
        drawFloor(c, W, H, T, time, energy);
      }
    },
    matrix: {
      still(c, W, H) { sky(c, W, H, [[0, '#021005'], [1, '#000602']]); },
      prepare: (px) => Array.from({ length: 6 }, () => rainStrip(px)),
      live(c, W, H, T, time, energy, strips) {
        const span = Math.ceil(H / CELL) + STRIP;
        c.globalAlpha = 0.75 + energy * 0.25;
        for (const d of drops) {
          const row = Math.floor((d.off + time * d.speed) % span) - STRIP;
          c.drawImage(strips[d.kind], d.col * CELL + 8, row * CELL, CELL, CELL * STRIP);
        }
        c.globalAlpha = 1;
      }
    },
    crt: {
      still(c, W, H) {
        sky(c, W, H, [[0, '#140b02'], [0.5, '#1c1003'], [1, '#0c0601']]);
        c.translate(W / 2, H / 2);
        c.strokeStyle = 'rgba(255, 176, 0, 0.17)'; c.lineWidth = 1.2;
        for (let i = 1; i <= 4; i++) { c.beginPath(); c.arc(0, 0, (RADAR * i) / 4, 0, TAU); c.stroke(); }
        c.beginPath();
        c.moveTo(-RADAR, 0); c.lineTo(RADAR, 0); c.moveTo(0, -RADAR); c.lineTo(0, RADAR);
        for (let i = 0; i < 72; i++) {
          const a = (i / 72) * TAU, r0 = RADAR - (i % 6 ? 5 : 12);
          c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          c.lineTo(Math.cos(a) * RADAR, Math.sin(a) * RADAR);
        }
        c.stroke();
      },
      prepare: radarSweep,
      live(c, W, H, T, time, energy, sweep) {
        const ang = (time * 0.0008) % TAU;
        c.save();
        c.translate(W / 2, H / 2);
        c.fillStyle = T.accentColor;
        for (const b of blips) {
          const age = ((ang - b.a + TAU) % TAU) / TAU; // 0 = wiązka właśnie minęła punkt
          c.globalAlpha = Math.pow(1 - age, 3) * 0.6;
          c.beginPath(); c.arc(Math.cos(b.a) * b.d * RADAR, Math.sin(b.a) * b.d * RADAR, 3, 0, TAU); c.fill();
        }
        c.rotate(ang);
        c.globalAlpha = 0.8 + energy * 0.2;
        c.drawImage(sweep, -RADAR, -RADAR, RADAR * 2, RADAR * 2);
        c.restore();
      }
    }
  };

  let cache = { key: '', still: null, extra: null };

  function draw(c, key, T, W, H, px, time, energy) {
    const scene = SCENES[key];
    const id = key + '|' + px;
    if (cache.key !== id) {
      cache = {
        key: id,
        still: buffer(W + BLEED * 2, H + BLEED * 2, px, (b) => { b.translate(BLEED, BLEED); scene.still(b, W, H); }),
        extra: scene.prepare ? scene.prepare(px) : null
      };
    }
    c.drawImage(cache.still, -BLEED, -BLEED, W + BLEED * 2, H + BLEED * 2);
    scene.live(c, W, H, T, time, energy, cache.extra);
  }

  return { draw };
})();
