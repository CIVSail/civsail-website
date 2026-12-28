# CIVSail

Tools, guides and career resources for U.S. merchant mariners: [civsail.com](https://www.civsail.com).

Built with Next.js, Supabase and Vercel. Project context and engineering standards are in [CLAUDE.md](CLAUDE.md).

## Run it locally (with a test database)

Local development uses **your own test Supabase project with made-up data**. The live database holds real mariners' records, so never point your local site at it.

1. **Install.** Node 22 or newer, then:
   ```bash
   npm install
   ```
2. **Create a test Supabase project.** On your own Supabase account: New project, region **us-east-1** (same as live).
3. **Build the database.** In the test project's **SQL Editor**, run these two files in order:
   1. [`supabase/test-setup/schema.sql`](supabase/test-setup/schema.sql): tables, functions and security rules (no data)
   2. [`supabase/test-setup/storage.sql`](supabase/test-setup/storage.sql): private file storage

   If `schema.sql` errors on `pgjwt`, delete that one `CREATE EXTENSION` line near the top and run it again (newer projects don't support it).
4. **Add your keys.** Copy [`.env.example`](.env.example) to `.env.local` and fill in the two required values from the test project (**Connect → App Frameworks → Next.js**). Everything else is optional; a blank key only turns off that feature (maps, document reading, emails...).
5. **Start the site:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
6. **Make a test user.** New sign-ups are paused, so in the test project go to **Authentication → Users → Add user**, use a made-up email and tick **Auto Confirm User**. Then sign in at `/login`.

**Expected on a fresh test database:** the ports page shows 0 ports and the map errors without a Mapbox key. That's normal: the test database starts empty.

## Working on the code

- Branch from `dev` and open pull requests into `dev`. Never push to `main`: it deploys the live site.
- Use made-up data only. Keep keys and real documents out of the repo and chat.
- Database and security changes on the live project need Alec's approval.
- Keep `supabase/test-setup/schema.sql` in step with live: when a live change lands, update the file in the same pull request.
