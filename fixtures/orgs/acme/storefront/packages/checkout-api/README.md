# Checkout API

Turns a cart into an order: validates stock with inventory-service, takes
payment, and emits `order.placed`.

On-call: #payments-oncall (see docs/runbook.md).
