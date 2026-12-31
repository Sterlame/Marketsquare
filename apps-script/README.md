# Running Market Square on a Google Sheet

Good for trying it out with friends before moving to Supabase. The sheet holds the data, and a script attached to it answers the site. Do this part on a computer. It takes about five minutes.

1. **Make the sheet.** Create a blank Google Sheet and call it Market Square.
2. **Add the script.** In the sheet, open **Extensions > Apps Script**. Delete what's there, paste in all of [`Code.gs`](Code.gs), and save.
   Can't paste a file that long? `npm run build:loader` prints a short script that fetches this one from the latest commit and checks its fingerprint before running it. To update it later, print it again and replace `COMMIT` and `SUM`.
3. **Run setup.** Pick `setup` in the menu beside **Debug**, then press **Run**. Google asks for permission to edit this one sheet, look things up on the web, and run on a timer. It will also say the app isn't verified, because it's your own script: choose **Advanced**, then **Go to (project name)**.
4. **Publish it.** Choose **Deploy > New deployment**, then the gear and **Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Press **Deploy** and copy the address ending in `/exec`.
5. **Connect the site.** In GitHub, under **Settings > Secrets and variables > Actions > Variables**, add `VITE_APPS_SCRIPT_URL` with that address, then run the **Deploy** workflow again. Or change the address in `src/host/config.ts`, which is what the site uses when that variable isn't set. The address is fine to be public.
6. **Invite people.** Reload the sheet and choose **Market Square > Show invite code**. This link fills the code in for them:

   `https://<you>.github.io/<repo>/#/join/<code>`

## Running it

- **Forgotten password.** In the sheet, choose **Market Square > Help someone who forgot their password**. It gives you a one-time code to pass on.
- **Too many people have the code?** **Market Square > New invite code** stops new sign-ups with the old one. Nobody is signed out.
- **Card details** load while **My stall** is open, and any still missing are picked up every hour.
- **Prices** are checked by themselves for three minutes every hour, dearest cards first. **My stall > Setup > Check prices now** goes faster while that page is open.
- **Updating the script.** Paste in the new `Code.gs`, then **Deploy > Manage deployments > Edit > Version: New version**. A new *deployment* would change the address.
- **Please don't edit the record cells.** They're JSON. To start over, delete the tabs and run `setup` again.

## What to know first

- **You can read everything in the sheet**, including people's decks, trades and notes. Don't share the sheet itself. Passwords are scrambled in the browser before they're sent, so you never see them, but tell people to pick one they don't use elsewhere.
- **It's slower than Supabase.** Google takes a second or two per request. Pages that haven't changed come back quicker.
- **It's for a playgroup,** not the public. Each collection can have up to 20,000 rows, and Google limits how much a free account can run each day.

## Moving to Supabase

Set the Supabase variables from the main [README](../README.md) and the site switches over; Supabase wins if both are set. People create new accounts and upload their ManaBox file again. Decks, dibs, trades and logs stay behind in the sheet unless someone writes an import, so finish open dibs and trades first.
