/**
 * Backfill script — computes behavioral fields for all existing candidates.
 * Run once after deployment to populate phase, drift, friction, and response probability.
 */
import { db } from "@workspace/db";
import { candidatesTable, outcomesTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  predictPhase,
  computeDriftScore,
  computeFrictionScore,
  computeResponseProbability,
} from "./behavioral-engine.js";

export async function backfillBehavioralFields() {
  const candidates = await db.select().from(candidatesTable);
  const allOutcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));

  const outcomesByCandidateId = new Map<number, typeof allOutcomes>();
  for (const outcome of allOutcomes) {
    const existing = outcomesByCandidateId.get(outcome.candidateId) ?? [];
    existing.push(outcome);
    outcomesByCandidateId.set(outcome.candidateId, existing);
  }

  let updated = 0;
  for (const candidate of candidates) {
    if (candidate.phase !== null) continue; // already computed

    const signals = {
      candidateType: candidate.candidateType,
      state: candidate.state,
      switchProbability: candidate.switchProbability,
      alphaScore: candidate.alphaScore,
      contactability: candidate.contactability,
      role: candidate.role,
      stack: candidate.stack,
      switchReason: candidate.switchReason,
      repoLanguages: candidate.repoLanguages,
      positiveSignals: candidate.positiveSignals,
      redFlagCount: candidate.redFlagCount,
      location: candidate.location,
      qualificationScore: candidate.qualificationScore,
      evidenceCount: candidate.evidenceCount,
      createdAt: candidate.createdAt,
      updatedAt: candidate.updatedAt,
    };

    const outcomes = outcomesByCandidateId.get(candidate.id) ?? [];
    const phase = predictPhase(signals);
    const behavioralDriftScore = computeDriftScore(signals);
    const { score: frictionScore, label: frictionLabel } = computeFrictionScore(signals);
    const responseProbability = computeResponseProbability(signals, phase, outcomes);

    await db.update(candidatesTable).set({
      phase,
      behavioralDriftScore,
      frictionScore,
      frictionLabel,
      responseProbability,
      updatedAt: new Date(),
    }).where(eq(candidatesTable.id, candidate.id));

    updated++;
  }

  return { updated, total: candidates.length };
}
