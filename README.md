# AI Career Coach (aicareercoach.net)

Skaiy, an AI career coach that remembers you, with the tools around it (resume writer and tailoring, cover letter writer, the Compass, LinkedIn and outreach writers, planner, notes, a career direction report), sold as a $25-a-month membership. Members can add paid 60-minute online sessions with a human career coach, booked from inside the app. By Purposefields.

This branch is a standalone product. It carries the Skaiy and tools stack from the New Page program (the `vikashan` repo) and sells the human coach by the hour. The four-week program is sold too, as the Do With Life program (see below). `main` still holds The Compass, the earlier standalone tool.

## What's here

| Path | What it does |
|---|---|
| `index.html` | The home page, which the ads also point at. `/join` pays, `/demo` is the no-sign-up demo. |
| `app/` | The member app: Today, Coach (Skaiy), Tools, Me. Plain HTML, CSS and JS, no build step. |
| `join/`, `demo/`, `memory/`, `admin/` | Paying, the demo, the memory page linked from retention emails, and the admin (members, demo feedback, the content editor, "Is everything working?"). `admin/bookings.html` manages the human coach's availability and bookings. |
| `api/newpage/*.js` | Serverless endpoints (Vercel). `app.js` is the member endpoint; `checkout.js` sells the membership and the four-week program; `scholarship.js` takes applications for its free places; `members.js`, `health.js` are admin. Crons: `reminders`, `retention`, `programmail`, `applycheck` (Sunday note about the week's applications, for members who turned it on), `alerts` (hourly: new listings from Adzuna scored for fit, see below). |
| `extension/` | The browser helper (Chrome and Edge extension) for Seek and Indeed forms: fit verdict, documents into the form, standard and drafted answers, logging. Fills; never submits. Paired from Tools, Applications; served by `api/newpage/extension.js`. See `extension/README.md`. |
| `lib/newpage-apply.js`, `app/apply.js` | The application log: what a member applied for and what came back. Logged from the end of the tailor and cover letter flows or by hand under Tools, Applications; the week's count is on Today. Skaiy knows where the member is with applying (worked out in code, not guessed), offers help once at the right moment, respects a no, and has an Applying focus plus tools to log and update applications when the member says so. Plan for the rest of this work: `docs/APPLY_PLAN.md`. |
| `api/newpage/resume.py`, `docx.py`, `api/_py/` | Python: the resume agent, the Word builders, usage limits. |
| `api/bookings`, `api/availability.js`, `api/session-types.js`, `api/admin/*` | The booking engine for sessions with the human coach. |
| `api/webhooks/stripe.js` | Stripe: membership paid, renewed, cancelled; sessions bought. |
| `lib/` | Everything shared: Skaiy's prompts and principles, memory encryption, usage caps, emails, Stripe. |
| `content/` | The program content modules Skaiy and the content editor still reference. `start-dates.js` holds the program's start dates. |
| `sql/` | Supabase schema: `schema.sql` (bookings) then `newpage.sql` (members, docs, memory, usage). `apply-migration.sql` is the Apply work's part of `newpage.sql` on its own, for a database that already has the rest. |
| `tests/` | `npm test` (Node) and `python3 -m unittest discover -s tests/py`. |

## The four-week program (Do With Life)

`program.dowithlife.com` (`dwl/program/`; `dowithlife.com/program` sends people there) sells the four-week program, which used to be New Page in the `vikashan` repo: $250 for four weeks and one session with a human coach (it was $500), extra sessions $150, and $250 for another month with another session. The page is always light, even on a device set to dark. It is always branded Do With Life, and its emails come from Do With Life. The coach is never named: write "a human coach".

- **The ads’ page.** `program.dowithlife.com/start` (`dwl/program/start`) is where the program’s ads go. `?v=direction`, `paths`, `life` or `start` carries on from that ad’s headline. Its four weeks come from `content/plans.js`, and a test checks they still match. It isn’t for search engines. Visits, paths opened and taps on Join are counted as `program_view`, `program_path` and `program_join` in `newpage_events`.
- **Start dates.** Every second Saturday at 10am, Sydney time, from Saturday 9 January 2027. Change `START` in `content/start-dates.js`; the page, the checkout, the emails and the app all follow it.
- **Joining.** `/join?plan=program`, by card or with a scholarship code. Buyers join the next start, can use Skaiy and the tools straight away, and have access until four weeks after the start. Paying uses its own Stripe kind, `newpage_program`, so it can't be mixed up with the older New Page site's payments. A $25 member who joins the program stops being charged the $25.
- **Preview deployments** show the pages only. The database, Stripe and email settings exist for Production alone, so sign-in, joining and the scholarship form fail on a preview. If those settings are ever added to Preview, the checkout still refuses to take a payment or use a code there, unless Stripe has its test key.
- **Emails.** The welcome email gives the start date. People with a quiz or check-in result get the daily emails from the start date; the others get "starts today" that morning. After that: "book your session", a check-in if someone without a result goes quiet, and "one more month" near the end. People who took the quiz on Do With Life and haven't joined are offered the program in their plan email and the daily ones (`programBox` in `lib/newpage-emails.js`).
- **Scholarships.** Five free places a month. The form on the page saves to `newpage_scholarships` and emails `ADMIN_EMAIL`. Approve by setting `status` and `decided_at` there, then send a code from Admin, Scholarship codes.

## Deploy

1. **Vercel.** New project from this repo, production branch `main`. Root is the repo. Leave the Framework Preset on **Other**. Vercel may auto-detect Python from `requirements.txt` and then fail the build with `PYTHON_ENTRYPOINT_NOT_FOUND`; `vercel.json` sets `"framework": null` to prevent that, so each `api/*.py` file stays its own function. Python functions need the Python runtime (Vercel picks it up from the `.py` files).
2. **Supabase.** New project. Run `sql/schema.sql`, then `sql/newpage.sql`, in the SQL editor.
3. **Stripe.** A webhook to `https://aicareercoach.net/api/webhooks/stripe` for `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`. Turn on the Customer Portal (Settings, Billing, Customer portal).
4. **Resend.** Verify `aicareercoach.net` and set `FROM_EMAIL` on it.
5. **Environment variables** (Vercel, Production):

| Variable | What |
|---|---|
| `NEXT_PUBLIC_URL` | `https://aicareercoach.net` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY` | From the Supabase project |
| `JWT_SECRET` | Long random string; signs member and admin sessions |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` | Admin sign-in. Hash with `npm run generate-hash -- 'your password'` |
| `ANTHROPIC_API_KEY` | Skaiy and the writers |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Early alerts: new job listings from Adzuna's Australian API, checked hourly for members who set roles under Tools, Applications. Without them the alerts cron does nothing. `ALERTS_MODEL_BUDGET` (default 25) caps fit-scoring model calls per run; `NEWPAGE_FIT_MODEL` picks the model (default: the coach model). |
| `NEWPAGE_WRITER_MODEL`, `RESUME_MODEL` | Optional. `claude-sonnet-5-5` keeps the writers cheap; default is Opus |
| `TRIAL_DAYS` | Free trial on the membership, card taken at checkout. Default 7; 0 switches it off and the pages say $25 a month |
| `NEWPAGE_MEMORY_KEY` | 32 random bytes, base64. Encrypts Skaiy's memory. `openssl rand -base64 32` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | From Stripe |
| `RESEND_API_KEY`, `FROM_EMAIL`, `FROM_NAME` | Email |
| `CRON_SECRET` | Vercel sets this for crons |
| `GOOGLE_*` | Optional: the human coach's Google Calendar, for busy times and invites (see `lib/google-calendar.js`) |

6. In the admin, press **Is everything working?** It checks every table, column, key and service and names what's missing.

## The landing page and ads

`index.html` is the home page, and the page ads land on. It is built to convert and leads with Skaiy: the hero shows a conversation with Skaiy and what it remembers, with two ways in beside it (the free week at `/join`, or "Talk to Skaiy now, no sign-up" at `/demo`) and the reassurances next to the buttons. Under that: Skaiy and psychological coaching, a second call to action, the tools Skaiy works with (resume and cover letters, the Apply extension, interview coaching, the Compass) each drawn in HTML, three steps to start, the price and the objections. The Apply extension carries a "Coming to the Chrome Web Store" tag (`.soon`); remove it once the extension is published. There are no testimonials yet because none are real; add them under the hero when there are. The default headline leads with the coach that knows you. Each ad angle has its own headline: send traffic to `/?v=resume`, `/?v=direction`, `/?v=stuck` or `/?v=interview`, so the ad's promise and the headline match. The variant travels to the thank-you page and is sent with the conversion event.

The demo (`/demo`) is the product in miniature. The visitor gets an empty 24-hour member and Skaiy opens the conversation: it asks who they are and what is on their mind, follows what they say, and saves notes as it goes, which the visitor watches appear under "What Skaiy knows about you". "Keep what Skaiy knows" takes a name and email to Stripe; the paid checkout turns that same member into the paid one (`demo_member` in the Stripe metadata, `applyCheckout`), so Skaiy's memory of them carries over. While they pay, the demo is kept alive for up to three hours, and never past 36 hours from when it started. Access ends after 24 hours; how long the chat itself is held is below. Limits are in `lib/newpage-demo-config.js`.

The Skaiy ads open `/try`: one question ("What’s in the way right now?", `NEEDS` in quiz-logic.js) and each answer gets its own help, the same as on the Do With Life quiz (`try/steps.js`): "can’t get started" opens Skaiy in Action; a setback shows support numbers, then Reducing the charge or CBT; the job hunt asks which part is hardest, then a resume or cover letter reads a pasted ad (`job_ad` in api/newpage/demo.js) and opens that writer, while applications and interviews open a chat (`JOB_FOCUS` in lib/newpage-demo-config.js); "don’t know" starts step 1 of the Compass on the page (five values, `content/values.js`) and opens the Compass with them in it. We never suggest a direction ourselves: that is the Compass’s job. The Compass is split in two (`content/compass.js`): steps 1 to 5 are open to anyone with a free kit or a free chat, and steps 6 to 10 and the Career Direction Report come with membership. The server holds the line (`isFreeVisitor`, `saveFreeCompass`), and `app/join-card.js` is the way through: joining keeps the same member, so their Compass carries on at step 6. Action and CBT end in a card the visitor can email to themselves (`save_card`). After three replies it offers to email a link back. Visitors’ access ends after 24 hours, but new free chats are kept for 90 days (`demo_keep_until`) and can be read in the admin under Demo and feedback, as the privacy page says. Members’ chats never appear there. Older demos, and test demos, are still deleted when their time is up.

Conversion tracking: put your ids in `track.js` (`ga4`, `meta`, or a Google Ads `gadsLabel`). It fires `begin_checkout`/`InitiateCheckout` on the start buttons and `purchase`/`StartTrial` on the join thank-you page. With the ids empty nothing loads.

## Search engines

Each page has one real address: `https://www.aicareercoach.net/…` for AI Career Coach, `https://dowithlife.com/…` for Do With Life. `middleware.js` sends duplicates there and serves each site its own `robots.txt` and `sitemap.xml` (the Do With Life ones are in `dwl/`). A new public page needs a title, a description, a `canonical` link and a line in its site's sitemap; `tests/seo.test.js` checks them. `.vercelignore` keeps internal notes off the live site.

## Prices

In `lib/newpage-pricing.js`: `toolsCents` is the membership ($25), `hourCents` the human coach session ($150 an hour, up to `maxHours` at a time). Caps per month are in `lib/newpage-usage.js`. `docCents` is the $1 a free visitor pays for one finished cover letter (paid before any AI runs, `lib/newpage-passes.js`) or for the Word file of one resume, each with up to three rounds of changes. Resumes are written and shown as a picture for free first: `api/_py/np_usage.py` holds how many are free per visitor and per day (`FREE_STEPS`, `FREE_DRAFTS_A_DAY`), and `api/_py/resume_image.py` draws the picture. `app/pass.js` offers the $1 beside the free trial. Paying keeps their access open for 7 days. It needs the last block of `sql/newpage.sql` in the database.

## Tests

```bash
npm install
npm test
python3 -m unittest discover -s tests/py
```

`tests/e2e/` drives the member app in a real browser against the real member endpoint over the in-memory database (needs Playwright, not part of `npm test`): `node tests/e2e/server.mjs &` then `node tests/e2e/apply.mjs` or `node tests/e2e/demo.mjs` (the demo at a computer and a phone width, with a scripted Skaiy and a stub Stripe; restart the server between runs, as the demo allows 5 starts an hour per address). `npm test` also runs `extension/tests`, which load the content scripts into a small DOM (linkedom) against saved form pages. Handler tests run against an in-memory Supabase (`tests/helpers/fake-supabase.js`), installed on `globalThis.__fakeSupabase` before `lib/supabase.js` is imported, so no database or network is needed.
