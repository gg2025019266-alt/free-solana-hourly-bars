// Free Solana Hourly Bars Sprint entry: deterministic 12h cross-sectional momentum rotation.
//
// Strategy (long only, no leverage, no shorts — the harness caps enforce both anyway):
//   - Every 12 hourly bars (once 13 closes of history exist, warm-up bars included), rank the
//     universe by trailing 12-bar return.
//   - Hold the top 4 symbols whose 12-bar return is positive, each at the 25% weight cap; if
//     fewer than 2 symbols have positive momentum, still hold the top 2 (relative strength) so
//     the entry keeps trading through a falling window instead of sitting in cash below the
//     8-trade guardrail. Everything else is sold; uninvested weight stays in cash, which is
//     what lets it beat buy-and-hold in a down window.
//   - Between rebalances, a position worth 8% or more below its cost at a close is sold whole
//     (stop-loss), capping single-name damage inside the 25% max-drawdown guardrail.
//   - Orders decided on a close fill at the next open (harness latency). Sells are sent first;
//     buys in the same reply are sized only from cash already on hand (sell proceeds land at
//     the next open), and any target not bought for lack of cash is retried on the next bar.
//   - Slippage cap 100 bps past the decision close, so a gap open refuses rather than fills
//     badly; the decision is simply re-read on the next bar.
//
// Deterministic: integer (bigint) comparisons only, no clocks, no randomness, no network.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 12; // bars of trailing return
const REBALANCE_EVERY = 12; // bars between rebalances
const TOP_N = 4; // max names held (4 x 25% weight cap = fully invested at most)
const MIN_PICKS = 2; // always hold at least the top 2 by relative strength
const STOP_LOSS_BPS = 800n; // sell whole position at -8% vs cost
const MAX_SLIPPAGE_BPS = 100;

// Close history per symbol, oldest first, one entry per batch in which the symbol printed a bar.
const closes = new Map<string, bigint[]>();
let nextRebalance = LOOKBACK;
let pendingBuys: string[] = []; // targets deferred for lack of cash, retried next bar

await runBars({
  onHello(state) {
    nextRebalance = Math.max(LOOKBACK, state.warmupBars);
  },
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const hist = closes.get(bar.symbol) ?? [];
      hist.push(BigInt(bar.c));
      closes.set(bar.symbol, hist);
    }
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];
    const held = new Set(state.positions.keys());
    const sell = (symbol: string) => {
      const pos = state.positions.get(symbol);
      if (pos && pos.qty > 0n) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        held.delete(symbol);
      }
    };

    const isRebalance = batch.seq >= nextRebalance;
    let targets: string[] | null = null;

    if (isRebalance) {
      nextRebalance = batch.seq + REBALANCE_EVERY;
      // Rank by trailing LOOKBACK-bar return, compared exactly by cross-multiplication:
      // a beats b iff close_a * past_b > close_b * past_a. Ties go to symbol order.
      const ranked = [...closes.entries()]
        .filter(([, hist]) => hist.length > LOOKBACK)
        .map(([symbol, hist]) => ({
          symbol,
          now: hist[hist.length - 1],
          past: hist[hist.length - 1 - LOOKBACK],
        }))
        .sort((a, b) => {
          const lhs = a.now * b.past;
          const rhs = b.now * a.past;
          if (lhs !== rhs) return lhs > rhs ? -1 : 1;
          return a.symbol < b.symbol ? -1 : 1;
        });
      targets = ranked
        .slice(0, TOP_N)
        .filter((r, i) => r.now > r.past || i < MIN_PICKS)
        .map((r) => r.symbol);
      for (const symbol of [...held]) {
        if (!targets.includes(symbol)) sell(symbol);
      }
      pendingBuys = targets.filter((s) => !held.has(s));
    } else {
      // Stop-loss sweep between rebalances.
      for (const symbol of [...held]) {
        const pos = state.positions.get(symbol)!;
        const worth = state.value(symbol, pos.qty);
        if (pos.cost > 0n && worth * 10000n <= pos.cost * (10000n - STOP_LOSS_BPS)) sell(symbol);
      }
    }

    // Buys: size each from cash on hand only, capped by the weight room.
    let cashLeft = state.cash;
    const stillPending: string[] = [];
    for (const symbol of pendingBuys) {
      if (held.has(symbol)) continue;
      const room = state.weightRoom(symbol);
      const spend = cashLeft < room ? cashLeft : room;
      if (spend >= BigInt(state.hello.fees.min_notional_quote_units) && orders.length < state.hello.caps.max_orders_per_bar) {
        orders.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
        cashLeft -= spend;
        held.add(symbol);
      } else {
        stillPending.push(symbol);
      }
    }
    pendingBuys = stillPending;
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
