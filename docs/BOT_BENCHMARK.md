# Bot benchmark

Run with `BOT_BENCHMARK=1 npx vitest run tests/bots/simulation.test.js --reporter=verbose`.

The December 27, 2026 run used 12 fixed shuffle seeds per matchup, swapping team assignment for each seed: 24 complete games per row. Every bot received only its seat snapshot and live public announcements. The pure-engine harness skips reaction delays; the server's Socket.IO path is checked separately. Each game ended at five points with fewer than 1,000 actions.

| Matchup | Stronger wins | Ask success, both teams | Exact declaration precision, both teams | Avg asks per turn | Avg actions per game | Counter frequency | Correct counters |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal vs Beginner | 17/24 (70.8%) | 18.3% | 12.0% | 1.21 | 197 | 9.1% | 0 |
| Hard vs Normal | 15/24 (62.5%) | 22.8% | 16.0% | 1.28 | 163 | 5.4% | 0 |
| Expert vs Hard | 23/24 (95.8%) | 29.4% | 44.0% | 1.40 | 178 | 0% | 0 |

The initial Hard preset won 12/24 against Normal. Raising its success/turn-control request weights, lowering its softmax temperature to `0.8`, and slightly lowering its declaration thresholds produced the result above. Normal remains fallible, and the stronger presets won more in this fixed sample. These are small, deterministic samples; the rates are tuning signals rather than population estimates.

The harness also counted game-state windows where a complete unresolved set was on a bot team and no bot declared. It counted 2,866/2,926, 1,750/1,804, and 2,741/2,829 missed windows in the three matchups. A window is one action state, so a long unresolved opportunity appears many times. It uses omniscient engine state solely for measurement; the bots cannot see that oracle. High counts are expected when exact six-owner confidence is intentionally conservative. Correct counters were zero in this small sample; separate deterministic tests cover counter-window authority and timer scheduling.

| Matchup | Elapsed wall time | Process CPU time | Peak V8 heap observed |
| --- | ---: | ---: | ---: |
| Normal vs Beginner, 24 games | 5.5 s | 6.1 s | 50 MiB |
| Hard vs Normal, 24 games | 7.1 s | 7.2 s | 65 MiB |
| Expert vs Hard, 24 games | 13.5 s | 13.4 s | 80 MiB |

The benchmark runs many games serially inside a test worker; these values are development-machine measurements, not Render instance metrics. A live room schedules at most one timer per bot and uses bounded memory records and deduction passes. Real network play includes human/reaction delays, so its CPU rate is far lower than this accelerated loop.
