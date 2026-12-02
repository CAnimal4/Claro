# Claro Spanish

Claro is a browser based Spanish learning app deployed through Vercel. Students select Spanish 1A, Spanish 1B, or Spanish 2 Honors. The existing Spanish 1 catalog and browser progress belong to Spanish 1B; Spanish 1A starts with an empty class space for the pilot teacher’s materials. Spanish 2 Honors keeps its existing content and browser data.

## Student experience

Students stay anonymous. Practice progress, class selection, study preferences, notifications, and notification history are stored on the current browser/device. Modules and Settings are separate. Students can choose a study activity (standard, flashcards, Type It, multiple choice, or Mix), choose Standard/Easy/Hard difficulty, customize Home density and accent color, choose whether progress/history appear, replay the tour, and request modules for the selected class. First name is optional on module requests. Request receipts are anonymous and stored in this browser, so status changes appear in the student notification center without email or student accounts.

## Teacher and admin dashboards

The path routes `/teacher` and `/admin` serve their static dashboards. Teachers sign in individually and see only assigned classes. Admins invite teachers and assign classes. Student requests wait for the assigned teacher’s approval before admin workflow stages: Requested → In Review → Approved → Created → Tested → Published. Teachers may request modules directly or submit a bulk curriculum outline.

## Backend setup (required for dashboards and requests)

Create a Supabase project, run [`api/schema.sql`](api/schema.sql) in its SQL editor, and add these Vercel environment variables:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (preferred; legacy `SUPABASE_ANON_KEY` is also accepted)
- `SUPABASE_SECRET_KEY` (preferred; legacy `SUPABASE_SERVICE_ROLE_KEY` is also accepted; server only, never expose in client configuration)
- `CLARO_BOOTSTRAP_ADMIN_EMAIL` (the first authenticated user with this email becomes the initial admin)

Requests, approval updates, publishing notices, and teacher announcements are delivered in-app through persistent notification records. Claro does not send request or dashboard email alerts. Supabase Auth handles account sign-in. Teacher setup links are generated in the admin dashboard and shared privately, so no sender domain is needed for onboarding.

After creating the first Supabase Auth user with the bootstrap email, sign in at `/admin`; the server creates the initial admin profile only if there is no admin yet. The admin dashboard can then create teacher setup links and assign their classes. Keep the Supabase secret key in Vercel environment settings only.

## Extensible module content

Every existing lesson generator now passes through a shared study-content adapter before rendering. This gives generated legacy questions and newly published modules the same stable item ID, prompt, answer, accepted-answer aliases, choices, explanation, hint, and difficulty metadata. Study activities consume that common item: Flashcards, Type It, Multiple Choice, Mix, and Standard mode all reuse the same prompt and grading source. The existing curriculum-specific generators remain responsible for choosing the next lesson item and preserving specialized answer rules.

The admin Module Builder creates module definitions with a stable module slug and stable item IDs; advanced JSON entry remains available. Each authored item uses the same `prompt`, `answer`, optional `acceptedAnswers`, `choices`, `correctIndex`, `hint`, `explanation`, and optional `difficulty` (`easy`, `standard`, or `hard`) shape. `api/schema.sql` stores the content as versioned JSON. The admin module API creates drafts; admin publishing makes them available to the assigned class.

## Tally Feedback

The in-app Feedback button opens the existing Tally form at `https://tally.so/r/68grLO` with Feature Request, Module Request, and Report Bug categories. The existing Tally submissions are retained. Module workflow submissions use Claro’s API, not Feedback. Request and workflow notices are in-app; no email sender is used for those updates.

## Teacher onboarding

The admin dashboard creates a one-time Supabase Auth setup link for each teacher and assigns their class access. The admin shares that link with the teacher through a private channel. Teachers set their own password from the link, so Claro does not need an SMTP sender for onboarding. The configured Supabase Auth redirect allowlist must include `https://clarospanish.vercel.app/teacher`.

## Local review

From this directory, run `python3 -m http.server 8765` and open `http://127.0.0.1:8765/`. Static practice can be reviewed without provider credentials. For isolated approval and publishing checks, run `node --test tests/claro-workflows.test.js`. The Vercel routes and server APIs require the configured deployment for authenticated end-to-end checks.
