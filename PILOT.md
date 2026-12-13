# Relay Dispatch • Assistant pilot

## Five-minute walkthrough

Use fictional details only in the browser sample. Different roles in the same browser share sample changes. Other phones have separate sample data. Open **Assistant** after choosing a role.

1. As **Driver**, ask “Check proof RL-1042”. Open **Journeys** and inspect the Leeds to Hull connection. The sample allowance is fictional. Use **Costs** to submit a train expense for the current vehicle.
2. While parked, open **Jobs → Record handover**. Choose a condition and tap a vehicle panel to add a damage description. Save the confirmation and signature. Photo uploads use their own Save button. Reopen the form to add another view. Use **Job details → Compare evidence** to check both stages.
3. Sign out and open **Office** in the same browser. Find the expense in **Assistant → Costs**. Inspect the receipt, record a decision and check the resulting status as the driver.
4. In **Journeys**, choose a date. Drag an unstarted delivery to a different lane or use **Plan → Review change**. Review the recommendation before confirming. **Import jobs** downloads a CSV template and shows a review step before saving. The driver column accepts an exact display name or ID.
5. As **Owner**, try “Show profit”. **Costs** shows invoices, payment matching and contributions. The sample invoice of £95 less £24 delivery pay and £8.30 approved travel leaves £62.70 before overheads. Use **View** to print or save as PDF. The invoice is a basic job charge record. No tax is calculated and no funds move.
6. **Calendar** records leave decisions, availability and document dates. Select a date to open journeys. **Tools** manages addresses, appearance, drafts, office locations and connections. Office locations are organisational labels. They do not partition the company database.

## Boundaries

The local assistant matches questions to routines over the signed-in role's records. It supports briefings, jobs, problems, travel gaps, proof, pay and assignments. It cannot independently contact a client, reassign a vehicle, authorise costs or alter pay. On-time counts use dated, completed jobs with a saved completion time. Cost estimates exclude unpriced jobs, unapproved costs, overheads and manual adjustments. All-time money figures can include earlier days.

The planner ranks recorded availability, clashes, previous town, current shift and workload. It does not guarantee feasibility. Check unknown onward travel and handover time. Connected fare comparison checks up to six eligible options for an unstarted job with earlier work. It does not optimise every possible sequence across a fleet. The home journey uses a destination entered on demand.

A handwritten mark is supporting evidence. It is not identity verification. Keep the internal evidence JSON private. Its contents depend on the signed-in role and available records. The owner export additionally includes activity with a matching job reference. Compare photos manually. Differences in photos, timestamps or damage descriptions do not by themselves establish fault.

## Company server

Use the Node 24 server in the README for real multi-user testing. Start with a fresh database, TLS, secure cookies and separate test accounts. Disable demo seeding on a new production database. The private static preview does not connect to this server. Do not copy operational data into the sample. Use encrypted server volumes, control backup access and agree retention and restore procedures before real staff use.

- **Security** in Tools lists sessions. Authenticator setup uses a manual setup key. Securely retain a recovery copy. A new six-digit code is required for each verification. HTTPS supports the optional 30-day trust cookie. Ending other sessions clears trusted browsers for that account. Revocation takes effect on the next connected request. A disconnected device cannot learn about a revocation immediately.
- The browser caches the static application shell. The driver can reopen a limited encrypted snapshot in the same signed-in tab until session expiry when local storage and Web Crypto are available. Drafts and pending uploads use per-account encryption in the company version. Signing out removes the offline reopening key. Pending items need the same account to sign back in. Do not share unlocked devices. Clear browser data only after syncing.
- During disconnection, photos, handovers, check-ins, expenses and individual status changes can queue. Look for **Pending uploads**. A queued status does not advance the official job until accepted. Reconnect before starting a dependent step. Retries use the same submission reference. Changed assignments or invalid stages stop the queue for review. Server timestamps reflect receipt. Verify delayed timing and mileage with dispatch. Messages, urgent assistance, GPS streaming, live routes and office changes require connectivity. A web app cannot promise continuous location when another app is open or the device locks.
- Daily SQLite snapshots are kept for 14 copies under the configured backup folder, defaulting to the data directory's snapshots subfolder. Copy these to separate protected storage. To rehearse recovery, run `node server/backup.js /path/to/snapshot.sqlite /path/to/unused-copy.sqlite`. The tool requires a new destination, checks database integrity, and removes old login sessions, pending customer messages, push subscriptions and customer links. Verify the copy before switching a stopped service to the recovered database.

## Optional integrations

Set these only on the company server. Never embed keys in the distributed browser files. Leave unused settings blank. Review provider authorisation, data processing, prices, quotas and permitted recipients first. Each integration is disabled in the sample.

| Environment variables | Behaviour when enabled |
| --- | --- |
| GOOGLE_ROUTES_KEY | Traffic estimates and onward public transport details use Google Routes. It receives relevant addresses or a recent shared fix. Fares may be absent. |
| RELAY_AUTO_ETA=true | With routes configured, active dated movements with fresh shared fixes are checked periodically. Successful estimates are reused for five minutes. A newly predicted delay triggers an office push where available. |
| DVLA_KEY | The new job form can submit a registration to DVLA Vehicle Enquiry. Confirm returned details and add the model manually if absent. |
| OPENAI_API_KEY and RELAY_AI_MODEL | Enable explicit AI requests with a model supporting text and image inputs through the Responses API. A question sends the question, visible job summaries and role-filtered estimates. Photo comparison also sends the selected area’s latest two images. Requests set store to false. Results are advisory. |
| RELAY_MESSAGE_URL and RELAY_MESSAGE_TOKEN | HTTPS JSON webhook for automatic status changes, configured per job. Payload fields are channel, to, reference and message. Support SMS and Email in the receiving service. An accepted webhook does not prove delivery. |
| RELAY_ACCOUNTS_URL and RELAY_ACCOUNTS_TOKEN | Owner-triggered HTTPS JSON webhook with the selected invoice. Map fields to the chosen accounting product on the receiving service. Amounts are in pence. CSV export works independently. |
| RELAY_BACKUP_DIR | Select a protected writable folder for snapshots. |
| RELAY_OSRM_URL | Existing optional road matching for completed journeys. |

Both webhooks use Bearer authentication and an Idempotency-Key. Deduplicate requests on the receiving end. Customer messages use up to three retries. Use **Journeys → Plan → Customer updates** to create a status link, send the link yourself to the authorised customer, or revoke it. Anyone with that link can see the job reference, scheduled time and stage for up to 24 hours. Job edits invalidate it. Automatic messages start with the next stage and do not include staff information.

## Before company rollout

Test on actual staff devices, including a weak signal, browser shutdown, signature capture, repeated retries, PDF output and permission refusal. Verify a backup restore separately. Confirm expense approvals, mileage, invoice numbering and charging rules with the office. Commission the providers with test recipients first. Review case access, monitoring, security and retention with the company before uploading real personal information.
