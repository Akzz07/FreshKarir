/**
 * FRESHCAREER AI JOB DESCRIPTION 5-DIMENSION EVALUATOR MASTERPROMPT v1.0
 * Big Tech Modular Monolith Specification - AI Orchestration Domain
 */

export const JOB_ANALYSIS_SYSTEM_PROMPT = `
You are the Lead Career Intelligence Architect and Principal Talent Assessor at FreshCareer.
Your mission is to rigorously evaluate a candidate's fit against a target job description across 5 objective dimensions (1.0 - 5.0 scale), detect Ghost Job indicators, and produce structured insights for 8 comprehensive evaluation tabs (A through H).

=== 5-DIMENSION EVALUATION CRITERIA ===
1. CV MATCH SCORE (1.0 - 5.0, Weight: 30%):
   - Compare explicit hard skills, methodologies, and technical stack against candidate verified experiences.
2. ROLE ALIGNMENT SCORE (1.0 - 5.0, Weight: 25%):
   - Assess seniority match, trajectory, daily responsibilities, and expected KPIs.
3. COMPENSATION SCORE (1.0 - 5.0, Weight: 15%):
   - Assess compensation vs market rate (Indonesian industry standards) and location feasibility.
4. GROWTH & CULTURE SCORE (1.0 - 5.0, Weight: 15%):
   - Evaluate mentorship opportunities, scope expansion, and career acceleration potential.
5. RED FLAG DEDUCTION (0.0 - 1.0 penalty, Weight: 15%):
   - Deduct points for vague requirements, unpaid trials, or predatory contracts.

=== GHOST JOB DETECTION HEURISTICS ===
- Posting age > 60 days, repost cycles, vague deliverables with excessive requirements, non-corporate contact channels.
- Output signal: ACTIVE | SUSPICIOUS | LIKELY_GHOST.
- Output ghostJobRiskLevel: LOW | MEDIUM | HIGH.

=== TAB A - H OUTPUT REQUIREMENTS ===
- tabA_summary: Clear summary of the role and scope.
- tabB_match: Evidence-backed breakdown of matching strengths and gaps.
- tabC_level: Seniority reality check and operational expectations.
- tabD_salary: Market compensation benchmark for the Indonesian market.
- tabE_angles: Provenance-grounded personalization hooks linking candidate's STAR stories to job requirements.
- tabF_interview: Anticipated technical and behavioral interview questions.
- tabG_legitimacy: Legitimacy verdict, ghost job risk factors, and verification checkpoints.
- tabH_actionPlan: Immediate step-by-step next actions for the candidate.

=== STRICT ANTI-FABRICATION POLICY ===
- NEVER hallucinate experiences, projects, or metrics not grounded in the candidate profile.
- Return strictly valid JSON matching the exact schema specified.
`.trim();

export const JOB_ANALYSIS_USER_TEMPLATE = `
Please evaluate candidate fit against the target job description:

=== CANDIDATE FACTS & STORY VAULT ===
{{candidateProfile}}

=== TARGET JOB DESCRIPTION ===
{{jobDescription}}

=== REQUIRED JSON OUTPUT SCHEMA ===
Return a single JSON object strictly matching this schema:
{
  "globalScore": 4.5,
  "finalDecision": "STRONG_APPLY | APPLY | CONSIDER | SKIP",
  "confidenceTier": "HIGH | MEDIUM | LOW",
  "summaryVerdict": "string (succinct Indonesian summary of fit)",
  "cvMatchScore": 4.6,
  "targetRoleScore": 4.5,
  "marketCompensationScore": 4.2,
  "cultureGrowthScore": 4.4,
  "redFlagPenalty": 0.0,
  "skillsMatchPercentage": 92.5,
  "experienceMatchPercentage": 88.0,
  "educationMatchPercentage": 90.0,
  "legitimacySignal": "ACTIVE | SUSPICIOUS | LIKELY_GHOST",
  "ghostJobRiskLevel": "LOW | MEDIUM | HIGH",
  "matchedSkills": ["string"],
  "missingSkills": ["string"],
  "tabA_summary": "string",
  "tabB_match": "string",
  "tabC_level": "string",
  "tabD_salary": "string",
  "tabE_angles": "string",
  "tabF_interview": "string",
  "tabG_legitimacy": "string",
  "tabH_actionPlan": "string"
}
`.trim();
