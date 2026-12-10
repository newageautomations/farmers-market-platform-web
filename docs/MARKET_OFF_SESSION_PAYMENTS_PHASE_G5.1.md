# Phase G.5.1: expense approval follow-ups

**Status (2026-12-09):** implemented on branch `market-payments-g4` in both repositories. Nothing is committed yet.

**Awaiting your manual verification:** everything in §5.

**Before you test:** restart the API and the worker. The payment fix is server code. No migration is needed.

Follows [MARKET_OFF_SESSION_PAYMENTS_PHASE_G5.md](MARKET_OFF_SESSION_PAYMENTS_PHASE_G5.md).

## 1. What changed

| Request | Change | Where |
| --- | --- | --- |
| Red "Awaiting approval" card | The card under **Outside the vendor’s terms** now uses the same red danger styling as the **Outstanding** balance card when it has an amount awaiting approval. `MoneyRows` gained an optional `tone="owed"`, built from the existing `--status-danger-*` tokens. | `InvoiceDialog.tsx:415`, `InvoiceActions.tsx:126`, `booth-invoices.css:213` |
| Request approval is primary | **Request approval** in the invoice dialog is now the primary button. The collection review is unchanged. | `InvoiceDialog.tsx:440` |
| Approve animation | **Approve and pay** now moves the vendor's dialog to a processing stage: the dialog eases from wide to standard size, and a spinner shows while the charge runs. The result follows with a **Done** button: paid, still processing, bank verification needed, declined or being confirmed.<br>This reuses the G.4 collection pieces: `CollectionOutcomeView` (spinner and result marks) and `useWizardDialogHeight` (size easing). The wording is the vendor's existing payment text.<br>The processing stage stays up while the page re-reads the charge, up to 20 times at 3-second intervals. After that it shows "Payment still processing". An error returns to the review with the message. | `vendor/ExpenseApprovals.tsx:152`, `:260`, `:402`, `:444` |
| Terms layout in the approval dialog | For **Expenses and updated terms**, the terms part now matches **Updated financial terms** under Booth fees and agreements: the same heading and status badge, the same note, the same changes table, and a **Previous terms (unchanged)** dropdown below it.<br>**Root cause:** the API sent the proposed terms without a comparison, so the dialog fell back to the full terms summary. It now compares them with the version they replace and also sends that version's terms, so the policy rows (payment terms, cancellation and so on) split into changed and unchanged on the market-date page too. | API `expense-approval.service.ts:587`; web `vendor/ExpenseApprovals.tsx:479`, `packages/api/src/expense-approvals.ts:105` |
| `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED` | Fixed; details in §2. | API, §2 |
| Additional rentals closed | The **Additional rentals (x)** dropdown is now closed by default. It no longer reopens on Save booth and rental changes or any other re-render: its `open` state was recalculated from the rental quantities on every render, and that is removed. | `Assignments.tsx:1339` |
| Custom expenses placement | Custom expenses now sit directly above **Save booth and rental changes**: a table (if there are any) and then **Add custom expense**.<br>The table has only **Expense** (the name, without the reason) and **Amount**, plus a right-aligned red trash button with no column heading. Its accessible name is "Remove {name}". Expenses already on an issued invoice show no trash button, because they can only change through that invoice.<br>The explanation ("Custom expenses go on the vendor’s draft invoice…") moved into the **Add custom expense** dialog.<br>The table and button sit inside the booth form, but the dialog is rendered after the form with its own form. Its required fields therefore never block **Save booth and rental changes**, and Enter in the dialog adds the expense.<br>A manager who can bill but can't edit booths has no booth form; for them the section stays where it was. | `Assignments.tsx:899`, `:1352`, `:1385`, `:1641`, `CustomExpenses` `:1726`, `CustomExpenseDialog` `:1791`; `assignment-rentals.css:67` |
| Custom expenses are one-time only | **Server:** a **Also update terms for future dates** request that includes a custom expense is rejected with `EXPENSE_APPROVAL_CUSTOM_ONE_TIME`: "Custom expenses can only be approved for this date. Choose This date only to request approval."<br>**Request form:** the option is disabled whenever the outside-terms items include a custom expense, with the hint "Custom expenses are approved for this date only, so a request that includes one can’t update future terms." | API `expense-approval.service.ts:127`; web `ExpenseApprovalRequest.tsx:140`, `:372`, `InvoiceDialog.tsx:689`, `packages/api/src/errors.ts:193` |

## 2. The payment error

**Cause.** The error came from accepting a request that also updates terms (**Expenses and updated terms**):
- Accepting the terms renews the saved-card consent for them.
- That renewal re-reads the original card setup at Stripe.
- The re-read ran inside two transactions: the acceptance's own transaction, and the request transaction that wraps vendor commands.
- The provider guard refuses provider calls inside any transaction, so it threw `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED`. This is the known G.5 limitation "the card-renewal call to the provider runs inside the request transaction".

**Fix (API):**
1. **Outside the request transaction.** `EXPENSE_APPROVAL_ACCEPT` joins the provider card actions (`BOOTH_PAYMENT_RENEW` and the others) that run outside the request transaction (`business-api-boundary.ts:26`). Because the request transaction no longer holds the owner lock, acceptance now re-admits the owner under its own market lock (`expense-approval.service.ts:390`).
2. **Card read before the transaction.** Before its transaction, acceptance now reads the card at Stripe for the updated terms, with no transaction open (`verifyCardForTerms`, `booth-payment-authorization.service.ts:109`; called at `expense-approval.service.ts:383`).
3. **Re-check under the lock.** Inside the transaction, the renewal uses that verified card (`renew`, `booth-payment-authorization.service.ts:680`) and still re-checks, under the market lock, that the same card and setup apply. If they changed in between, acceptance is rejected and nothing is charged.
4. **Charge after commit.** The card charge was already sent after the decision commits; with no outer transaction it is now sent at once. The response can therefore report the real result (for example, paid) instead of always "payment started". If sending it fails, the acceptance stays recorded and the charge is left to recovery, the same as before (`expense-approval.service.ts:414`).

A one-time request never renewed terms, so it never hit this error. It now takes the same path without an outer transaction.

## 3. Decisions

- **Mixed requests are one-time only (confirmed by you, 2026-12-09).** If a draft has a custom expense *and* a booth or rental above the terms, **Also update terms for future dates** is unavailable for that request. To update terms for the booth or rental, remove the custom expense or charge it on a separate request.
- **No heading on custom expenses.** The section above the save button has no "Custom expenses" heading. The table carries its accessible label, and the explanation is in the dialog.
- **Dialog size.** The dialog animates from wide (the review) to standard (processing and result).

## 4. Checks

**Verified (seen in output):**
- API `npx tsc --noEmit -p tsconfig.json`: no errors.
- API `npm run build:local` (dashboard, server and worker): passed.
- Web `npx tsc --noEmit`: 65 errors, the same count as the G.5 baseline, and none in the files changed here.

**Not run (as you asked):** no test suites. The payment fix in particular is untested. When you want automated coverage, run `npm run test:expense-approvals` in the API repository, one suite at a time.

**Assumed (not checked):**
- The vendor dialog's size easing and spinner look right in the browser. No browser preview was used.
- The custom-expenses table's right-aligned trash column renders as intended inside the booth form.
- **Save booth and rental changes** still saves while the Add custom expense dialog is closed. The dialog's required fields are outside the booth form, so they should not block it.
- Stripe test-mode acceptance of a continued request now charges the card.

## 5. Manual testing

Use the environment from G.5 §9 (`vendure_demo_market_ops`, worker running), after restarting the API and worker.

1. **Red card and primary button.** Open a per-unit vendor's draft that has items outside the terms. The **Outside the vendor’s terms** card is red like **Outstanding**, and **Request approval** is the primary button.
2. **Continued approval and payment.**
   - As the manager, request **Also update terms for future dates** for a booth type that isn't covered or is above the maximum.
   - As the vendor owner, open **Expenses and updated terms** on the market page. The terms show the changes table, with **Previous terms (unchanged)** below it.
   - Tick the agreements and the approval, then **Approve and pay**. The dialog shrinks to the processing spinner, then shows the result. There is no `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED` error.
   - The agreement now shows the updated terms in effect.
3. **One-time approval.** Approve a one-time request: same processing stage, then **Approved and paid**.
4. **Custom expenses.**
   - Open a booth assignment for a per-unit vendor. **Additional rentals (x)** is closed; it stays as you leave it after **Save booth and rental changes**.
   - Custom expenses and **Add custom expense** are directly above the save button. Add one: the explanation is in the dialog, and Enter in Description adds it.
   - With the dialog closed, change a rental and click **Save booth and rental changes**: it saves.
   - The table shows the name and amount with a red trash button; remove it with the trash button.
5. **One-time rule.** Request approval on a draft holding a custom expense: **Also update terms for future dates** is disabled and explains why.

## 6. Files

**API** (`P:\coding\farmers-market-platform`):
- `src/plugins/platform-identity/business-api-boundary.ts`
- `src/plugins/market-operations/booth-payment-authorization.service.ts`
- `src/plugins/market-operations/expense-approval.service.ts`

**Web** (`P:\coding\farmers-market-platform-web`):
- `apps/admin/src/market/phase14/InvoiceDialog.tsx`, `InvoiceActions.tsx`, `booth-invoices.css`
- `apps/admin/src/market/phase14/ExpenseApprovalRequest.tsx`
- `apps/admin/src/market/phase14/Assignments.tsx`, `assignment-rentals.css`
- `apps/admin/src/vendor/ExpenseApprovals.tsx`
- `packages/api/src/errors.ts`, `packages/api/src/expense-approvals.ts`
- `docs/MARKET_OFF_SESSION_PAYMENTS_PHASE_G5.1.md` (this report)

**Components:** nothing new was built. Everything reuses existing shared pieces:
- `MoneyRows` (new optional `tone`), `IconButton` with `trash` and `destructive-outline` (as in the Website Library), and `FarmstandTable`.
- `CollectionOutcomeView` and `useWizardDialogHeight` for the approval stages.
- `AgreementStatusBadge` and `FinancialTermsChanges` for the terms.
