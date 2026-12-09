# The Little Table

A cafe ordering app built with Next.js, Supabase, and Vercel. Guests must scan their table's QR code to join that table's visit; the menu has no manual table selector. Guests can place multiple orders in one visit, then end it and request one combined bill. The manager sees itemized table bills and can mark them paid and close the visit after all orders are served or cancelled.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Create a Supabase project and follow **Supabase setup** below.
4. Copy `.env.example` to `.env.local` and fill in the project URL, anon key, and service-role key from Supabase project settings.
5. Start the app with `npm run dev`, then open `http://localhost:3000`.

The customer menu is at `/`. Staff sign in at `/staff`; manager and kitchen views are at `/manager` and `/kitchen`.

## Supabase setup

1. For a new Supabase project, run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor. If the project already has the previous cafe orders schema, run [`supabase/table_sessions_migration.sql`](./supabase/table_sessions_migration.sql) instead. The migration adds shared table visits, guest access tokens, staff policies, and realtime updates.
2. In Supabase Authentication settings, disable public sign-ups. Create manager/kitchen accounts yourself in **Authentication → Users**; everyone who can sign in is trusted staff and can view/update orders.
3. Set the three environment variables from `.env.example`. The `SUPABASE_SERVICE_ROLE_KEY` is a server secret: only add it to local `.env.local` and Vercel's server environment variables. Never put it in a `NEXT_PUBLIC_` variable or commit it.
4. Customize the starter menu and prices in [`src/lib/menu.ts`](./src/lib/menu.ts). Amounts are in INR; update the displayed cafe name in the customer and staff headers if desired.

Customer QR scans join or create the active visit for that table. Orders are tied to the visit; ending it sends the manager one itemized bill for all non-cancelled orders. Staff can close and mark the visit paid only after each order is served or cancelled. Customer session tokens are stored hashed in Supabase and are used by server API routes; staff data access is protected by Supabase Auth and row-level security.

## GitHub and Vercel

1. Create a new, empty repository on GitHub.
2. In this folder, run `git init`, `git add .`, and `git commit -m "Build cafe ordering app"`, then add the GitHub repository as `origin` and push the branch.
3. In Vercel, choose **Add New → Project**, import the GitHub repository, and deploy with the Next.js defaults.
4. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Vercel **Project Settings → Environment Variables** for Production (and Preview if needed), then redeploy.
5. Open `/manager` on the deployed site and use **Print table QR codes**. The codes point to the deployed domain and supply the table number for tables 1–20; guests must scan one to order.

The repository is ready to connect, but publishing requires your GitHub/Vercel accounts and Supabase project credentials.

## Checks

```bash
npm run lint
npm run build
```
