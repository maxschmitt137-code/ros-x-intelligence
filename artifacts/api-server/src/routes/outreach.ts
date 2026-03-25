import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();

const HOOK_PROMPTS: Record<string, string> = {
  direct_job_pitch: "They have openly signalled they are looking for work. Be direct and warm — reference the specific opportunity and why their background fits. Skip the vague flattery.",
  distribution_fix: "They are a freelancer or contractor. Frame this as solving a distribution problem — better clients, more stability, higher-quality projects — not a 'job offer'.",
  trajectory: "They are in career transition or actively upskilling. Acknowledge their direction and position this as accelerating their trajectory.",
  work_recognition: "Recognise a specific thing they built (repo, library, project). The opening should be about their work, not about you.",
  soft_curiosity: "They are passively browsing. Keep it extremely low pressure — express genuine curiosity about their work, mention a specific detail. No 'opportunity' word in the first message.",
  market_insight: "Lead with a market observation that affects them specifically (stack demand, location, company shift). Position yourself as intelligence provider first.",
};

const STATE_TONE: Record<string, string> = {
  URGENT: "Be concise and direct — they need to move fast. Keep it under 80 words.",
  SWITCHING: "Confident and clear — they are already looking. Reference timing.",
  OPENING: "Warm curiosity — probe without pressure. Short, conversational.",
  STABLE: "Very low-key. A single thought-provoking question. Under 60 words. Never ask if they want a job.",
};

const CHANNEL_FORMAT: Record<string, string> = {
  "Email": "Write as a cold email: short subject line (no more than 8 words), then 3-4 short paragraphs.",
  "Twitter/X": "Write as a direct message: under 280 characters, punchy, no fluff.",
  "GitHub DM": "Write as a short GitHub message: technical tone, mention their profile or a specific repo, under 120 words.",
  "LinkedIn": "Write as a LinkedIn InMail: professional but warm, 3 short paragraphs.",
};

// POST /api/outreach/generate
router.post("/generate", async (req, res) => {
  const { candidateId } = req.body as { candidateId: string };

  if (!candidateId) {
    res.status(400).json({ error: "candidateId required" });
    return;
  }

  const rows = await db.select().from(candidatesTable).where(eq(candidatesTable.id, candidateId));
  if (rows.length === 0) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const c = rows[0]!;

  const hookGuidance = HOOK_PROMPTS[c.hookType ?? "soft_curiosity"] ?? HOOK_PROMPTS["soft_curiosity"];
  const tonGuidance = STATE_TONE[c.state] ?? STATE_TONE["STABLE"];
  const channelFormat = CHANNEL_FORMAT[c.bestChannel ?? "GitHub DM"] ?? CHANNEL_FORMAT["GitHub DM"];

  const stackStr = Array.isArray(c.stack) && c.stack.length > 0 ? c.stack.join(", ") : "unknown stack";

  const systemPrompt = `You are a senior technical recruiter writing hyper-personalised outreach for the European tech market.
Your goal: get a reply. Not to immediately offer a job. Build curiosity and rapport first.
Rules:
- NEVER use the word "opportunity" in the first message.
- NEVER say "I came across your profile".
- NEVER use hollow praise ("impressive background", "great work").
- Reference something specific about the candidate if possible.
- Sound like a human, not an ATS.
- Be concise. Respect their time.
- Write in English unless the candidate's location strongly suggests German — then write in German.`;

  const userPrompt = `Candidate profile:
Name: ${c.fullName ?? c.username}
Username: @${c.username}
Role: ${c.role ?? "Software Developer"}
Location: ${c.location ?? "EU remote"}
Stack: ${stackStr}
Archetype: ${c.candidateType}
Market state: ${c.state}
Switch reason / bio signal: ${c.switchReason ?? "No explicit signal"}
Notes: ${c.notes ?? "None"}
Best outreach channel: ${c.bestChannel ?? "GitHub DM"}
Hook type: ${c.hookType ?? "soft_curiosity"}

Outreach strategy:
${hookGuidance}

Tone instruction (based on market state):
${tonGuidance}

Format instruction (based on channel):
${channelFormat}

Write the outreach message now. Only output the message itself — no preamble, no explanation, no "Here is the message:".`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5-mini",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const choice = completion.choices[0];
    req.log.info({ finish_reason: choice?.finish_reason, content_len: choice?.message?.content?.length }, "openai response");

    const message = choice?.message?.content ?? choice?.message?.refusal ?? "";

    if (!message) {
      req.log.warn({ choice }, "empty message from openai");
    }

    res.json({
      message,
      hookType: c.hookType,
      bestChannel: c.bestChannel,
      state: c.state,
      candidateName: c.fullName ?? c.username,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err }, "outreach generation failed");
    res.status(500).json({ error: msg });
  }
});

export default router;
