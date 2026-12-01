# CP106 plan

Branch from independent CP105 at `0ac618a7d05fb86f246b10c1ef4e584272b7d5a0`. Correct C1-UI-01 in `saas/workspace-evidence.js` and add keyed copy in `saas/workspace-evidence-copy.js`. Reuse the existing view generation and authority boundary. Discard expired cursors, retry the first page once and offer deliberate retry on failure. Leave historical tests intact and add a separately named browser regression. Update programme memory, inventory, manifest and checkpoint evidence. No backend, schema or deployment changes.
