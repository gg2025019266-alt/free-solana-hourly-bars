# Free Solana Hourly Bars Sprint entry

[![make.fun](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)
[![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/gg2025019266-alt/free-solana-hourly-bars/rank.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)
[![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/gg2025019266-alt/free-solana-hourly-bars/reward.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)

Deterministic hourly trading bot for make.fun's `solana-bars-1h` replay harness
(bounty `u-tidy-panda-57-1115-free-solana-e325f39e`, free entry).

Strategy: 12-hour cross-sectional momentum rotation. Every 12 bars it ranks the
universe by trailing 12-bar return, holds the top 4 positive-momentum symbols
at the 25% weight cap (at least the top 2 by relative strength), keeps the rest
in cash, and stop-losses any position 8% below cost between rebalances.
Long only, no leverage, no network, no randomness: integer comparisons only,
so both grader runs produce byte-identical action logs.

Run: `node main.ts` (Node 22.18+), speaking agent-fun/bars-replay/v1 on
stdin/stdout via the vendored `vendor/makefun-bars.ts` SDK.

MIT licensed.
