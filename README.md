# DealDesk

DealDesk is an Express, MongoDB, React, and Socket.IO demo for deal permissions, configurable discount approvals, deal chat, and asynchronous invoice delivery through a separate BillPort mock service.

## Requirements

- Node.js 18 or later and npm
- MongoDB running locally or a MongoDB URI

## Start the applications

Install dependencies in each app directory:

```sh
cd deal-desk && npm install
cd ../bill-port && npm install
cd ../client && npm install
```

Copy `deal-desk/.env.example` to `deal-desk/.env` and `bill-port/.env.example` to `bill-port/.env`. Set the same shared secret in both files. The DealDesk settings include `MONGO_URI`, `JWT_SECRET`, `BILLPORT_URL`, and `BILLPORT_SHARED_SECRET`; BillPort needs `SHARED_SECRET` and `DEALDESK_WEBHOOK_URL`. Defaults and callback URL examples are in the env files.

Optionally copy `client/.env.example` to `client/.env` to set `VITE_API_URL` and `VITE_BILLPORT_URL` for the web app.

Seed the development database once:

```sh
cd deal-desk && npm run seed
```

Run each process in its own terminal:

```sh
cd deal-desk && npm start
cd bill-port && npm start
cd client && npm run dev
```

- DealDesk API: `http://localhost:4000`
- BillPort: `http://localhost:4001`
- Client: the Vite URL printed by `npm run dev` (normally `http://localhost:5173`). Set `VITE_API_URL` in the client environment if DealDesk uses another URL.

The seed script clears DealDesk collections before inserting records. Use it only with a disposable development database.

## Demo accounts

All seeded users use `password123`.

| User | Email | Scope |
| --- | --- | --- |
| Aisha Khan, sales_exec | `aisha.khan@dealdesk.local` | Own deals, Branch A |
| Ben Carter, sales_exec | `ben.carter@dealdesk.local` | Own deals, Branch B |
| Chloe Nguyen, sales_manager | `chloe.nguyen@dealdesk.local` | Branch A |
| Diego Alvarez, finance | `diego.alvarez@dealdesk.local` | All branches |
| Elena Petrova, admin | `elena.petrova@dealdesk.local` | All branches and settings |

## Client workflows

The client includes email/password login, scoped deal lists and details, deal creation and editing, discount requests, approval decisions with remarks, approval history, configurable discount bands, role permissions and scope management, invoice status/retry/cancel actions, finance-facing integration logs, participant-only chat, unread counts, and live system notifications. All roles can see the **Acceptance Lab** walkthroughs for scenarios 1–9; finance and admin can run the BillPort fault controls for scenarios 5–9. Buttons are shown based on the permissions returned at login; the API remains responsible for enforcing access.

To try the main workflow, log in as Aisha, create a deal, and request a discount. Log in as Chloe and approve the manager step, then use Diego for the finance step. The completed deal creates its local sale and invoice; BillPort delivery continues in the background. Use Elena's Settings page to change approval bands or role permissions. The Messages page lists only threads the current user participates in.

## Approval configuration

The initial database bands are:

| Discount | Chain |
| --- | --- |
| 0–10% | Automatic |
| Over 10–25% | sales_manager |
| Over 25–40% | sales_manager → finance |
| Over 40–100% | sales_manager → finance → admin |

Band and role changes are read from MongoDB at request time. Bands must cover 0 through 100 continuously. Approval actions append history events; a rejection returns the deal to open.

## BillPort and recovery behavior

DealDesk creates the local sale and invoice before starting an outbound push. Push retries use an exponential delay with a cap, a maximum attempt count, a five-second HTTP timeout, a signed body, and a stable invoice idempotency key. Failed invoices can be retried from the Invoices page.

BillPort simulates temporary failures, delayed responses, duplicate and out-of-order webhooks, invalid signatures, and webhook retries. The Acceptance Lab adds deterministic controls to set billing offline/online, block callbacks, replay the same event three times, send a stale event, and send a tampered body. DealDesk verifies the signature on raw bytes before parsing, acknowledges valid webhooks before asynchronous processing, deduplicates by event ID, ignores stale sequence numbers, updates customer balances on payment, and emits invoice notifications to the deal owner. Reconciliation checks stale invoices against BillPort. `RECONCILE_AFTER_MS` and `RECONCILE_INTERVAL_MS` tune its age threshold and poll interval (defaults: 60 seconds and 15 seconds).

BillPort's invoice and idempotency stores are in memory. Restarting BillPort clears those records; keep it running for the retry and webhook demonstrations.

## API collection

Import [`postman/DealDesk-BillPort.postman_collection.json`](postman/DealDesk-BillPort.postman_collection.json) into Postman. It includes DealDesk, BillPort, webhook test-control, and health requests. Set the collection variables and sign webhook bodies with the configured shared secret.

## Validation

The client production build is `cd client && npm run build`. DealDesk and BillPort can be started separately with their respective `npm start` commands. This repository does not include automated end-to-end acceptance tests or a Docker Compose setup.
