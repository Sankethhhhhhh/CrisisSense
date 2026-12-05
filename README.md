# Disaster Report Triage

**Status:** Local prototype. Deployment URL and public GitHub URL are pending.

> This is a decision-support prototype, not a real emergency service. Operators make all verification and dispatch decisions.

## Problem

During floods, cyclones, and other disasters, control rooms receive more citizen reports than operators can review quickly. A single message can mix Hindi, Romanized Bengali, and English. Reports can contain typos, emoji, missing locations, duplicate sightings, or prank claims. Operators need to see what requires immediate attention, why it was ranked that way, and what they still need to verify.

## Operator workflow

1. Paste a single message or submit a batch. Each report receives its own result, including when some messages in the batch fail.
2. Review the queue in Critical, High, Medium, and Low priority order. Each card shows its ranking reason, source evidence, and verification status. Within a priority tier, show the oldest reports first.
3. Confirm, Edit, or Reject reports flagged **Needs human verification**. Edits trigger validation and recalculate priority and incident grouping. Keep operator decisions in an audit trail.
4. Review suggested teams and supplies in priority order. The operator handles dispatch outside the app.

## Architecture and proposed tools

The first build uses Node.js 22+ and browser JavaScript with no package dependencies. The server calls Gemini and validates structured responses. The browser holds the queue and review history in memory for the current tab. Refreshing clears the queue. The Next.js/PostgreSQL stack below describes a possible shared, persistent deployment.

### Run locally

1. Run `npm start` and open [the local triage desk](http://127.0.0.1:3000).
2. Load sample messages to exercise manual review. To enable Gemini, copy `.env.example` to `.env` and set `GEMINI_API_KEY` and a strong `TRIAGE_ACCESS_TOKEN`. Enter the access code in the intake panel.
3. Run `npm test` for the Node.js test suite.

For Vercel, import the public repository using the included config. Set the same server environment variables and keep Gemini billing disabled. Publish only a synthetic-data demo.

- **Next.js and TypeScript** for the responsive interface and server routes. Use keyboard-operable controls, visible focus, and text priority labels alongside color.
- **Gemini** for server-side structured extraction. Constrain the response with a schema and validate it again with **Zod** before accepting it.
- **PostgreSQL** for reports, incident groups, operator decisions, and audit events. Keep access to the operator queue authenticated.
- **Vitest** for pipeline and validation tests and **Playwright** for operator workflows. Use **GitHub Actions** for CI and target **Vercel** for deployment.

### Free deployment

- Use [Vercel Hobby](https://vercel.com/docs/plans/hobby) for the personal, non-commercial demo and [Neon Free](https://neon.com/blog/neon-free-plan-1-gb-per-project) for PostgreSQL. Use the included hosting URL.
- Use an eligible model on the [Gemini API free tier](https://ai.google.dev/gemini-api/docs/pricing) with billing disabled. Cap submissions and route reports to manual review when the API quota runs out.
- Use synthetic reports for the public prototype and labelled tests. Free-tier Gemini inputs may be used to improve Google's products.
- Use a static resource list. For the optional map, plot operator-confirmed coordinates on a bundled regional map to avoid a geocoding or tile API dependency.

### Pipeline and prompt structure

| Stage | Responsibility |
| --- | --- |
| Extractor | Use Gemini to identify language, location, number of people, injuries, resources needed, reported urgency, confidence, and extraction reason. Attach source excerpts to factual fields. |
| Prioritizer | Apply deterministic rules. Immediate threats to life rank Critical, serious time-sensitive needs rank High, urgent needs without immediate danger rank Medium, and informational reports rank Low. Keep unresolved reports visible for verification. |
| Deduper | Group reports only when both contain compatible location evidence and their incident type and timing align. Keep ambiguous matches separate and preserve each linked report. Never merge reports with missing location evidence. |
| Planner | Map incident needs to suggested teams and supplies, ordered by priority. |
| Auditor | Check schema validity and evidence, flag unclear or suspicious reports and low-confidence extractions, and record the stage versions and any operator overrides. |

The Gemini prompt lives in `prompts/extractor-v1.js`. The deterministic rules in `public/rules.js` are versioned together as `rules-v1`. The extraction prompt defines field meanings and null handling. The server passes the masked citizen message separately as untrusted input. Model confidence is a review signal.

The current deduper groups only matching normalized reports with location evidence. PII masking covers common phone, email, and explicitly labelled name patterns. Literal source checks catch invented text. Operators still need to verify that Gemini assigned each excerpt to the right field.

## Data handling and failure recovery

- Unknown factual fields stay `null`. Require supporting text for accepted model-extracted facts and send ambiguous fields for operator review. Build ranking reasons from accepted evidence and the rule applied. Source excerpts support verification of what was reported, while operator review determines whether the claim is credible.
- Mask personal identifiers before sending messages to Gemini and before storing, displaying, or logging report text. Preserve incident location evidence needed for response and restrict access to the operator queue. Store Gemini credentials in server-only environment variables.
- Limit batch and message sizes, rate-limit submissions, and render citizen and model text as plain text. Treat instructions embedded in reports as data and give Gemini no tools or dispatch permissions.
- On timeouts, rate limits, or invalid model responses, preserve the masked report in the manual review queue. Leave unsupported fields unknown, show the processing status, and allow retry or manual triage.

## Tests and acceptance

- Cover mixed-language messages, Romanized Bengali, typos, emoji, missing locations and counts, ambiguous incidents, and suspicious reports.
- Verify that missing locations prevent merging, Critical reports stay visible when flagged, and Confirm, Edit, and Reject produce consistent queue and audit updates.
- Exercise prompt injection, XSS rendering, PII masking, API failures, and batch partial failures. Check keyboard navigation and mobile layouts.
- Use a labelled test set to measure field accuracy and unsupported assertions as a share of emitted factual values. Target zero unsupported assertions on the test set and report the sample size alongside the result.

## 24-hour delivery plan

| Time | Milestone |
| --- | --- |
| Hours 0–8 | Build single and bulk intake, Gemini extraction, schema validation, and the ranked queue. |
| Hours 8–16 | Add operator actions, deduplication, resource suggestions, audit history, and manual fallback. |
| Hours 16–24 | Run tests, check accessibility and mobile layout, deploy, and publish the public GitHub repository. Add verified links and setup instructions here. |

After the core workflow passes acceptance, add the live dashboard with **Simulate Night** replay, a **Trust** panel with labelled-set accuracy and hallucination rate, Hindi and Bengali UI, voice input, and a map that plots only operator-verified locations.
