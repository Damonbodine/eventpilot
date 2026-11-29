# EventPilot

Event management for nonprofits: events, ticketing and registration, check-in, speakers, sponsors, venues and reports, plus a public event browser.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Admin:** everything, including the Team page where roles are set.
- **EventCoordinator / Coordinator:** create and run events assigned to them.
- **Volunteer:** check attendees in.
- **Registrant:** public sign-ups. They can register for published public events at /browse but can't see the staff app.

Anyone can sign up, and new accounts are Registrants. An Admin gives staff their role on the Team page. Only published, public events and their tickets and sessions are visible without a staff role.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@yourorg.org"}' --prod
   ```
   After that, manage everyone else from the app.

npx convex run seed:seedDatabase
