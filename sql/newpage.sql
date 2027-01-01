-- New Page quiz (Phase 1). Run once in the Supabase SQL editor.

-- Quiz sign-ups can now join the mailing list. Skipped if the site's main
-- tables (sql/schema.sql) haven't been created yet;
-- run this file again after creating them.
DO $$
BEGIN
  IF to_regclass('public.subscribers') IS NOT NULL THEN
    ALTER TABLE subscribers DROP CONSTRAINT IF EXISTS subscribers_source_check;
    ALTER TABLE subscribers ADD CONSTRAINT subscribers_source_check
      CHECK (source IN ('booking','footer_form','followup','manual','quiz'));
  END IF;
END $$;

-- One row per "Send my plan". A retake marks earlier rows for the same email
-- as superseded, so only the latest result gets follow-up emails.
CREATE TABLE IF NOT EXISTS newpage_leads (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  email text NOT NULL,
  name text,
  answers jsonb NOT NULL,
  personal jsonb DEFAULT '{}',
  quadrant text NOT NULL CHECK (quadrant IN ('recharge','explore','unstick','launch')),
  clarity integer NOT NULL,
  capacity integer NOT NULL,
  burnout boolean DEFAULT false,
  low_mood boolean DEFAULT false,
  struggling boolean DEFAULT false,
  intro_call_offered boolean DEFAULT false,
  intent text DEFAULT 'plan' CHECK (intent IN ('plan','waitlist')),
  wants_program boolean DEFAULT false,
  opt_in boolean DEFAULT false,
  stay_subscribed boolean DEFAULT false,
  source jsonb DEFAULT '{}',
  session_id text,
  unsubscribe_token text UNIQUE NOT NULL,
  plan_sent_at timestamptz,
  last_followup_day integer DEFAULT 0,
  superseded boolean DEFAULT false,
  unsubscribed_at timestamptz,
  converted_at timestamptz,          -- set when they buy New Page or book a call
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_leads_email_idx ON newpage_leads (email);
CREATE INDEX IF NOT EXISTS newpage_leads_followup_idx ON newpage_leads (created_at)
  WHERE superseded = false AND opt_in = true AND unsubscribed_at IS NULL AND converted_at IS NULL;

-- Anonymous funnel events: views, starts, each answer, results, clicks.
CREATE TABLE IF NOT EXISTS newpage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id text,
  event text NOT NULL,
  question text,
  idx integer,
  quadrant text,
  place text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  ref text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_events_created_idx ON newpage_events (created_at);
-- Which ad a visit came from (the utm_content tag on the ad's link).
ALTER TABLE newpage_events ADD COLUMN IF NOT EXISTS utm_content text;

-- Scholarship applications. Vik sets status to 'approved' or 'declined' and
-- decided_at; the form closes after 5 approvals in a calendar month.
CREATE TABLE IF NOT EXISTS newpage_scholarships (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  about text NOT NULL,
  situation text NOT NULL,
  quadrant text,
  status text DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  decided_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Only the server (service key) touches these tables.
ALTER TABLE newpage_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_scholarships ENABLE ROW LEVEL SECURITY;

-- Funnel by step for the last 30 days (sessions reaching each step).
CREATE OR REPLACE VIEW newpage_funnel_30d AS
SELECT event, count(DISTINCT session_id) AS sessions
FROM newpage_events
WHERE created_at > now() - interval '30 days'
GROUP BY event;

-- Drop-off by question for the last 30 days.
CREATE OR REPLACE VIEW newpage_dropoff_30d AS
SELECT idx AS question_number, question, count(DISTINCT session_id) AS sessions_answered
FROM newpage_events
WHERE event = 'answer' AND created_at > now() - interval '30 days'
GROUP BY idx, question
ORDER BY idx;

-- "Tell me when it opens" from the program page (people who haven't taken
-- the quiz), and when each person was sent the launch email.
CREATE TABLE IF NOT EXISTS newpage_waitlist (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  email text UNIQUE NOT NULL,
  name text,
  source jsonb DEFAULT '{}',
  unsubscribe_token text UNIQUE NOT NULL,
  launch_notified_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE newpage_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_leads ADD COLUMN IF NOT EXISTS launch_notified_at timestamptz;

-- ── New Page member app (/newpage/app) ───────────────────────────
-- Members sign in with an emailed link. Access is granted from
-- newpage/admin (or, later, by the New Page checkout).
CREATE TABLE IF NOT EXISTS newpage_members (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  email text UNIQUE NOT NULL,
  name text,
  status text DEFAULT 'active' CHECK (status IN ('active','paused','ended')),
  source text DEFAULT 'manual' CHECK (source IN ('purchase','scholarship','manual')),
  quadrant text CHECK (quadrant IN ('recharge','explore','unstick','launch')),
  answers jsonb,
  personal jsonb DEFAULT '{}',
  lead_id uuid,
  plan_started_at timestamptz DEFAULT now(),
  session_booked boolean DEFAULT false,
  last_login_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS newpage_progress (
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  week integer NOT NULL,
  step integer NOT NULL,
  done_at timestamptz DEFAULT now(),
  PRIMARY KEY (member_id, week, step)
);

CREATE TABLE IF NOT EXISTS newpage_tasks (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  title text NOT NULL,
  due date,
  done boolean DEFAULT false,
  source text DEFAULT 'you' CHECK (source IN ('you','coach')),
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_tasks_member_idx ON newpage_tasks (member_id);

CREATE TABLE IF NOT EXISTS newpage_checkins (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  clarity integer NOT NULL,
  capacity integer NOT NULL,
  quadrant text NOT NULL,
  answers jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_checkins_member_idx ON newpage_checkins (member_id, created_at);

CREATE TABLE IF NOT EXISTS newpage_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_messages_member_idx ON newpage_messages (member_id, id);

CREATE TABLE IF NOT EXISTS newpage_memory (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  note text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_memory_member_idx ON newpage_memory (member_id);

ALTER TABLE newpage_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_memory ENABLE ROW LEVEL SECURITY;

-- ── Member app tools: specialist coaches, planner, Compass, resume ──
ALTER TABLE newpage_messages ADD COLUMN IF NOT EXISTS coach text NOT NULL DEFAULT 'career';
CREATE INDEX IF NOT EXISTS newpage_messages_coach_idx ON newpage_messages (member_id, coach, id);

ALTER TABLE newpage_tasks ADD COLUMN IF NOT EXISTS block_start time;
ALTER TABLE newpage_tasks ADD COLUMN IF NOT EXISTS block_mins integer;
ALTER TABLE newpage_tasks ADD COLUMN IF NOT EXISTS goal_id uuid;
ALTER TABLE newpage_tasks DROP CONSTRAINT IF EXISTS newpage_tasks_source_check;
ALTER TABLE newpage_tasks ADD CONSTRAINT newpage_tasks_source_check CHECK (source IN ('you','coach','compass'));

ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS reminders boolean DEFAULT true;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS last_reminder_on date;

CREATE TABLE IF NOT EXISTS newpage_goals (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  title text NOT NULL,
  target date,
  done boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_goals_member_idx ON newpage_goals (member_id);

-- One saved state per member per tool: 'compass' answers, 'profile' (resume background).
CREATE TABLE IF NOT EXISTS newpage_tools (
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  tool text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (member_id, tool)
);

-- Resumes and cover letters the member has generated.
CREATE TABLE IF NOT EXISTS newpage_docs (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('resume','cover','report','linkedin','outreach','brief','progress')),
  title text NOT NULL,
  content jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_docs_member_idx ON newpage_docs (member_id, created_at);

ALTER TABLE newpage_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_tools ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_docs ENABLE ROW LEVEL SECURITY;

-- ── Membership length, included sessions, and the members-only session type ──
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS access_until timestamptz;       -- null = no end date
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS sessions_included integer DEFAULT 1;

ALTER TABLE session_types ADD COLUMN IF NOT EXISTS members_only boolean DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS newpage_member_id uuid REFERENCES newpage_members(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_np_member ON bookings(newpage_member_id);

INSERT INTO session_types (name, description, duration_mins, price_min_cents, price_max_cents, is_free, buffer_mins, max_per_day, members_only)
SELECT 'AI Career Coach 1:1 session', 'A 60-minute online session with a human career coach.', 60, 0, 0, true, 15, 5, true
WHERE NOT EXISTS (SELECT 1 FROM session_types WHERE name = 'AI Career Coach 1:1 session');

-- ── Payments and scholarship codes ──
-- One row per Stripe payment we've acted on. The unique session id stops a
-- retried webhook from giving someone a second month.
CREATE TABLE IF NOT EXISTS newpage_payments (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  stripe_session_id text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('join','renew','hours')),
  email text,
  member_id uuid REFERENCES newpage_members(id) ON DELETE SET NULL,
  amount_cents integer,
  hours integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- Scholarship codes: each works once and covers the whole program.
CREATE TABLE IF NOT EXISTS newpage_codes (
  code text PRIMARY KEY,
  note text,
  used_at timestamptz,
  used_by_email text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE newpage_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE newpage_codes ENABLE ROW LEVEL SECURITY;

-- 30 premade codes (five a month for six months), made once. Running this file again adds none.
INSERT INTO newpage_codes (code)
SELECT 'NP-' || upper(substr(h, 1, 4)) || '-' || upper(substr(h, 5, 4)) || '-' || upper(substr(h, 9, 4))
FROM (SELECT encode(gen_random_bytes(6), 'hex') AS h FROM generate_series(1, 30)) t
WHERE NOT EXISTS (SELECT 1 FROM newpage_codes);

-- The program adds more document types (report, LinkedIn, outreach, session brief, progress report).
ALTER TABLE newpage_docs DROP CONSTRAINT IF EXISTS newpage_docs_kind_check;
ALTER TABLE newpage_docs ADD CONSTRAINT newpage_docs_kind_check CHECK (kind IN ('resume','cover','report','linkedin','outreach','brief','progress'));

-- ── Notes: a private place for members to type and work things out ──
CREATE TABLE IF NOT EXISTS newpage_notes (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_notes_member_idx ON newpage_notes (member_id, updated_at DESC);
ALTER TABLE newpage_notes ENABLE ROW LEVEL SECURITY;

-- ── Coach panel: tasks Vik adds, and Vik's private notes on a member ──
ALTER TABLE newpage_tasks DROP CONSTRAINT IF EXISTS newpage_tasks_source_check;
ALTER TABLE newpage_tasks ADD CONSTRAINT newpage_tasks_source_check CHECK (source IN ('you','coach','compass','vik'));
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS coach_notes text;

-- ── Editable content: Vik's edits to the program, library and emailed plans ──
-- One row per edited item. Each row holds only the fields that differ from the original.
CREATE TABLE IF NOT EXISTS newpage_content (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE newpage_content ENABLE ROW LEVEL SECURITY;

-- ── Skaiy's memory: privacy, encryption, retention ──
-- Chats, notes Skaiy keeps, resume, "about me" answers, private notes and shares are
-- stored encrypted (see lib/newpage-crypto.js). data_key is each member's own key,
-- itself encrypted with a master key that lives in Vercel, never here. Deleting it
-- makes that member's encrypted data permanently unreadable.
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS data_key text;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS privacy text;           -- null until they choose
ALTER TABLE newpage_members DROP CONSTRAINT IF EXISTS newpage_members_privacy_check;
ALTER TABLE newpage_members ADD CONSTRAINT newpage_members_privacy_check CHECK (privacy IS NULL OR privacy IN ('private','share','all'));
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS learn boolean DEFAULT true;  -- lets Skaiy keep notes between chats
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS access_ended_at timestamptz;  -- when membership ceased
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS memory_state text DEFAULT 'active';
ALTER TABLE newpage_members DROP CONSTRAINT IF EXISTS newpage_members_memory_state_check;
ALTER TABLE newpage_members ADD CONSTRAINT newpage_members_memory_state_check CHECK (memory_state IN ('active','trash','purged'));
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS memory_trashed_at timestamptz;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS memory_purged_at timestamptz;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS memory_reminder integer DEFAULT 0;  -- last reminder sent: 0, 7, 14 or 30

-- What a member chose to share with Vik (content is encrypted).
CREATE TABLE IF NOT EXISTS newpage_shares (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('chat','context')),
  content text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_shares_member_idx ON newpage_shares (member_id, created_at DESC);
ALTER TABLE newpage_shares ENABLE ROW LEVEL SECURITY;

-- Every time Vik opens something a member has let him see.
CREATE TABLE IF NOT EXISTS newpage_access_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  what text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_access_log_member_idx ON newpage_access_log (member_id, created_at DESC);
ALTER TABLE newpage_access_log ENABLE ROW LEVEL SECURITY;

-- ── Program emails: which ones each member has been sent, and whether they want them ──
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS program_emails boolean DEFAULT true;
CREATE TABLE IF NOT EXISTS newpage_member_emails (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  kind text NOT NULL,
  sent_at timestamptz DEFAULT now(),
  UNIQUE (member_id, kind)
);
ALTER TABLE newpage_member_emails ENABLE ROW LEVEL SECURITY;

-- ── The public demo: throwaway members for 24 hours, and the feedback they leave ──
ALTER TABLE newpage_members DROP CONSTRAINT IF EXISTS newpage_members_source_check;
ALTER TABLE newpage_members ADD CONSTRAINT newpage_members_source_check CHECK (source IN ('purchase','scholarship','manual','demo'));
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_messages integer DEFAULT 0;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_docs integer DEFAULT 0;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_code text;
CREATE INDEX IF NOT EXISTS newpage_members_demo_idx ON newpage_members (source, access_until) WHERE source = 'demo';

-- Free chats started from /try: what they said was in the way, the ad they came from, the email
-- they saved the chat with, and how long the chat is kept for the team to read. A demo with no
-- demo_keep_until (older ones, and test demos) is deleted when its time is up and never shown.
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_need text;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_source jsonb;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_email text;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS demo_keep_until timestamptz;

-- Feedback from demo visitors. The only thing kept after a demo member is swept away.
CREATE TABLE IF NOT EXISTS newpage_feedback (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  demo_id text,              -- the demo member's id, as text, so it survives the member's deletion
  screen text,
  rating integer CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL,
  email text,                -- only if they offer it
  code text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE newpage_feedback ENABLE ROW LEVEL SECURITY;

-- Optional invite codes for the demo. If this table has any active code, the demo asks for one.
CREATE TABLE IF NOT EXISTS newpage_demo_codes (
  code text PRIMARY KEY,
  label text,
  uses integer DEFAULT 0,
  max_uses integer,
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE newpage_demo_codes ENABLE ROW LEVEL SECURITY;

-- ── Skaiy and the tools: the $25-a-month membership ──
ALTER TABLE newpage_members DROP CONSTRAINT IF EXISTS newpage_members_source_check;
ALTER TABLE newpage_members ADD CONSTRAINT newpage_members_source_check CHECK (source IN ('purchase','scholarship','manual','demo','tools'));
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS stripe_customer_id text;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS stripe_subscription_id text;
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS cancel_at timestamptz;   -- set when they cancel; access runs to this date
ALTER TABLE newpage_payments DROP CONSTRAINT IF EXISTS newpage_payments_kind_check;
ALTER TABLE newpage_payments ADD CONSTRAINT newpage_payments_kind_check CHECK (kind IN ('join','renew','hours','tools','tools_month'));

-- Monthly use of Skaiy, the resume writer and the cover letter writer (fair-use limits for tools members).
CREATE TABLE IF NOT EXISTS newpage_usage (
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  month text NOT NULL,          -- 'YYYY-MM', Sydney time
  kind text NOT NULL CHECK (kind IN ('messages','resumes','covers')),
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (member_id, month, kind)
);
ALTER TABLE newpage_usage ENABLE ROW LEVEL SECURITY;

-- ── Tailored resumes (a saved resume adjusted for one job ad), counted separately ──
ALTER TABLE newpage_usage DROP CONSTRAINT IF EXISTS newpage_usage_kind_check;
ALTER TABLE newpage_usage ADD CONSTRAINT newpage_usage_kind_check CHECK (kind IN ('messages','resumes','tailored','covers'));

-- ── Applications ──
-- What a member has applied for and what came back. title, company, url,
-- job_description and notes are sealed with the member's key (newpage-vault.js);
-- status, board, dates, fit and source stay plain so the Today card and the
-- crons can filter on them.
CREATE TABLE IF NOT EXISTS newpage_applications (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  title text NOT NULL,
  company text,
  board text CHECK (board IN ('seek','indeed','linkedin','jora','employer','other')),
  url text,
  job_description text,
  resume_doc_id uuid REFERENCES newpage_docs(id) ON DELETE SET NULL,
  cover_doc_id uuid REFERENCES newpage_docs(id) ON DELETE SET NULL,
  fit jsonb,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('saved','applied','viewed','screening','interview','offer','rejected','withdrawn','no_reply')),
  applied_at date,
  status_at timestamptz DEFAULT now(),
  notes text,
  source text DEFAULT 'member' CHECK (source IN ('member','alert','extension')),
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newpage_applications_member_idx ON newpage_applications (member_id, applied_at DESC);
ALTER TABLE newpage_applications ENABLE ROW LEVEL SECURITY;

-- ── Early alerts ──
-- New listings that fit, found through Adzuna's licensed API or (later) captured from
-- the member's own browser. One row per member per listing. title, company, location,
-- snippet and url stay plain: they are the job board's public text, not the member's.
CREATE TABLE IF NOT EXISTS newpage_alerts (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  title text, company text, location text, salary text,
  url text NOT NULL,
  board text,
  posted_at timestamptz,
  snippet text,
  fit jsonb,
  state text NOT NULL DEFAULT 'new' CHECK (state IN ('new','seen','opened','dismissed','applied')),
  dismiss_reason text,
  source text DEFAULT 'adzuna' CHECK (source IN ('adzuna','capture')),
  created_at timestamptz DEFAULT now(),
  UNIQUE (member_id, external_id)
);
CREATE INDEX IF NOT EXISTS newpage_alerts_member_idx ON newpage_alerts (member_id, state, created_at DESC);
ALTER TABLE newpage_alerts ENABLE ROW LEVEL SECURITY;

-- ── Fit checks and the browser helper ──
ALTER TABLE newpage_usage DROP CONSTRAINT IF EXISTS newpage_usage_kind_check;
ALTER TABLE newpage_usage ADD CONSTRAINT newpage_usage_kind_check CHECK (kind IN ('messages','resumes','tailored','covers','fit','answers','ext'));

-- Pairing tokens for the browser helper (extension). Only a hash is stored; the token
-- itself is shown to the member's browser once. Rotated on every refresh, revocable
-- from the app, gone when the member signs out everywhere or deletes their data.
CREATE TABLE IF NOT EXISTS newpage_extension_tokens (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES newpage_members(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL,
  device text,
  created_at timestamptz DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS newpage_extension_tokens_member_idx ON newpage_extension_tokens (member_id);
ALTER TABLE newpage_extension_tokens ENABLE ROW LEVEL SECURITY;

-- ── Skaiy message top-ups ($10 for 100 messages, one-off) ──
-- Bought credits don't expire and are spent only once the month's allowance is used.
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS message_credits integer NOT NULL DEFAULT 0;
ALTER TABLE newpage_payments DROP CONSTRAINT IF EXISTS newpage_payments_kind_check;
ALTER TABLE newpage_payments ADD CONSTRAINT newpage_payments_kind_check CHECK (kind IN ('join','renew','hours','tools','tools_month','credits'));

-- ── Do With Life members ──
-- Which site a member joined on: 'dwl' (dowithlife.com) or 'aicc' (aicareercoach.net).
-- Their emails and links use that site's name, colours and address.
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS brand text NOT NULL DEFAULT 'aicc' CHECK (brand IN ('aicc','dwl'));

-- Features switched on early for one member, ahead of features.js (e.g. {cover}).
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS early_features text[] NOT NULL DEFAULT '{}';

-- ── One finished resume or cover letter for $1 (free visitors) ──
-- What was bought and used is counted in newpage_usage under the month 'once' (lib/newpage-passes.js).
ALTER TABLE newpage_payments DROP CONSTRAINT IF EXISTS newpage_payments_kind_check;
ALTER TABLE newpage_payments ADD CONSTRAINT newpage_payments_kind_check CHECK (kind IN ('join','renew','hours','tools','tools_month','credits','doc'));
ALTER TABLE newpage_usage DROP CONSTRAINT IF EXISTS newpage_usage_kind_check;
ALTER TABLE newpage_usage ADD CONSTRAINT newpage_usage_kind_check CHECK (kind IN ('messages','resumes','tailored','covers','fit','answers','ext') OR kind ~ '^(pass|try|did)_(resume|cover|compass)(_[a-z]+)?$');

-- ── Left out of the admin numbers and the daily report ──
-- The owner's own accounts and test payments (track.js, ?me=on). Nothing is hidden from the member list.
ALTER TABLE newpage_members ADD COLUMN IF NOT EXISTS uncounted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE newpage_payments ADD COLUMN IF NOT EXISTS uncounted BOOLEAN NOT NULL DEFAULT false;
