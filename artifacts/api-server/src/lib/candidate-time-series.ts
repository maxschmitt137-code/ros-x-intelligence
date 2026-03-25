/**
 * Candidate Time-Series Builder
 * Transforms raw CandidateActivityHistory into analyzable numeric series
 * for use with the Hurst Exponent and Permutation Entropy functions.
 */

import type { CandidateActivityHistory } from "./ghosting-risk-engine.js";

export interface CandidateTimeSeries {
  responseTimeSeries: number[];
  messageLengthSeries: number[];
  eventVelocitySeries: number[];
}

/**
 * Build analyzable numeric series from raw candidate activity history.
 *
 * (a) responseTimeSeries: days between inbound messages (response-time deltas)
 * (b) messageLengthSeries: word counts of inbound messages over time
 * (c) eventVelocitySeries: days between pipeline stage moves
 */
export function buildCandidateTimeSeries(history: CandidateActivityHistory): CandidateTimeSeries {
  const inbound = [...history.messages]
    .filter((m) => m.direction === "inbound")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  // (a) Response-time delta series: days between consecutive inbound messages
  const responseTimeSeries: number[] = [];
  for (let i = 1; i < inbound.length; i++) {
    const delta = (inbound[i]!.createdAt.getTime() - inbound[i - 1]!.createdAt.getTime()) / 86400000;
    if (delta >= 0) responseTimeSeries.push(Math.round(delta * 100) / 100);
  }

  // (b) Message-length series: word counts of inbound messages
  const messageLengthSeries: number[] = inbound
    .map((m) => {
      if (m.wordCount != null) return m.wordCount;
      if (m.content) return m.content.trim().split(/\s+/).filter(Boolean).length;
      return 0;
    })
    .filter((wc) => wc > 0);

  // (c) Event-velocity series: days between pipeline stage-change events
  const stageEvents = [...history.events]
    .filter((e) => e.eventType === "state_changed" || e.eventType === "promoted" || e.eventType === "parked")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const eventVelocitySeries: number[] = [];
  for (let i = 1; i < stageEvents.length; i++) {
    const delta = (stageEvents[i]!.createdAt.getTime() - stageEvents[i - 1]!.createdAt.getTime()) / 86400000;
    if (delta >= 0) eventVelocitySeries.push(Math.round(delta * 100) / 100);
  }

  return { responseTimeSeries, messageLengthSeries, eventVelocitySeries };
}

/**
 * Returns the total data point count across all three series.
 * Used to check if there's sufficient data for analysis.
 */
export function totalDataPoints(series: CandidateTimeSeries): number {
  return series.responseTimeSeries.length + series.messageLengthSeries.length + series.eventVelocitySeries.length;
}

/**
 * Compute a volatility score from the response-time series (0–1).
 * stdDev / mean, normalized. Returns 0.5 if insufficient data.
 */
export function computeVolatility(series: number[]): number {
  if (series.length < 2) return 0.5;
  const mean = series.reduce((a, b) => a + b, 0) / series.length;
  if (mean < 1e-10) return 0;
  const variance = series.reduce((acc, v) => acc + (v - mean) ** 2, 0) / series.length;
  const stdDev = Math.sqrt(variance);
  const cv = stdDev / mean;
  return Math.min(Math.max(Math.round(cv * 1000) / 1000, 0), 1);
}
