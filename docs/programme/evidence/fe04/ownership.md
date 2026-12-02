# FE-04 reservation

The accepted remote FE-03A head is b2e24496c6658048c4b24a8ec709f6b688a25242 with tested ancestor a84af6c0639c7f155d35d2f65e19e03595fa795a. The FE-04 branch was absent at preflight. The checkout is isolated.

Reserve workspace-ui.js for current-context and contextual-link helpers, workspace-customers.js for CRM, workspace-pipeline.js for enquiry/quote/booking/invoice presentation, app.js only for the existing job and workforce list presentation, workspace-stock.js for stock presentation, workspace-finance-platform.js for the subscriber document render, workspace-pipeline.css for the shared operational presentation, and workspace.html for cache versions. Workforce changes are limited to scoped list rendering using existing role-selected data; no workforce authority change. Outside scope: backend, schema, accounting, allocation, telephony, consent, provider and branding authority.
