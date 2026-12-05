# CrisisSense

**A triage desk for the first minutes of a disaster.**

[**Open the live demo**](https://crisissense-gray.vercel.app/) · [Try it locally](#run-locally) · [How it works](#how-it-works)

> **Decision-support prototype.** Use synthetic reports only. Operators verify reports and make every dispatch decision.

## The problem, shown in the app

During floods and cyclones, reports can arrive faster than operators can read them. One message may mix Hindi, Romanized Bengali, and English. Others may leave out a location or repeat an incident someone already reported. An urgent rescue request can get buried between routine supply requests.

### See who needs help first

The severity chart shows how the queue breaks down, and the **Needs human verification** filter surfaces reports that need a closer look. In this simulated queue, North Ferry Ghat ranks **Critical** because the original message says “4 log trapped.” A drinking-water request sits lower in the queue.

![CrisisSense in light mode, showing the severity chart, ranked queue, and a Critical report with highlighted source evidence](docs/screenshots/dashboard-light.jpg)

### Check the evidence before acting

The evidence panel highlights the relevant words in the masked original and keeps missing details, such as injuries, **Unknown**. Operators can compare linked reports, then **Confirm**, **Edit**, or **Reject**. The suggested rescue team and boat are for the operator to consider.

![CrisisSense in dark mode, showing the same ranked queue, report evidence, and operator review controls](docs/screenshots/dashboard-dark.jpg)

## Try it in a minute

1. Open the demo and select **Simulate Night**. Six synthetic reports arrive, including a duplicate and a suspicious message. Replay works without an access code.
2. Select the Critical report for **North Ferry Ghat**. The evidence panel highlights “4 log trapped” in the original message and explains the rank.
3. Open **Needs human verification** to find reports with missing or unclear details. Use **Confirm**, **Edit**, or **Reject** to record your decision.
4. Select **Cyclone Remal data** for a second scenario. The table shows preliminary impact figures for 10 Bangladeshi districts. **Replay Cyclone Remal** uses simulated citizen messages grounded in those districts. Individual headcounts come from the simulated messages. [UNICEF situation report, page 2](https://www.unicef.org/media/157621/file/Bangladesh-Humanitarian-Situation-Report-No.3-%28Cyclone-Remal%29-29-May-2024.pdf#page=2)

## What the desk gives operators

- **A queue they can scan.** Filter by Critical, High, Medium, Low, or verification status. Each report has a ranking reason and access to the original masked message.
- **Evidence they can check.** Gemini extracts the language, location, people affected, injuries, resource needs, urgency, confidence, and a source excerpt. It handles Hindi, Romanized Bengali, English, and mixed-language reports. Missing facts stay unknown.
- **Review they can trace.** Changes recalculate priority and require confirmation. Related reports stay expandable, and the map plots only confirmed locations with operator-entered coordinates.
- **Controls that fit the shift.** Switch between English, Hindi, and Bengali or between Light, Dark, and System themes. Paste a batch or use voice input where the browser supports speech recognition. Queue and review history persist in the same browser profile.

## How it works

```mermaid
flowchart LR
    A[Masked citizen message] --> E[Gemini extractor]
    E --> V[Server validation]
    V --> P[Priority, review flags and resource suggestions]
    P --> D[Browser queue groups related reports]
    D --> H[Operator review]
    E -. API failure .-> M[Manual review]
    V -. Validation failure .-> M
```

| Stage | What it does |
| --- | --- |
| Extract | Sends masked text as untrusted input to Gemini and requests structured JSON. |
| Validate and prioritize | Checks field types and source excerpts, then ranks reports with rules for threats, injuries, and supplies. |
| Deduplicate | Groups reports within 30 minutes when location and incident evidence match. Missing locations prevent grouping. |
| Suggest and audit | Suggests teams and supplies, flags uncertainty or suspicious wording, and records operator decisions. |

The versioned [extraction prompt](prompts/extractor-v2.js) defines each field, requires literal source excerpts, and instructs Gemini to leave ambiguous facts null. Gemini receives the message separately from the prompt and has no tools. Server-side checks in [triage.js](lib/triage.js) reject unsupported excerpts and ambiguous headcounts, and withhold facts from messages with explicit fabrication cues. API or validation failures preserve the masked message for manual review.

**Stack** · Node.js · Native browser JavaScript · Gemini REST API · Vercel · GitHub Actions

## Trust and limits

In the verified production run after the extraction update, the **Trust** panel matched **25 of 25 labelled fields** across five synthetic reports. It found **0 unsupported values among 7 emitted factual values**. These figures describe that fixture run. Live scores can vary, and quota failures can reduce the number of reports scored.

The app masks common phone and email patterns and explicitly labelled names. It renders message text as plain text, uses a same-origin Content Security Policy, and keeps the Gemini key on the server. Voice input may use the browser’s speech service. The public demo is intended for synthetic data.

## Run locally

Requires **Node.js 22+**. There are no package dependencies to install.

```sh
npm start
npm test
```

Open [localhost:3000](http://127.0.0.1:3000) after starting the server. Run the tests in a separate terminal.

For **live Gemini intake**, copy [.env.example](.env.example) to `.env`, set `GEMINI_API_KEY` and a separate `TRIAGE_ACCESS_TOKEN`, then restart the app. Enter the access token as the **Operator access code**. The same code unlocks the Trust panel. Intake supports one to six reports per request, with up to 2,000 characters each.

## Deploy to Vercel

Import the repository from the `main` branch. The included [Vercel configuration](vercel.json) uses the **Other** preset and serves browser assets from `public`. Set `GEMINI_API_KEY`, `GEMINI_MODEL`, and `TRIAGE_ACCESS_TOKEN` in Vercel’s server environment. Keep Gemini billing disabled for the free-tier demo. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

## Deploy to Google Cloud Run

Use a Google Cloud project configured for Cloud Run source deployments. From this directory, run:

```sh
gcloud run deploy crisissense --source . --allow-unauthenticated --min-instances=0 --max-instances=1
```

Store `GEMINI_API_KEY` and `TRIAGE_ACCESS_TOKEN` in Secret Manager and expose them as environment variables for live intake. The public replay works without credentials. Use the resulting service URL in forms that ask for Cloud Run. [Google Cloud deployment guide](https://docs.cloud.google.com/run/docs/quickstarts/build-and-deploy/deploy-nodejs-service)
