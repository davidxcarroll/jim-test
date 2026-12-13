# Firestore security rules

`firestore.rules` is a **proposed** ruleset, checked in for review. It has not
been deployed. The live rules are whatever is set in the Firebase console;
compare against them before deploying.

## What it locks down

- A user's doc and picks can only be changed by that user, by the owner of a
  profile they created (`ownerUid`), or by the admin (`src/utils/admin-user.ts`).
- Nobody but the admin can move a profile to a different `ownerUid` or delete a user.
- Any collection not listed is closed.

## What it leaves open, and why

The API routes and Vercel crons use the browser Firebase SDK on the server,
with no signed-in user. Rules see those requests as anonymous, so these paths
must stay open for the app to keep working:

| Path | Written by |
| --- | --- |
| all reads | crons read every user, pick and recap |
| `users/phil-hardcoded` and its picks | `generate-phil-picks` cron, dashboard |
| `users/{id}/settings/*` | `/api/clipboard-visibility/add-new-user` |
| `weekRecaps/*` | `daily-tasks` and week-recap crons, dashboard |
| `teamColorMappings/*` | `/api/team-colors/init` |

Open reads also mean anyone with the public Firebase config can read every
user doc, including the `email` field.

To close these, move the server code to the Firebase Admin SDK (which ignores
rules) with a service-account key in Vercel, then tighten each path to
signed-in or admin-only.

## Deploying

```
npx firebase-tools deploy --only firestore:rules --project <project-id>
```
