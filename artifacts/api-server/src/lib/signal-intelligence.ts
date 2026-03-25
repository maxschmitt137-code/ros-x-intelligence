/**
 * Signal Intelligence Library
 * Pure deterministic math functions: Hurst Exponent (R/S), Permutation Entropy (Bandt-Pompe),
 * and Recruiting Regime Detection.
 */

export type RecruitingRegimeLabel = "CHILL" | "BAL" | "GROW" | "AGGR";

export interface RecruitingRegime {
  label: RecruitingRegimeLabel;
  predatorPreset: "turtle" | "shark" | "wolf" | "kraken";
  description: string;
}

/**
 * Hurst Exponent via Rescaled Range (R/S) analysis.
 * H > 0.5 → trending (persistent), H < 0.5 → mean-reverting (anti-persistent), H ≈ 0.5 → random.
 * Returns null when the series is too short or degenerate.
 */
export function hurstExponent(series: number[]): number | null {
  if (!series || series.length < 5) return null;

  // Check for all-same values
  const min = Math.min(...series);
  const max = Math.max(...series);
  if (max - min < 1e-10) return null;

  const n = series.length;
  const mean = series.reduce((a, b) => a + b, 0) / n;

  // Deviation from mean
  const deviations = series.map((v) => v - mean);

  // Cumulative sum of deviations
  const cumSum: number[] = [];
  let running = 0;
  for (const d of deviations) {
    running += d;
    cumSum.push(running);
  }

  const range = Math.max(...cumSum) - Math.min(...cumSum);

  // Standard deviation of original series
  const variance = deviations.reduce((acc, d) => acc + d * d, 0) / n;
  const stdDev = Math.sqrt(variance);

  if (stdDev < 1e-10) return null;

  const RS = range / stdDev;
  if (RS <= 0) return null;

  // H = log(R/S) / log(n)
  const H = Math.log(RS) / Math.log(n);

  // Clamp to [0, 1]
  return Math.min(Math.max(Math.round(H * 1000) / 1000, 0), 1);
}

/**
 * Permutation Entropy (Bandt & Pompe, 2002).
 * Measures complexity/predictability of a series.
 * Low PE → predictable, High PE → chaotic.
 * Normalized to [0, 1].
 * @param series - Input numeric series
 * @param m - Embedding dimension (default 3)
 * @param tau - Time delay (default 1)
 */
export function permutationEntropy(series: number[], m = 3, tau = 1): number | null {
  if (!series || series.length < m + (m - 1) * tau) return null;

  const min = Math.min(...series);
  const max = Math.max(...series);
  if (max - min < 1e-10) return null;

  // Count ordinal patterns
  const patternCounts = new Map<string, number>();
  let total = 0;

  for (let i = 0; i <= series.length - m * tau; i++) {
    // Build embedded vector
    const vec: number[] = [];
    for (let j = 0; j < m; j++) {
      vec.push(series[i + j * tau]!);
    }

    // Get rank order (ordinal pattern)
    const indices = vec.map((_, idx) => idx).sort((a, b) => (vec[a]! - vec[b]!));
    const pattern = indices.join(",");
    patternCounts.set(pattern, (patternCounts.get(pattern) ?? 0) + 1);
    total++;
  }

  if (total === 0) return null;

  // Compute Shannon entropy
  let entropy = 0;
  for (const count of patternCounts.values()) {
    const p = count / total;
    if (p > 0) entropy -= p * Math.log(p);
  }

  // Normalize by max possible entropy = log(m!)
  const maxEntropy = Math.log(factorial(m));
  if (maxEntropy < 1e-10) return null;

  const normalizedPE = entropy / maxEntropy;
  return Math.min(Math.max(Math.round(normalizedPE * 1000) / 1000, 0), 1);
}

function factorial(n: number): number {
  if (n <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/**
 * Recruiting Regime Detection.
 * Maps the combined Hurst + volatility + trend signals to a regime label.
 * @param hurstScore - Hurst exponent (0–1), or null if insufficient data
 * @param volatility - Normalized volatility measure (0–1): std/mean of key series
 * @param trendShare - Fraction of candidates with trending engagement (0–1)
 */
export function recruitingRegime(
  hurstScore: number | null,
  volatility: number,
  trendShare: number
): RecruitingRegime {
  // Derive regime from heuristics
  const H = hurstScore ?? 0.5;
  const isTrending = H > 0.6 && trendShare > 0.4;
  const isAntiPersistent = H < 0.4;
  const isHighVolatility = volatility > 0.6;

  if (isTrending && !isHighVolatility) {
    return {
      label: "AGGR",
      predatorPreset: "kraken",
      description: "Market is trending — high persistence, low chaos. Go aggressive now.",
    };
  }

  if (isTrending && isHighVolatility) {
    return {
      label: "GROW",
      predatorPreset: "wolf",
      description: "Trending but volatile — push with precision, not volume.",
    };
  }

  if (isAntiPersistent && !isHighVolatility) {
    return {
      label: "BAL",
      predatorPreset: "shark",
      description: "Candidates are oscillating — one strong nudge can tip them.",
    };
  }

  if (isAntiPersistent && isHighVolatility) {
    return {
      label: "CHILL",
      predatorPreset: "turtle",
      description: "High chaos, low signal. Conserve energy, wait for clarity.",
    };
  }

  // Random walk / balanced regime
  if (volatility < 0.3 && trendShare < 0.3) {
    return {
      label: "CHILL",
      predatorPreset: "turtle",
      description: "Market is quiet and stable. Play the long game.",
    };
  }

  if (trendShare > 0.5) {
    return {
      label: "GROW",
      predatorPreset: "wolf",
      description: "Growing activity across the pipeline — accelerate selectively.",
    };
  }

  return {
    label: "BAL",
    predatorPreset: "shark",
    description: "Balanced regime — maintain steady cadence, watch for breakouts.",
  };
}

/**
 * Labels for Hurst scores
 */
export function hurstLabel(H: number | null): string {
  if (H === null) return "Insufficient data";
  if (H > 0.6) return "Persistent (trending)";
  if (H < 0.4) return "Anti-persistent (oscillating)";
  return "Random walk";
}

/**
 * Labels for PE scores
 */
export function complexityLabel(PE: number | null): string {
  if (PE === null) return "Insufficient data";
  if (PE < 0.35) return "Low complexity — predictable";
  if (PE < 0.65) return "Moderate complexity";
  return "High complexity — hard to read";
}

/**
 * Generates a plain-language interpretation for display.
 */
export function generateInterpretation(
  H: number | null,
  PE: number | null,
  regime: RecruitingRegime
): string {
  if (H === null || PE === null) {
    return "Not enough engagement history to model this candidate's behavior pattern yet.";
  }

  if (H > 0.6 && PE < 0.4) {
    return "Engagement is on a clear trajectory and highly predictable — act now before the window closes.";
  }

  if (H > 0.6 && PE >= 0.75) {
    return "Candidate is trending but behavior is chaotic — elevated ghosting risk despite positive momentum.";
  }

  if (H < 0.4 && PE < 0.4) {
    return "Candidate is oscillating predictably — one well-timed, strong nudge could tip them into action.";
  }

  if (H < 0.4 && PE >= 0.75) {
    return "Engagement is cooling and behavior is erratic — this candidate is hard to read and at elevated risk of dropping off.";
  }

  if (PE >= 0.75) {
    return "Highly complex engagement pattern — statistically higher ghosting risk. Increase touch frequency.";
  }

  if (H > 0.6) {
    return "Engagement trajectory is self-reinforcing — continue current approach and accelerate.";
  }

  return `Candidate is in a balanced regime (${regime.label}). ${regime.description}`;
}
