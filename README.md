# Jim's Clipboard

A weekly NFL pick'em for a group of friends. Each week everyone picks the winner of every game, and the clipboard shows who picked what, who's winning the week, and who's leading the season.

Live at [jim-test-five.vercel.app](https://jim-test-five.vercel.app).

## What it does

- **Weekly picks**: pick a winner for every game in the current NFL week (preseason, regular season and playoffs). Picks lock when each game kicks off.
- **The clipboard**: the dashboard shows every player's picks side by side, with live scores and results pulled from ESPN.
- **Phil**: a built-in bot player who always picks the ESPN favorite, so everyone has a baseline to beat. His picks are generated every Wednesday.
- **Stats and recaps**: weekly recaps, season standings, past season champions and per-player stats.
- **Super Bowl picks**: each player picks a Super Bowl winner for the season.
- **Profiles**: players can set a top-10 movie list (searched through TMDb) that shows on their stats card.
- **Email**: magic-link sign-in, welcome emails and a Wednesday "make your picks" reminder, sent through Resend.
- **Admin tools**: pick analysis, pick editing, week recap tools, team color mapping and email audience management for admin users.

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router) with React 18 and TypeScript
- [Tailwind CSS](https://tailwindcss.com/)
- [Firebase](https://firebase.google.com/) Auth (email link and password) and Firestore
- [ESPN's public API](https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard) for schedules, scores and odds (no key needed)
- [TanStack Query](https://tanstack.com/query) and [Zustand](https://zustand-demo.pmnd.rs/) for data and client state
- [Resend](https://resend.com/) for email
- [TMDb](https://www.themoviedb.org/) for movie search
- Hosted on [Vercel](https://vercel.com/), with Vercel Cron for scheduled jobs

## Getting started

You need Node.js 18 or newer and npm.

```bash
git clone https://github.com/davidxcarroll/jim-test.git
cd jim-test
npm install
cp env.example .env.local   # then fill in the values below
npm run dev
```

Then open [http://localhost:3100](http://localhost:3100).

### Environment variables

`env.example` lists every variable. The Firebase values in it point at the project's Firebase app. The rest you fill in yourself:

| Variable | What it's for |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase web app config (Auth and Firestore) |
| `RESEND_API_KEY` | Sending email through Resend |
| `RESEND_AUDIENCE_ID` | Optional. Resend audience that new users are added to |
| `TMDB_API_KEY` | Movie search for profile top-10 lists |
| `NEXT_PUBLIC_APP_URL` | Base URL used in email links (`http://localhost:3100` locally) |
| `CRON_SECRET` | Required in production. Protects the cron and email admin API routes (sent as `Authorization: Bearer <secret>`) |
| `ENABLE_EMAIL_TEST` | Optional. Set to `true` to expose `/email-test` in production |

Without `CRON_SECRET` set, the cron routes are open in development and locked in production.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 3100 |
| `npm run build` | Production build (also runs lint and type checks) |
| `npm run start` | Serve the production build on port 3100 |
| `npm run lint` | Run ESLint with the Next.js `core-web-vitals` config |
| `npm run typecheck` | Run the TypeScript compiler with no output |

The `scripts/` folder has one-off Node maintenance scripts (generating Phil's picks, enriching picks with team data, clearing test data, and so on). Read a script before running it, since several of them write to or delete from Firestore.

## Scheduled jobs

Defined in `vercel.json`, both in UTC:

| Route | Schedule | What it does |
| --- | --- | --- |
| `/api/cron/daily-tasks` | Daily at 10:00 | Sends the weekly reminder email on Wednesdays (Pacific) and calculates week recaps |
| `/api/cron/generate-phil-picks` | Wednesdays at 08:00 | Generates Phil's picks for the new week and refreshes last week's |

## How weeks work

Weeks follow ESPN's NFL calendar, which runs Wednesday to Tuesday. Nothing in the app hardcodes season dates. The first season tracked is 2025 (`src/utils/first-season.ts`).

## Project layout

```
src/
├── app/          # Pages and API routes (App Router)
│   ├── api/      # Cron jobs, email, ESPN/TMDb proxies, week recaps
│   ├── admin/    # Admin-only tools
│   ├── dashboard/  pick/  stats/  settings/  users/ ...
├── components/   # UI components (clipboard board, settings panels, stats)
├── hooks/        # Data hooks (current week, NFL data, live games)
├── lib/          # Firebase, ESPN and TMDb clients, email, API auth
├── store/        # Zustand stores
├── types/        # NFL types
└── utils/        # Dates, teams, Phil, season winners, validation
```

## More docs

The repo root has notes on specific systems:

- [`TUESDAY_WEEK_SYSTEM.md`](TUESDAY_WEEK_SYSTEM.md): how weeks are derived from ESPN
- [`PHIL_PICKS_WEDNESDAY_SYSTEM.md`](PHIL_PICKS_WEDNESDAY_SYSTEM.md): how Phil's picks are generated
- [`PICK_ENRICHMENT_GUIDE.md`](PICK_ENRICHMENT_GUIDE.md): storing team data on picks
- [`AUDIENCE_MANAGEMENT_GUIDE.md`](AUDIENCE_MANAGEMENT_GUIDE.md) and [`DOMAIN_VERIFICATION_GUIDE.md`](DOMAIN_VERIFICATION_GUIDE.md): Resend setup
- [`USER_ORDER_FEATURE.md`](USER_ORDER_FEATURE.md), [`NEW_USER_VISIBILITY_FEATURE.md`](NEW_USER_VISIBILITY_FEATURE.md), [`TEAM_COLOR_MAPPING_ADMIN.md`](TEAM_COLOR_MAPPING_ADMIN.md): clipboard settings
- [`NETWORK_ERRORS_GUIDE.md`](NETWORK_ERRORS_GUIDE.md): handling ESPN and network failures

`LIVE_GAMES_README.md` dates from an earlier baseball version of the app and doesn't describe the current NFL code.
