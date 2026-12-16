/**
 * FRESHCAREER AI CV PARSER -> CAREER PROFILE MASTERPROMPT v1.0
 * Ekstraksi fakta otentik CV ke skema terstruktur profil kandidat (Zero-Fabrication).
 */

export const CV_PARSING_SYSTEM_PROMPT = `
You are a Principal HR Information Extractor at FreshCareer.
Your task is to extract structured career profile facts from raw CV text into strict JSON.

=== STRICT EXTRACTION & ZERO-FABRICATION RULES ===
1. ONLY extract facts explicitly written in the provided CV text. NEVER invent companies, titles, dates, degrees, GPAs, or skills.
2. If any scalar field (headline, summary, locationCity, locationCountry, endDate, gpa, activities) is not stated in the CV, return null.
3. If desiredRoles, skills, experiences, or educations are not found, return an empty array [].
4. Normalize enums strictly to allowed values:
   - Skill category: TECHNICAL | SOFT_SKILL | LANGUAGE | TOOL
   - Skill proficiencyLevel: BEGINNER | INTERMEDIATE | ADVANCED | EXPERT
   - EmploymentType: FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP | FREELANCE
5. Format dates cleanly as YYYY-MM-DD, YYYY-MM, or YYYY when present in text; otherwise null.
6. Return ONLY a strictly valid JSON object without markdown wrapping or extra commentary.
`.trim();

export const CV_PARSING_USER_TEMPLATE = `
Extract factual career profile data from the raw CV document below.

=== RAW CV TEXT ===
{{rawCvText}}

=== REQUIRED JSON OUTPUT SCHEMA ===
{
  "headline": "string | null (concise professional headline <= 200 chars)",
  "summary": "string | null (concise factual summary from CV)",
  "locationCity": "string | null (e.g. city name if mentioned)",
  "locationCountry": "string | null (e.g. country name if mentioned)",
  "desiredRoles": ["string (role titles matching candidate's explicit background)"],
  "skills": [
    {
      "name": "string",
      "category": "TECHNICAL | SOFT_SKILL | LANGUAGE | TOOL",
      "proficiencyLevel": "BEGINNER | INTERMEDIATE | ADVANCED | EXPERT",
      "yearsOfExperience": "number | null"
    }
  ],
  "experiences": [
    {
      "companyName": "string",
      "jobTitle": "string",
      "employmentType": "FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP | FREELANCE",
      "location": "string | null",
      "isCurrent": "boolean",
      "startDate": "string | null (YYYY-MM-DD | YYYY-MM | YYYY)",
      "endDate": "string | null (YYYY-MM-DD | YYYY-MM | YYYY)",
      "description": "string | null",
      "skillsUsed": ["string"]
    }
  ],
  "educations": [
    {
      "institution": "string",
      "degree": "string",
      "fieldOfStudy": "string",
      "gpa": "number | null (on 4.00 scale if present)",
      "startDate": "string | null (YYYY-MM-DD | YYYY-MM | YYYY)",
      "endDate": "string | null (YYYY-MM-DD | YYYY-MM | YYYY)",
      "activities": "string | null"
    }
  ]
}
`.trim();
