# ফসল সুরক্ষা

This folder is the isolated source module for `ফসল সুরক্ষা`.

- Static PWA assets and pages live in this module.
- The Bengali crop and variety reference is stored in `data/crops.json` and used only by the Fosol Surokkha crop and prescription lookup interfaces.
- `scripts/build-fosol-surokkha.mjs` publishes the module into `public/fosol-surokkha/`.
- The API is isolated through `api-handlers/fosol-surokkha.js`.
- Fosol data is stored in the separate `fosol_surokkha` MongoDB database.
- Valid Agro ERP routes, users, branding, collections, invoices, payments, dues, and stock remain in the main application.
