# Quick Start

Holocron Standalone can run locally or be hosted on Railway. The Railway
deployment serves the app and sync API together over one HTTPS origin.

## Start locally

Install Node.js 24 or newer, then run:

```powershell
npm ci
npm run build
npm start
```

Open <http://127.0.0.1:41731/>.

The app and bundled catalog work offline. Changes are saved in the browser
profile; use **Options → Backup workspace** to keep an independent JSON
backup.

The Windows package includes Node.js and can be started from
`Start-Holocron.cmd`; keep the launcher window open while using the app. The
macOS/Linux launcher is `start-holocron.sh`.

The local server accepts only the loopback hosts `127.0.0.1:41731` and
`localhost:41731` by default.

## Card prices

Enable **Options → Show card values** and select **Refresh price database** in
Options. Holocron downloads the Star Wars: Unlimited price
snapshot from https://tcgcsv.com/ server-side; no API key or subscription is
needed. The old TCG_API_KEY environment variable is no longer used.

TCGCSV updates once daily, around 20:00 UTC. Holocron checks the source timestamp
before downloading, shares a single in-progress refresh, and preserves the last
valid snapshot if a download fails. Requests use an identifying user-agent and
are spaced at least 100 ms apart. Hosted users must sign in. Every signed-in
device can download the same database and keep a local offline copy.

On Railway the snapshot is stored alongside HOLOCRON_SYNC_DATABASE on the
persistent volume (or set HOLOCRON_PRICE_CACHE to another writable path). The
standalone server defaults to ~/.holocron/card-prices.json. Clear offline prices
in Options removes the device cache only, not the shared server snapshot.

Prices are indicative USD TCGplayer market estimates, not appraisals. Holocron
matches exact set, collector number and title; unmatched or ambiguous printings
and finishes remain unpriced. Card images show one USD amount underneath. Collection cards show the total for owned copies of the exact printing and selected finish; catalog cards show a single-copy price. Unknown amounts are omitted.
Deck estimates use the specified printing's non-foil price (foil for foil-only
printings), including leader, base and sideboard. Missing prices are excluded and
identified. TCGCSV does not provide condition-specific SKU pricing. The market
value sort places unknown prices last.

This integration is intended for personal, noncommercial use. Review current
provider and marketplace rights before any broader or commercial use. This
product is not endorsed or certified by TCGplayer.

## Run the sync API separately

For a separate local sync service, build the app and run:

```powershell
npm run start:sync
```

The sync API listens on `127.0.0.1:41732` by default. Change the listener with
`HOLOCRON_SYNC_HOST` and `HOLOCRON_SYNC_PORT`. Its SQLite database defaults to
`./holocron-sync.sqlite`; set `HOLOCRON_SYNC_DATABASE` to choose another path.

The separate sync mode is intended for development or a trusted local network.
Use `HOLOCRON_ALLOWED_ORIGINS` to add browser origins and
`HOLOCRON_ALLOWED_HOSTS` to add loopback host values where needed.

## Deploy on Railway

1. In Railway, create a project from this GitHub repository and connect the
   service to the `main` branch. Railway builds and deploys new commits pushed
   to the connected branch. See Railway's guide to
   [services from GitHub](https://docs.railway.com/services#deploying-from-a-github-repo).
2. Railway detects the root `Dockerfile`, which compiles the app separately from
   the cached artwork layer. Do not run the full artwork build as a custom build
   command when using Docker. The Dockerfile starts `node cloud-server.mjs`;
   the existing `npm run start:cloud` override also works. Set **Healthcheck Path** to
   `/healthz`. Railway provides the `PORT` environment variable; the app
   listens on it. See [build and start commands](https://docs.railway.com/builds/build-and-start-commands)
   and [healthchecks](https://docs.railway.com/deployments/healthchecks).
3. Generate a public domain under **Settings → Networking → Public Networking**.
   Railway provisions HTTPS automatically. See [public networking](https://docs.railway.com/networking/public-networking).
4. Add a volume to the service, mount it at `/data`, and set the service
   variable `HOLOCRON_SYNC_DATABASE=/data/holocron-sync.sqlite`. The volume
   persists account workspaces across deployments. See [volumes](https://docs.railway.com/volumes).
5. Set `HOLOCRON_REGISTRATION_CODE` to a long, random invite code and share it
   privately with the people you want to allow to create accounts. New
   registrations are disabled if this variable is empty. Existing accounts can
   still sign in.
6. Set `HOLOCRON_SITE_PASSWORD` to a unique, randomly generated passphrase of at least 24 characters in Railway Variables before deploying v0.1.8 or later. Hosted access fails closed if it is missing or too short. Save it privately; never commit it. Open `/unlock` on each device and enter the passphrase once every 30 days. The existing collection sync login remains separate. The gate covers both static files and APIs, except the health check; it does not protect files already downloaded for offline use. Changing the passphrase invalidates site cookies. Local standalone mode is unchanged. External automation calls to the hosted APIs need owner access.
7. Review and deploy the staged changes. Open the public HTTPS domain when
   deployment is healthy.

If you use a custom domain, set `HOLOCRON_ALLOWED_HOSTS` to include both the
Railway domain and custom hostname, and `HOLOCRON_ALLOWED_ORIGINS` to include
both HTTPS origins, comma-separated. Set `HOLOCRON_TRUST_PROXY=true` only if
the proxy is configured to overwrite untrusted `X-Forwarded-For` values;
otherwise leave it unset. Review and deploy these variable changes as well.
The authentication rate limits are process-local; keep one app replica unless
you add a shared rate-limit store or an edge-level limit.

Each person should create a separate account and collection. Use the same
credentials only across that person's own devices. A shared login gives every
device full access to that account's collection.

**Important:** This repository contains a legacy `railway.json`. Railway's
current documentation says Config as Code is deprecated, existing services
stop reading these files on **December 1, 2026**, and the file overrides
dashboard settings until migration cutover. Railway may also discover a config
file at the repository root. Do not delete the file or assume dashboard changes
take effect while the service still uses it. Follow Railway's [migration
instructions](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code)
with the Railway CLI, migrate and cut over, then remove `railway.json` as
directed. New services should use Railway's current Infrastructure as Code or
service settings rather than Config as Code.

### Build caching (v0.2.0)

The first Docker build still generates the entire artwork library. Later app-only changes reuse the artwork stage and its large image layer. Catalog changes reuse cached WebP files where Railway retains the service-scoped cache. The Docker image excludes raw artwork, npm build dependencies, and local workspaces. The app shell and offline manifest are rebuilt on every code release using a validated artwork filename index copied from the artwork stage, avoiding Docker bind mounts unsupported by Railway. The build fails if a required image is missing. The persistent `/data` volume is unchanged. To verify warm-build performance, compare the build logs of the first and second deployments; cold or evicted caches can still require a full artwork build. For local full builds, `npm run build` continues to work as before and now reuses converted WebP files in `.art-cache`.

## Connect a device

1. Open the Railway HTTPS URL on the device.
2. Choose **Options → Sync & card updates**.
3. Enter the same HTTPS URL as the sync server URL.
4. On the first device, choose **Create a new account**, then set a username
   and password.
5. On each other device, enter the same username and password and choose
   **Sign in**.
6. Choose **Sync workspace** to send this device's workspace.

If a device is already signed in to your collection, set its username and
password in **Sync & card updates** first. This keeps the existing collection
and lets every other device sign in to it. The app remembers each device's
sign-in for 30 days; if its browser data is cleared or the sign-in expires,
sign in again with your username and password. Passwords are not stored in the
app. Save yours in a password manager; there is no email-based password reset.

Sync is manual by default. In **Sync & card updates**, opt into automatic sync
on this device to check on startup and after local changes. If sync fails,
use **Sync workspace** to retry. When the device and cloud copies differ,
choose which copy to keep; automatic sync never chooses for you. Export a
workspace backup before resolving a conflict.

## Backups and updates

- Save independent backups from **Options → Backup workspace**. The Railway
  volume stores the sync database, but is not a substitute for backups.
- **Sync & card updates** also offers a backup export and shows the time since
  the last export on this browser. The browser download flow may not confirm
  where the file was saved; check your chosen location.
- Configure manual or scheduled Railway volume backups in the service's
  **Backups** tab. See [Railway volume backups](https://docs.railway.com/volumes/backups).
- Keep using the same app URL and browser profile. Clearing browser site data
  removes the local workspace and device sign-in; use **Options → Refresh site**
  to apply app updates without clearing them.
- The sync database and browser workspace are not encrypted by the app. Protect
  each device with its OS screen lock and disk encryption, restrict access to
  the Railway project, volume, and backups, and verify the host's at-rest
  encryption and backup access settings.
- Existing signed-in collections can add a username and password without
  replacing their cloud workspace.
- Previously issued pairing codes and private codes remain accepted by the
  sync API for older app versions.
- Legacy email/password accounts from versions before pairing-code sign-in are
  not migrated to this login; their stored cloud workspaces remain on the
  server but are not accessible through the current app.
- **Play on ForceTable** sends the selected deck in an external link; the app
  asks for confirmation before opening it. When you return, enter the result
  and notes to add it to match history. ForceTable does not send results back
  automatically; a pending result is retained in the current browser tab.
- Railway deploys code updates when changes reach its connected branch. The
  bundled rules remain snapshots; **Get latest card info** fetches current card
  data from SWU-DB and caches it on this device. The sync dialog shows the
  catalog date and flags saved decks containing changed card information for
  the current session; format rules still need separate verification.
- Choose **Options → Refresh site** to check for and apply the latest web app
  build without clearing your sign-in or local collection.

For v0.1.9 and later, an existing installed app can refresh its recovery worker before private access is unlocked. Open Options → Refresh site, unlock if prompted, then refresh again if needed. Do not clear site data. The recovery worker itself contains no collection or application assets; those remain protected. The site lock returns HTTP 423 so it does not invalidate the separate sync login.

## Competitive meta and price history (v0.3.0)

Tools → Market & competitive meta is protected by the existing site gate and cloud account session. SWU Stats public tournament endpoints provide event/standings metadata and are visibly credited. Full tournament decklist retrieval uses the documented SWU API endpoints only when you supply an authorized `HOLOCRON_SWUAPI_KEY` in Railway Variables. It is not exposed to clients; no key is required to use the source-linked local import path. The public feed may not identify formats or archetypes, and the app does not infer missing statistics. Sources: https://swustats.net/TCGEngine/Stats/APIs.php and https://api.swuapi.com/docs.

The hosted server checks TCGCSV every six hours after a delayed startup. Each actual source day is stored as a compact gzip snapshot in the sibling `.prices.json.history` directory on the existing persistent volume (up to 180 recorded days). No history is fabricated. Set `HOLOCRON_AUTO_PRICE_REFRESH=0` to disable periodic checks; manual refresh remains available. The chart reprices the current collection at archived prices, not historical ownership. The price history is separate from workspace backup files; preserve the volume or copy its history directory for full recovery. Exported reports retain the current basket observations. The local meta archive can be exported separately and does not alter the collection. Test fixtures do not contact live providers.
