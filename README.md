# CrisisSense

[Open the live demo](https://crisissense-gray.vercel.app/)

CrisisSense is a disaster-report triage desk for control-room operators. It turns single or bulk citizen messages in Hindi, Romanized Bengali, English, or mixed language into a ranked queue with evidence and a reason for each priority.

> This is a decision-support prototype, not a real emergency service. Use synthetic reports only. Operators make all verification and dispatch decisions.

## Run locally

1. Install Node.js 22 or newer. Run `npm start` and open [the local desk](http://127.0.0.1:3000).
2. Select **Simulate Night** for a replay of six labelled reports, including a duplicate and a suspicious report. Replay requires no credentials or network calls.
3. For live extraction, copy `.env.example` to `.env`. Set a Gemini API key from a free-tier project and set a strong, separate `TRIAGE_ACCESS_TOKEN`. Restart the server, then enter that access code in the intake panel. The app accepts up to six reports per request and 2,000 characters per report.
4. Run `npm test`.

### Historical replay

Open **Cyclone Remal data** to see 10 district rows transcribed from the [UNICEF Bangladesh situation report, 29 May 2024, page 2](https://www.unicef.org/media/157621/file/Bangladesh-Humanitarian-Situation-Report-No.3-%28Cyclone-Remal%29-29-May-2024.pdf#page=2). The table reproduces preliminary Government of Bangladesh SOS figures. **Replay Cyclone Remal** plays six simulated citizen messages using districts from that report. District aggregates remain in the source table and never populate a message's people count. The Trust panel continues to score the separate labelled fixtures.

## Operator workflow

- Paste one report per line or use voice input in a browser that supports speech recognition. The browser may use its speech service. Review the transcript before submitting.
- Review the Critical, High, Medium, and Low queue, including flagged reports. Every card includes the masked message, extraction fields, and a ranking reason.
- Confirm, Edit, or Reject a report. Edits recalculate its priority and require confirmation. The review history records operator actions. The queue persists across refreshes and syncs between tabs on the same browser profile and origin.
- Enter verified latitude and longitude in **Edit**, then **Confirm** to plot the report. The coordinate map provides links to OpenStreetMap for geographic context. Rejected reports and pending edits are excluded.
- Use the language selector for English, Hindi, or Bengali controls. Citizen messages and their excerpts remain in the original language.
- Choose Light, Dark, or System in the theme selector. The browser remembers the preference.

## Architecture

The application uses Node.js, native browser modules, the Gemini REST API, the built-in Node.js test runner, and GitHub Actions. Vercel serves the static browser assets and the server-side intake function. Each browser profile has its own queue and review history.

| Stage | Versioned component | Responsibility |
| --- | --- | --- |
| Extractor | `prompts/extractor-v2.js`, `lib/triage.js` | Mask common personal identifiers, pass the report as untrusted content, request structured JSON from Gemini, and validate the response against the masked source. |
| Prioritizer | `public/rules.js` | Rank by documented threat, injury, and resource signals. Explain the rule and keep uncertain reports visible. |
| Deduper | `public/rules.js` | Group reports within 30 minutes when their locations and incident evidence match. Keep reports with unknown locations, conflicting fields, or materially different text evidence separate. |
| Planner | `public/rules.js` | Suggest teams and supplies in queue order. The operator handles dispatch outside the app. |
| Auditor | `public/rules.js` | Flag missing fields, suspicious wording, low confidence, and AI failures. Record operator decisions and stage versions. |

The prompt defines field semantics, null handling, and literal evidence requirements. Gemini sees the masked message separately from the system instruction and has no tools. The server verifies response shape, types, confidence bounds, and source excerpts. An unsupported response or API failure goes to manual review with unknown fields left null. Source matching limits invented text. Operators still verify that an excerpt belongs in its assigned field and that the reported claim is credible.

## Trust and security

The **Trust** panel runs five labelled synthetic messages through the live API. It shows field accuracy over the labelled fields and hallucination rate as unsupported non-null factual values divided by emitted factual values on the fixture. Results include denominators and extraction coverage. The suite includes multilingual text, missing evidence, and a suspicious prompt. A passing fixture measures performance on those examples.

API secrets stay on the server. Git ignores `.env`. The intake access code gates live AI requests, report text is rendered as text, and the app uses a same-origin Content Security Policy. PII masking covers common phone and email patterns and explicitly labelled names. Queue storage is local to the browser and should contain synthetic data only.

## Vercel deployment

Use [Vercel Hobby](https://vercel.com/docs/plans/hobby) for the personal, non-commercial demo and the [Gemini API free tier](https://ai.google.dev/gemini-api/docs/pricing) with Gemini billing disabled. Use synthetic reports with the free API. Gemini quota failures fall back to manual review.

Import [CrisisSense](https://github.com/Sankethhhhhhh/CrisisSense) from GitHub with **Other** as the framework and `public` as the output directory. The included `vercel.json` sets those defaults. Add `GEMINI_API_KEY`, `GEMINI_MODEL`, and `TRIAGE_ACCESS_TOKEN` as server environment variables, then deploy the `main` branch. Verify replay, authenticated live intake, and unauthenticated rejection on the deployment.
