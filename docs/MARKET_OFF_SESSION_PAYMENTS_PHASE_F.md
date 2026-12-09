# Phase F scheduled market payment collection

## Implementation summary

Markets still choose between exactly two payment arrangements: **Manual invoicing** and **Automatic payments**. Within Automatic payments, a market can now turn on **Scheduled payment collection**. When it is on, the server starts the market's existing Phase E.2 occurrence collection by itself at a configured time for each market date. No manager has to click Collect payments. Scheduling is off by default, and existing markets have no schedule. The migration adds no configuration rows, so deploying this change starts no unattended collection. A scheduled run is an ordinary E.2 batch marked `SCHEDULED`. It goes through the same E.1 preview, reservation, dispatch, receipt, refund and recovery services. The only addition is a scheduled execution context that can be audited.

What is implemented:

- Market default and occurrence overrides (inherit, custom or disabled), with an explanation and a confirmation dialog. The server computes every collection time.
- Individual, bulk and scheduled collection use the same saved-card payment authorization. Vendors can withdraw it through **Stop automatic payments**.
- The worker stage, with a live authority check, a 60-minute execution window, a missed state, suspension, and protection against duplicate runs.
- Manager status and results: Recent collections labels each run as Scheduled or Manager, and the results list the vendors the schedule did not include, with reasons. Schedule settings, planned collection times and scheduled outcomes are manager-only.
- Focused automated tests with a controlled clock and a controlled Stripe transport.
- The additive migration, applied to `vendure_demo_market_ops`. The Boerne walkthrough below uses an owner-confirmed date prepared through the manager workflow and checked with the backend collection previews.

## Market and occurrence configuration

**Market default.** Settings → Payments ([`/market/settings/payments`](http://localhost:4322/market/settings/payments?channel=26)) shows a **Scheduled payment collection** section below the arrangement choice.

- **When it appears.** Only when Automatic payments is selected. Editing requires both `ManageOwnMarketBilling` and `ManageOwnMarketApplications`; anyone else sees it read-only. Without the server gate, the section says scheduled collection is unavailable in this environment.
- **Settings.**
  - Collection day: Before, On or After market day.
  - Calendar days: 1–30 for Before and After; On is always 0.
  - Collection time: local time in the market's time zone.
- **Summary.** A live sentence such as "Collection starts 2 days before market day at 8:30 AM, America/Chicago time".
- **Confirmation.** Turning the schedule on, changing its timing, or saving after a suspension opens a confirmation dialog. It states that saving charges nobody, that dates already past are shown as missed, that each vendor is charged at most once per date, that vendors need valid saved-card authorization and must be eligible, that declined payments are not retried, and that the manager's billing permission is recorded with the schedule. The server enforces the same rule: without `confirm: true` it returns `PAYMENT_AUTOMATION_CONFIRM_REQUIRED`.
- **Turning it off** needs no confirmation and cancels unstarted runs.
- **Revisions.** Saves are checked against the current revision (`STALE_DOMAIN_VERSION`).
- **Next collection.** When on, the section shows the next planned collection with the note "planned time, not a guarantee".

**Occurrence override.** The occurrence page ([`/market/occurrences/:id`](http://localhost:4322/market/occurrences/171?channel=26)) has a **Scheduled payment collection** settings panel, shown to users with `ReadOwnMarketBilling`.

- **Facts shown.**
  - Status.
  - Schedule: Market default, Custom, or Disabled for this date.
  - Collection time, in the market's zone with its abbreviation.
  - For an initiated run: collected, failed and skipped counts.
- **Modes.** The date can be set to **Use market default**, **Custom schedule** or **Do not collect on a schedule**. A change that leaves the date collecting on a schedule needs confirmation.
- **Master switch.** The market default is the master switch. A custom date cannot collect while the market default is off. When the market default is off, the panel says so and offers no editing.
- **Locked dates.** Cancelled dates cannot be changed. A run that has started is not affected by later changes.
- **Statuses.** Disabled, Scheduled, Pending (due and waiting for the worker), Processing, Completed, Completed with issues (any failure, skip or unresolved outcome), Missed, Canceled and Suspended.

Commands: `SAVE_PAYMENT_AUTOMATION` and `SAVE_OCCURRENCE_PAYMENT_AUTOMATION` (each takes `expectedRevision` and `confirm`). Reads: `PAYMENT_ARRANGEMENT` now returns `paymentAutomation`; `BILLING` with `{ mode: 'PAYMENT_AUTOMATION' }` returns one date. Every save, plan, replan, miss, cancellation, start, suspension and completion writes a `market_operations_audit` entry (`PAYMENT_AUTOMATION_SAVED`, `OCCURRENCE_PAYMENT_AUTOMATION_SAVED`, `SCHEDULED_COLLECTION_*`).

## UI reference implementations and shared components

| Surface                          | Reference followed                                                                       | Shared components used                                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Market default                   | `PaymentArrangementSettings` (same panel, Dialog confirmation, Alert feedback)           | `SectionHeader`, `Check animated` (operations labelled checkbox), `Control` with `Select` and `Input type="time"/"number"` in `.ui-control-row`, `Button`, `Dialog`, `Alert` |
| Occurrence override              | `MarketDayStorefrontSetting` (occurrence `SettingsPanel`), occurrence Date details facts | `SettingsPanel`, `Fact` in `.application-detail-summary`, `Badge`, `Select`, `FarmstandButton`, `Dialog`, `Alert`, `ReadState`                                               |
| Collection results               | E.2 `OccurrencePaymentCollection`                                                        | Existing `FarmstandSelect` (Recent collections), `FarmstandTable`, `Badge`, `MoneyRows` totals, `collectionReason` labels                                                    |

The manager panels reuse the existing `Fact` layout. [Component usage guide](../COMPONENT_USAGE_GUIDE.md) · [Approved UI registry](../UI_COMPONENTS.md)

## Schedule calculation and time zones

The server alone computes the time, in `payment-automation.model.ts`:

1. Take the occurrence's **local calendar date** in the market's time zone. For example, 11:00 PM Central on December 11 is December 11, even though it is December 12 in UTC.
2. Add or subtract whole **calendar days**, not 24-hour spans. Month, year and leap-day boundaries follow the calendar.
3. Apply the configured local wall-clock time in that zone.

**Daylight saving rule (Temporal `compatible`).**

- A local time that does not exist (spring forward) moves forward by the length of the gap. For example, 2:30 AM on March 14, 2027 in Chicago runs at 3:30 AM CDT.
- A local time that occurs twice (fall back) uses the **earlier** instant. For example, 1:30 AM on November 1, 2026 runs at 1:30 AM CDT.
- Two calendar days before a CDT market day that begins in CST is 47 elapsed hours, at the same local time.

The 60-minute execution window starts at the scheduled instant. The schedule fingerprint covers the occurrence id, start, status, time zone, arrangement version, source, timing and resulting instant. A reschedule, cancellation, setting change, time zone change or new Automatic payments version therefore replaces an unstarted schedule. A new arrangement version also leaves the saved market schedule inactive until it is saved again. Saving again under a different manager changes only who runs the schedule, never when it runs.

## Missed schedule policy

A run may start only if its exact schedule was armed **before** its scheduled time and the worker reaches it before the window ends (`armedAt < scheduledFor <= now < windowEndsAt`). There are two missed cases:

- **Saved too late.** Saving a schedule, creating or rescheduling a date, or changing a setting after the resulting time has passed records the date as **Missed** (`CONFIGURED_AFTER_SCHEDULED_TIME`).
- **Worker too late.** A worker that has not started a run within 60 minutes of its time records **Missed** (`EXECUTION_WINDOW_EXPIRED`).

Nothing is charged in either case. A missed date is never started automatically. Managers can still collect it themselves with Collect payments.

## Vendor payment authorization

The membership **Payment method** panel shows saved-card details, authorization history and the existing authorization controls. The vendor schedule section and its `scheduledCollection` field were removed from `BOOTH_PAYMENT_READ`. Vendors continue to see payments in their invoices and payment history and receive the existing receipts and notifications.

The financial agreement's payment timing and the existing saved-card authorization now describe both initiation methods. The authorization says, “A market manager may initiate collection, or the market may collect automatically according to its configured payment schedule. All payments remain subject to your accepted financial terms, authorized payment limits, and applicable collection window.” The owner uses the same authorization flow for new cards, replacements and renewals.

The earlier saved-card disclosure authorized the market to initiate collection within the agreed limits and did not require a manager to initiate it manually. The service accepts the exact hash of that earlier disclosure for the same agreement and card route, alongside the hash of the updated disclosure. Stored agreements, disclosures and hashes stay intact. Historical terms that close at the occurrence start retain that cutoff. A record whose disclosure does not match either supported hash must go through the existing saved-card authorization flow before it can be used. The Boerne card ending in 4242 matches the supported historical hash, so this wording change does not require a renewal.

**Stop automatic payments** continues to block new saved-card dispatches, including scheduled ones. The shared authorization is rechecked under the market lock before dispatch. Already dispatched payments continue through reconciliation.

## Scheduled execution authority

A schedule runs under the **manager who saved it**: the market default's `authorizedById`, or the override's for a custom date. It never runs under a background privilege. That manager's **live** permission is checked three times:

1. **Before the run starts.** The worker builds that manager's context (`PaymentAccountService.actorContext`) and calls `requireAutomaticBilling`, which requires `ManageOwnMarketBilling` on the market. If the check fails, the date becomes **Suspended** (`AUTOMATION_AUTHORITY_INVALID`). For the market default, the market's schedule is also suspended: none of its dates start until a manager with billing and settings permission reviews the schedule and saves it again. Saving again needs confirmation.
2. **Before each item's reservation commits.** The batch item admission runs the scheduled guard under the market lock.
3. **At the shared dispatch boundary.** `automaticDispatchPlan` calls the same guard with `initiation: 'SCHEDULED'`. A blocked item records `ScheduledDispatchBlocked`.

Previews are computed under the manager's context, so their keys bind to that user, as E.1 requires. The batch, its items and every journal entry record the actor and channel. Scheduled journal entries add `automaticAuthority.initiation = 'SCHEDULED'` and `scheduleId`. The payment note reads "Scheduled automatic card payment collected by the market."

## Existing collection architecture reused

- **Candidates:** `AutomaticCollectionBatchService.candidates`. It is the E.2 overview: `effectiveObligations`, invoice terms and the E.1 preview.
- **Admission:** `BoothPaymentAuthorizationService.eligibility` (agreement, owner, card, authorization version, collection window and amount limits), including evaluation at the scheduled start.
- **Execution:** E.2 batch and items, processed by `processPending` in the existing once-a-minute `stripe-provider-recovery` job. The new `scheduledCollections` stage runs first.
- **Reservation, dispatch and settlement:** E.1 reservation, the obligation allowance index, the Stripe idempotency key, `allowed_payment_method_types: ['card']`, verified retrieval and replay, receipts, attention notices and refunds.
- **Notifications:** none added. Receipts and failure notices use the existing transactional outbox (`market.invoice.automatic.receipt` and `market.invoice.automatic.attention`) with their existing deduplication.

## Batch execution limits

- A due run becomes one `SCHEDULED` batch containing every included obligation. There is no 25-vendor selection limit, because nobody is selecting.
- The worker starts at most **5** due runs per sweep. The shared item worker processes at most **25** items per minute, in order, across all batches.
- A large market therefore drains in bounded groups during the 60-minute window. Items not reserved by the end of the window are blocked as `SCHEDULED_WINDOW_EXPIRED` and never charged. Items already linked to a journal entry keep reconciling.
- Each vendor is independent. One vendor's failure, skip or authentication requirement does not affect the others.
- Each sweep syncs up to 500 active markets, with up to 1,000 occurrences per market from 31 days ago onward.

## Duplicate collection protections

- **One run per occurrence:** `market_scheduled_collection.occurrenceId` is unique, `batchId` is unique, and a CHECK ties `PROCESSING`/`COMPLETED` to a linked batch.
- **Single claim:** the run is claimed inside one transaction that locks the market and the schedule row and rechecks state, fingerprint, arming, window, actor, the effective schedule and suspension. Concurrent workers start exactly one run.
- **Deterministic batch key:** `sha256("scheduled", id, fingerprint)`.
- **Immutability trigger:** once a batch is linked, the run's identity, timing evidence and skip list cannot change, only `PROCESSING → COMPLETED` is allowed, and rows cannot be deleted. The batch must be `SCHEDULED` and match the run's market, occurrence, actor and channel.
- **Shared allowance:** the existing obligation allowance index and E.1 reservation are shared with individual and manager batch collection.
- **No retries:** any earlier attempt that reached Stripe for the same obligation skips the vendor (`SCHEDULED_PRIOR_ATTEMPT`).
- **Stale previews:** a stale preview is skipped as `ELIGIBILITY_CHANGED`, never increased.

## Configuration changes during execution

- **Unstarted dates** follow the current effective schedule, replanned on each save, occurrence change and sweep.
- **A started run** keeps its frozen items. Before each item is reserved, and again at dispatch, the guard checks the following. A failing item is skipped with the reason shown, and nothing is charged.

  | Check                         | Reason when it fails             |
  | ----------------------------- | -------------------------------- |
  | Automation still enabled      | `SCHEDULED_AUTOMATION_DISABLED`  |
  | Same schedule and fingerprint | `SCHEDULED_COLLECTION_CHANGED`   |
  | Inside the execution window   | `SCHEDULED_WINDOW_EXPIRED`       |
  | Occurrence not cancelled      | `OCCURRENCE_CANCELLED`           |
  | Market schedule not suspended | `SCHEDULED_AUTOMATION_SUSPENDED` |

- The shared reservation and dispatch paths recheck saved-card authorization, participation, amount and invoice state before contacting Stripe.
- **Already dispatched payments** continue through the existing reconciliation. The guard never blocks recovery.
- Turning off `DEMO_MARKET_PAYMENT_AUTOMATION` or suspending collection (`STRIPE_COLLECTION_SUSPENDED`) stops new starts and new dispatch, while reconciliation continues.

## Recovery

- **Restart within the window:** a run that is due is started on the next sweep.
- **Restart after the window:** the date is recorded as Missed.
- **Started runs:** they resume through `processPending`. Prepared or uncertain journal entries recover through the existing invoice recovery, with no new Stripe operation.
- **Completion:** a run becomes Completed once no item is left pending. Its result rows remain readable from Recent collections.

## Database migrations

1802100000000-ScheduledPaymentCollection remains the original, applied Phase F migration. It added the market default, occurrence overrides, scheduled run history and the batch source.

1802200000000-RetireScheduledCollectionConsent removes the obsolete runtime table and its consent-ending function. If any consent rows exist, the migration preserves their original data in market_booth_scheduled_consent_history, with an update/delete guard. Existing market operations audit entries and saved-card authorizations are retained. The guarded demo migration applied successfully to vendure_demo_market_ops. The old table was empty, and a read-only check confirmed its removal and the unchanged invoice and scheduled run.

Use the existing migration command from the web project.

```powershell
npm.cmd run demo:market-operations:migrate
```

## Environment configuration

The new gate is `DEMO_MARKET_PAYMENT_AUTOMATION=true`, read in `vendure-config.ts` as `scheduledInvoiceCollectionEnabled`. It defaults to off. The guarded demo environment passes it only as `true` or `false`. Scheduled collection is available only when every existing automatic-collection gate also holds. `automaticEnabled()` still requires either the `dev` runtime with the demo arrangement flag, or the `test` runtime with an injected transport on a `vendure_test_*` database. Production automatic collection therefore stays disabled. No live keys, connected accounts or fee policies were added.

## Focused automated verification

The original focused backend tests used a disposable database, a controlled clock and a mocked Stripe transport. They cover shared authorization at admission and dispatch, scheduled execution limits, withdrawal after reservation, individually initiated and bulk collection, duplicate protection and reconciliation. The following results predate the removal of the vendor schedule.

| Check | Result |
| --- | --- |
| Backend schedule model | 7 tests passed |
| Backend financial agreements and automatic collection | 21 groups passed |
| Backend Stripe invoice lifecycle | 15 groups passed with the controlled transport |
| Cleanup migration with synthetic history | The original disclosure, hash and withdrawal record survived intact and were protected against deletion |
| Frontend scheduled collection, occurrence collection, payment method and booth fee tests | 37 tests passed in five files |
| Compilation | Vendure dashboard, server and worker builds passed. Admin and storefront builds passed. |
| Typechecking | Backend TypeScript and storefront Astro checks passed. The web root check still reports diagnostics outside the Phase F files, including admin payments, loyalty, shared table navigation and test fixtures. |

The final correction passed 19 focused frontend tests covering manager settings and results, removal of the vendor schedule from Payment method, and the saved-card flow. The scoped backend TypeScript check and a database-free `BOOTH_PAYMENT_READ` response check passed. The scoped frontend TypeScript check reported an existing possibly undefined `target` in `packages/ui/src/table-navigation.ts`.

The applicant action returns JSON, so removing `scheduledCollection` and its frontend response type required no GraphQL schema or generated client changes.

## Integrated Boerne fixture

A read-only check on December 7, 2026 found that Boerne Farmers Market (channel 26) already has an enabled default schedule. Occurrence 171 has a completed scheduled run from 5:10 PM CST on December 7, recorded as batch 2. The run recorded Sycamore Creek Farm (vendor 93, membership 122) as skipped with AUTHORIZATION_REQUIRED. That result records eligibility when the run started.

Invoice 240 is still a $45.00 draft with no payment attempt. Participation is confirmed. The active saved card ending in 4242 matches the supported historical authorization hash for agreement 23 (version 4). A read-only check with the backend eligibility service confirmed that occurrence 171 and invoice 240 are bound to agreement 22 (version 3), so the obligation still returns AUTHORIZATION_REQUIRED. The normal renewal flow offers agreement 23. Renewing it does not authorize the older obligation or reopen the completed run.

The fee calculation for invoice 240 gives $45.00 in booth fees, a $3.98 online payment fee, and a $48.98 card total. The invoice and accepted agreements were preserved.

## Manual verification

All Phase F manual tests passed on Boerne Farmers Market's existing Stripe Express TEST connection in `vendure_demo_market_ops`. The worker collected the scheduled payment, invoice settlement completed, the receipt and notifications were delivered, and follow-up checks confirmed duplicate payment prevention. The final vendor display correction was verified with the focused automated checks above.

The walkthrough below records the setup used for channel 26. [Occurrence 170](http://localhost:4322/market/occurrences/170?channel=26) is Saturday, December 12, 2026 at 9:00 AM CST.

| Role | Local account | Local demo password |
| --- | --- | --- |
| Boerne manager | `boerne.manager@example.test` | `local-identity-regression-only-password` |
| Sycamore Creek Farm owner | `d1.member@example.test` | `Booth-Fees-Local-Only!2026` |

The owner chose **Attending** on the December 12 date, creating confirmed participation 384. The manager applied existing layout version 85 to the date, approved verified directory entry 132 and assigned booth A01 (space 741, assignment 252). Draft invoice 241 contains one $45.00 booth line and no rentals. It uses accepted agreement 23 (version 4), which matches saved-card authorization version 2 (`4457ca76-93fb-4202-beb2-104cf93aeb2c`), TEST card ending in 4242. No further agreement acceptance, card setup or separate scheduled consent is needed. [Owner attendance](http://localhost:4322/vendor/markets/122/dates/170?channel=159) · [Assignments](http://localhost:4322/market/assignments?channel=26&occurrence=170) · [Invoice 241](http://localhost:4322/market/finances/invoices?occurrence=170&invoice=241&channel=26)

The backend's individual eligibility and preview and the occurrence batch review all passed. Sycamore was the only eligible row in the candidate list used by the scheduled worker. Its agreement window opens at confirmed participation and has no occurrence-start cutoff. It had no payment, prior attempt, active reservation or batch on this date. The old inherited time on occurrence 170 was recorded as Missed before preparation, with no batch. Saving a future custom time creates a new plan for this unstarted date. The verified quote was **$45.00 booth fee + $3.98 online payment fee + $0.00 tax = $48.98 on the card**, including a **$2.25 Stripe application fee**.

During preparation, Boerne's market schedule was turned off through Settings → Payments. Its four unstarted planned runs were canceled through that setting, and the prior default of 19 days before market day at 5:10 PM was retained. Completed occurrence 171, batch 2, invoice 240 and agreements 22 and 23 were preserved. The preparation check also found new Sycamore attendance confirmations on 166, 167 and 168. The fixture uses only 170 and adds no assignments or invoices on those other dates.

Use the existing TEST fee and listener settings. To use the schedule controls, set `DEMO_MARKET_PAYMENT_AUTOMATION=true` in the demo API and worker terminals. Use `DEMO_EMAIL_CAPTURE=true` for local Mailpit delivery. The API, admin and storefront were already running during preparation. If needed, start them using one command per terminal from the web root.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

1. **Keep the worker stopped while configuring.** Stop the already running demo worker with Ctrl+C in its terminal before turning the market schedule on. As manager, open Settings → Payments, check **Collect booth fees on a schedule**, choose **On market day** at **9:00 AM** Central, then **Save scheduled collection** and **Confirm schedule**. Open occurrence 170 and verify that **Use market default** shows December 12 at 9:00 AM CST. [Payment settings](http://localhost:4322/market/settings/payments?channel=26) · [Occurrence 170](http://localhost:4322/market/occurrences/170?channel=26)
2. **Isolate occurrence 170.** In the **Scheduled payment collection** panel on every other upcoming Boerne occurrence with no started run, set **This date** to **Do not collect on a schedule**, then click **Save date schedule** and verify **Disabled**. At preparation those dates were [165](http://localhost:4322/market/occurrences/165?channel=26), [166](http://localhost:4322/market/occurrences/166?channel=26), [168](http://localhost:4322/market/occurrences/168?channel=26), [169](http://localhost:4322/market/occurrences/169?channel=26), [172](http://localhost:4322/market/occurrences/172?channel=26) and [173](http://localhost:4322/market/occurrences/173?channel=26). Check the [occurrence list](http://localhost:4322/market/occurrences?channel=26) for dates added since preparation. Preserve the completed schedules for 167 and 171. Avoid generating new dates until the test is over, since new dates inherit the market default.
3. **Set the intentional TEST time.** On occurrence 170 choose **Custom schedule**, **Before market day**, **5** calendar days, and a Central time **15 minutes ahead** if testing on December 7. If testing on another day before December 12, use the number of Central calendar days from your test day to December 12. On December 12 use **On market day**. If 15 minutes ahead crosses midnight, use the offset for the resulting calendar date. Click **Save date schedule** and **Confirm schedule**. Check the planned timestamp and next collection in the manager interface. Use the owner's **Payment method** panel to verify the card ending in 4242. [Owner payment method](http://localhost:4322/vendor/markets/122?channel=159#booth-fees)
4. **Let the worker start the payment.** With occurrence 170 isolated and its time confirmed, start the guarded demo worker with the existing TEST configuration. Keep the API, Mailpit and worker running through settlement. Leave the manager’s **Collect payments** confirmation untouched. The worker should start the batch on its first sweep at or after the planned time. The start window is 60 minutes.

   ```powershell
   $env:DEMO_MARKET_PAYMENT_AUTOMATION = 'true'
   $env:STRIPE_COLLECTION_SUSPENDED = 'false'
   $env:STRIPE_RECOVERY_ENABLED = 'true'
   $env:DEMO_EMAIL_CAPTURE = 'true'
   npm.cmd run demo:market-operations:worker
   ```

5. **Verify settlement and duplicate protection.** Open the newest **Scheduled** entry under **Recent collections** on occurrence 170. Expect one collected payment for Sycamore and skips for the other candidate rows, so the run can display **Completed with issues**. Invoice 241 should be **Paid** with $45.00 applied and a single Stripe payment. The card total is $48.98. Refresh after a further worker sweep and verify the same batch and payment IDs. Reopen the occurrence checklist and confirm Sycamore is unavailable for another collection. [Occurrence 170](http://localhost:4322/market/occurrences/170?channel=26) · [Invoice 241](http://localhost:4322/market/finances/invoices?occurrence=170&invoice=241&channel=26)
6. **Verify the receipt and turn scheduling off.** As Sycamore, look for the payment confirmation for invoice 241 in Vendor Notifications and the transactional receipt in Mailpit for `d1.member@example.test`. Once delivery completes, turn off Boerne’s **Collect booth fees on a schedule** setting again and save. The completed run and receipt remain available. [Vendor notifications](http://localhost:4322/vendor/notifications?channel=159) · [Mailpit](http://127.0.0.1:8025) · [Payment settings](http://localhost:4322/market/settings/payments?channel=26)
