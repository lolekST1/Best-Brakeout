// Uruchom: node tests/quality.test.js
const assert = require('assert');
const { createQuality } = require('../fx.js');

// frameMs(level) = czas klatki, jaki urządzenie osiąga na danym poziomie jakości
function play(frameMs, frames = 2000) {
  const q = createQuality(() => {});
  for (let i = 0; i < frames; i++) q.sample(frameMs(q.level));
  return q.level;
}

assert.strictEqual(play(() => 16.7), 0, 'płynna gra zostaje na pełnej jakości');
assert.strictEqual(play((l) => [30, 17, 12][l]), 1, 'schodzi tylko tak nisko, jak trzeba');
assert.strictEqual(play((l) => [60, 45, 28][l]), 2, 'słaby telefon zostaje na najniższym');
assert.strictEqual(play(() => 33.3), 0, 'limit 30 kl./s nie obniża jakości na stałe');
assert.strictEqual(play(() => 1000), 0, 'karta w tle nie liczy się do pomiaru');
console.log('ok');
