# Relay Dispatch

A server-backed web app for driveaway vehicle deliveries with a desktop dispatch workspace and a phone-first driver app. Office staff have a vehicle register, driver board and shared support inbox. Drivers update jobs, submit handover photos and reach the office. The company owner controls staff access and pickup exceptions.

[Interactive GitHub Pages preview](https://odinscape-productions.github.io/Carlogisticsapp/) uses the same desktop and mobile interface with fictional records. Choose Office, Driver or Owner. It saves in the current browser and can show device notifications while open. Drivers can try real browser location or simulate site movements. Real preview coordinates stay in memory for that browser tab and are cleared on sign-out. Shared records and push when Relay is closed require the hosted server. Rebuild the preview with `node preview/build.mjs` after frontend or workflow changes.

Choose **Dispatch**, **Control Room**, **Ledger** or **Field** on the sign-in screen. Each uses the same jobs and permissions. Switch the design from **Device** after signing in. The choice is remembered on that device.

## Dispatch desk and navigation

- Office and owner accounts open on **Dispatch desk**. Search by vehicle, registration, job, client or driver. Filter by delivery status and choose **Track** on a job to see its driver, last reported town and GPS route. Use **Open** to get to handover photos, contacts, mileage and job updates. The reviews panel prioritises incidents and escalations.
- **My deliveries** shows the driver's current vehicle, the next handover address and the action for that stage. Before collection, the navigation button opens the collection address in Google Maps. After collection, it opens the drop-off. Google Maps provides its traffic-aware driving directions. If a legacy job has only a town, confirm the street address with dispatch first.
- The blue line on the dispatch map is the recorded Relay GPS route. **Plan in Google Maps** opens an independent directions search for the two addresses. Dispatch sees the last known fix if sharing stops or becomes stale. The web app pauses GPS sampling when hidden and starts a new route segment after resuming. Keeping live tracking while Google Maps is foregrounded requires a native Android location service.

## Run locally

1. Install Node.js 24 or newer and run `npm install` to install the Web Push dependency.
2. Copy `.env.example` to `.env`. Set a unique owner username and password. In the demo, set a different password for the sample accounts. Both passwords must be at least 12 characters.
3. Run `node --env-file=.env server/index.js` and open `http://localhost:8080`.
4. Run `npm test` to exercise the server routes and pickup rules.

The server creates its SQLite workspace on first boot. Demo accounts are `office` (Morgan Ellis), `driver` (Jamie Cole) and `taylor` (Taylor Reed). Each uses the configured demo password. Share the owner credentials only with the owner. Passwords, sessions, photos and live records are held by the service. Keep the database directory and secrets out of Git. Changing bootstrap variables after deployment leaves existing accounts as they were.

## Deploy from GitHub

The repository includes a Dockerfile and a Render Blueprint for one service with a persistent disk in Frankfurt. The Blueprint uses a paid instance and disk. Create a Blueprint in the host's dashboard, select this private repository, and enter the owner and separate demo secrets there. The service publishes an HTTPS address and reports readiness at `/health`. Share that address and a regular demo login with your reviewer. The login is enforced by the server.

The same container can run on another Node/Docker host with a persistent writable volume at `/app/data` and an HTTPS reverse proxy. Set `RELAY_PUBLIC_ORIGIN` to the exact public origin on other hosts or when using a custom domain. Render supplies its default HTTPS URL. Keep `NODE_ENV=production` for HTTPS cookies. The configured disk belongs to a single instance and a redeploy can briefly interrupt that instance.

## Android installation, notifications and location

1. Open the hosted HTTPS link in Chrome on Android. Sign in, choose **Device**, then **Install Relay**. If the browser has no inline install button, use Chrome’s **Install app** or **Add to Home screen** menu.
2. In **Device**, select **Allow notifications** and accept the browser permission. Relay sends a test alert when enabled. Use **Send test alert** to check it again. If access is blocked, allow notifications in the browser’s settings for this site. On iPhone or iPad, open Relay from its Home Screen icon to set up notifications. Job updates, support replies and collection reminders can arrive while the hosted app is closed, subject to OS and browser settings and an active Relay session. Relay generates its push identity once and keeps it on the persistent disk. Set `RELAY_PUSH_CONTACT` to a monitored `mailto:` address if desired.
3. As a driver, select **Allow location** under **Device** to check browser permission. This check does not start monitoring. Enter the full collection and delivery addresses in the job form. At the collection address, the parked driver opens the job and chooses **I’m at collection · start monitoring**. Relay uses the phone's location to mark the site and checks two outside readings before confirming a departure. A changed collection address needs a new arrival fix. The driver board shows the last town reported at a status change or parked check-in.
4. Installing Relay does not give it continuous background location access. Keep the app open for site monitoring. The collection checklist also warns the driver before saving **Start delivery** with required tasks outstanding.

## Client walkthrough

1. In an office browser session, create or open a movement and review its client and contact details under **Vehicles**. Switch to **Support**, then choose **Go available**.
2. In a separate browser profile or device, sign in as `driver`. Open an assigned job. From **Job support**, request office help. Check the office unread badge and reply from the shared inbox. The driver's unread badge updates in the other session.
3. Start collection on the sample Ford Focus and enter a place name. Choose **Simulate arrival** followed by **Simulate departure** before confirming collection or attaching a photo. Both roles see what is missing. Confirm collection and add a photo to clear the completed warning.
4. Sign in separately as the owner. Check presence under **Staff** and filter the event history under **Activity**. Set a time-limited driver override, or open a job and apply a job-specific one. Give a reason and choose whether to mute the warning or waive individual tasks. Disable a regular account to demonstrate that its existing session loses access.
5. Complete delivery from the driver account. The office can download handover photos and see the completed move in the vehicle history.

### Driver job updates

In **Updates**, drivers can see what changed, including the previous and new address, time or instructions. Editing without changes produces no alert. Assigned drivers with device notifications enabled get an alert without client details on the lock screen. Drivers can mark each update as read. An assignment removed from a driver shows a reassignment notice and stops sharing the job details.

### Live driver map and incidents

- Use **Shifts** to clock on and off. Drivers can share location while clocked on and stop sharing at any time. Relay requests a fix about every 25 seconds while the page is visible. Only office and owner accounts see the fleet. The map shows one recent fix per driver. It switches to **Last known** upon clock-off, stopping sharing or after 75 seconds without an update. The last fix expires from the map after 24 hours and is kept in server memory.
- Drag to pan, pinch or use the wheel to zoom, or focus the map and use arrow keys and plus or minus. Select a driver in the list to see their status and focus their latest fix.
- Relay records a route and estimated GPS mileage only while clocked on after **Mark collected** and before **Mark delivered**. A long GPS or shift gap starts a new segment so Relay does not count the gap as mileage. Office and owner can open **View delivery route** in a job record.
- **Shifts → Work record exceptions** flags job steps logged off-shift, overdue scheduled collection or delivery records, active handovers left unconfirmed at clock-off, and incomplete mileage. Office staff and the owner can record a review outcome. Relay does not infer off-shift travel, calculate deductions or alter payroll.
- Use **Breakdown or stranded** to alert dispatch. A clocked-on driver can attach GPS or use a fresh shared fix. Drivers can also enter a road, junction or landmark. Check for confirmation that the report was sent. Office and owner see who needs help and can acknowledge and resolve the report. The driver sees the response. Location included in an incident stays with that report.
- The public preview uses fictional positions and local reports. Use a Driver tab and an Office or Owner tab in the same browser to try the flow. The hosted build provides real cross-device location and push.
- Map tiles are supplied by OpenStreetMap. The browser requests tiles for the viewed area. Driver and incident data are drawn locally over the tiles. Follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) when hosting.

### Issues and resolution history

Use **View history** in **Need attention** to see previous and new issue states, who made the change, and any notes. When resolving an issue, use **What was done?** to record the fix. The owner can undo the latest edit or resolution by choosing **Undo last change**. Undo restores the previous issue state and appears in the history alongside the original change.

### Dispatch review alerts

- The live bar and **Need attention** show active, escalated and resolved job issues, driver incidents, missing work records and explicit support requests. The office bell shows all unresolved reviews. Office staff can record an outcome or choose **Escalate to owner** and explain the decision they need.
- The owner's bell counts active escalations. Routine alerts go to office staff. While clocked on, the owner gets one summary per 30-minute shift interval with unresolved items. The public preview updates while Relay is open. Background device alerts require the hosted HTTPS app and notification permission.
- On supported Android launchers, long-press the installed Relay icon and choose **Review queue** to open it directly. The live bar is displayed within Relay after sign-in.

### Driver checks and review decisions

- **Need attention → Open review** brings together the evidence, a private discussion with the assigned driver and the office's decision. The driver receives a question in **Updates → Review requests** and can reply there. If the office closes a review before the driver answers, it records why. Automatic fixes such as a late photo leave an existing driver discussion open until the office records its decision.
- At collection and departure, Relay prompts drivers who are clocked off or have no fresh shared location. The driver can clock on and start or retry sharing without closing the status form. Continuing with an exception requires explicit confirmation. If a job is already underway, the driver sees a reminder to check the app when safely parked. Background reminders use the hosted app's Web Push service.

### Staff activity and downloads

- Open **Activity** as the owner. Choose an event tab and optionally filter by staff member and inclusive UK dates. Use **Older activity** to page through saved records. Signed out records an explicit sign-out. The Staff page shows who is currently active.
- Disabled accounts stay in the staff dropdown. **Hide from activity** removes a person from the default view. Use **Include hidden staff** to see their records and **Restore to activity** to show them again.
- Choose **Download report** in **Staff**, **Activity** or **Pay** for a standalone, printable HTML file. It includes dated hours, pay estimates, job and activity records, attributable photos, and verbatim support and review conversations with names and timestamps. **Raw JSON** in Staff retains the structured records and photo bytes for import. Older events without an unambiguous account match appear in All activity.

### Pay estimates

- The owner chooses a staff member in **Pay** and sets an effective-dated rate. Office rates are hourly. Driver rates pay one base amount per completed delivery up to the included mileage, plus the per-mile rate on the excess. Rate changes reprice estimates from their effective date until the next rate. Earlier entries remain in the rate history.
- Closed shifts and verified time are summarised by UK date. Open shifts are listed without a total. The owner can record missing verified time or confirm mileage where the route is missing, incomplete or reassigned. Staff can see their own estimates.
- Missed clock-ins remain review exceptions. The owner can record and withdraw proposed adjustments with a reason, and a reference to the authority for any proposed deduction. These are listed separately from gross estimates. Relay produces records for review before payroll or accounts processing.

## Pilot scope

- Message and job changes sync across active browsers. In-app unread alerts work without browser permissions. Device alerts use Web Push on supported HTTPS browsers. The quick-help button returns guidance from the job and does not send data to an external AI service.
- Presence indicates recent app interaction. An inactive or hidden tab times out after five minutes, and a normal tab close can mark it inactive sooner. The owner activity feed records sign-ins and dispatch actions.
- Real collection-site checks use browser location while the driver has Relay open. The driver starts monitoring while parked at the collection address. The server checks the boundary and stores the warning and evidence status. Continuous tracking while closed requires a native location integration.
- This build is for the client pilot with fictional details. Before onboarding live staff, agree what activity and location data the business needs, set a retention policy, configure backup and recovery, and validate the chosen devices on actual collections.

