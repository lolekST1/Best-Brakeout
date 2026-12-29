# Rejestr rozstrzygnięć

Data | decyzja | uzasadnienie | jak cofnąć

2026-12-29 | Obróbka WebGL2 działa na osobnym canvasie `#fx` nad `#game`, a gra dalej rysuje w Canvas 2D | nie wymaga przepisywania gry i daje gotowy tryb awaryjny bez WebGL2 | usunąć `fx.js`, `#fx` i wywołania `post.*` / `quality` z `game.js`
2026-12-29 | Kropki wytrzymałości zastąpiła wewnętrzna rama (grubsza = więcej trafień, do 4) i rysy | same rysy nie mówiłyby, ile wytrzyma nietknięta cegła | przywrócić rysowanie kropek w `paintBrick`
2026-12-29 | Limity: 600 cząsteczek i 200 odłamków | łańcuch wybuchów nie zatyka słabszych telefonów | `MAX_PARTICLES`, `MAX_SHARDS` w `game.js`
2026-12-29 | Automatyczna jakość schodzi, gdy średnia przekracza 22 ms na klatkę, a wraca do pełnej, jeśli obniżenie nic nie daje | odróżnia słaby sprzęt od limitu 30 kl./s przy oszczędzaniu baterii | progi `SLOW_MS`, `LEVELS` w `fx.js`
2026-12-29 | Przy systemowym „ogranicz animacje” wstrząsy, błyski, fale i ruch tła mają 25% siły | wygoda osób wrażliwych na ruch i błyski | funkcja `motion()` w `game.js`
