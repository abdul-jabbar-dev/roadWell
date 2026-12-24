# UniBus / Routewell: baki kaj ar note

Shesh update: 2026-12-23

`[ ]` baki, `[~]` majhpothe thema, `[x]` shesh. Kono kaj baki, skip ba focus-er moto hole ekhane uthbe.

- MIU-r live app: ei folder (`uni-bus-tracker`). Code-e haat deya hoy ni.
- SaaS: `../routewell` (alada copy, nijer local git, kothao push hoy ni). Design: `../routewell/docs/ARCHITECTURE.md`.

## JORURI: MIU-r password internet-e khola

GitHub-er `miu_transport_server`, `_web`, `_app` repo public. Server repo-te `.env` (database password, debug driver login) ar `data.sqlite`, web repo-te `.cert/key.pem` ache. 2026-12-23-e check kora: `.env` login chharai namano jay.

- [ ] Supabase database password bodlano, tarpor host-e (Render) notun ta bosano.
- [ ] Debug driver-er password bodlano ba bondho kora.
- [ ] 3 ta repo private kora.
- [ ] `.env`, `data.sqlite`, `.cert/` git theke sorano (history-teo thake, tai password bodlano-i asol somadhan).
- [ ] Supabase log-e ochena login ache kina dekha.

## MIU-r live app-e ekhono ache emon bug (routewell-e thik kora)

- [ ] Offline trip data harano: save-er age "handled" mark hoy (`server/src/sync.js`).
- [ ] Offline-e par howa stop history-te na thaka (`server/src/sync.js`).
- [ ] Server crash chupchap hoy (`server/src/logs.js`).
- [ ] Admin panel-e role bodlano kaj kore na: confirm-er por purono role-i jay (`web/src/Admin.jsx:174`).
- [ ] `POST /api/logs`-e login ba rate limit nai.
- [ ] `web/.env` theke `DATABASE_URL` ar `DIRECT_URL` sorano.

## Focus: Routewell-er porer kaj

> User 2026-12-23: MIU bad, dhape dhape, age **web-e SaaS-er business architecture**. Phone app ar GPS device tar pore.

- [x] Dhap 1, taka-r bhitti: trial 30 din, bus proti dam, payment lekha, 7 din grace, nije theke bondho/chalu (`server/src/billing.js`).
- [~] **Notun UI design:** canvas-e ekhon 35 ta screen (shurute 5 ta chilo): https://claude.ai/artifact/VvUYs6DMYNUPv1n3piikZw. Apnar motamot-er opekkhay, code-e boshano hoy ni.
  - [x] 2026-12-23: canvas-er sheshe "System map" artboard. Protiti screen kon `web/src` file, API ar table-er sathe juri: 11 ta built, 9 ta partly, 15 ta notun (branch, role, vendor, transport type, parcel, seat, fuel, cost, compliance). Build order: branch+role > transport type > schedule+shift > baki report. 35 tar moddhe 12 ta artboard khule pora, baki gulo title dekhe.
  - [ ] Design baki: Login, Sign up, Join, Customers (superadmin). Live buses, Routes, Buses, People, History-r design canvas-e ache.
  - [ ] Thik korte hobe: branch, vendor, parcel, seat map ki asholei Dhap 2-3-er age lagbe? Egulo boro scope, ARCHITECTURE.md-e nei.
  - [ ] Sample-e ache kintu app-e nai: admin nije transaction ID pathano, "Send another bus", landing page, "Start free trial".
- [ ] Dhap 2: customer nije sign up (company khule trial shuru) ar public landing/pricing page.
- [ ] Dhap 3: prothom din-er guide (location > route > bus > driver > code share), organization settings.
- [ ] Dhap 4: deploy, nijer domain, email.
- [ ] Apnar thik kora baki: dam (ekhon ৳400/bus, onuman), `server/.env`-e `PAY_TO` (bKash/Nagad number).

- [x] **Driver phone app (`mobile/src/driver`):** notun kore lekha: web-er driver page-er sob, 3 ta bhasha, sada/kalo. Dekho `mobile/README.md`.
- [x] **Rider phone app (`mobile/src/rider`):** notun kore lekha: web-er rider page-er sob, 3 ta bhasha, sada/kalo. Play Store-e deyar age `USE_EXACT_ALARM` bad dite hobe (`mobile/README.md`).
- [ ] **External GPS device (Traccar):** design ache, code nai. Age ekta asol device diye test. Thik korte hobe: driver chhara device trip shuru korte parbe kina.
- [ ] **Customer jachai:** 5-10 ta bus-wala protishthan-e kotha bola, ontoto 2 ta taka dite raji kina.
- [ ] **MIU theke malikana / byabosha korar likhito onumoti.**

## Prothom customer live howar age

- [x] Routewell-er Supabase (`dkxnifilsncpudzmyzyn`): 14 ta table toiri, RLS on, server connect hoy. `routewell/server/.env` toiri.
- [ ] **Commit/push-er age:** MIU-r `server/.env`-e (git-e track hoy) ekhon Routewell-er database password boshano. `git restore .env` diye ager ta ferot anun. Push korle Routewell-er password-o public hobe.
- [ ] Prothom superadmin account toiri (app-e register, tarpor `npm run make-superadmin -- email`).
- [ ] MCP-te ekhon database-e likhar khomota ache. Asol data ashar pore URL-e `&read_only=true` jog kora.
- [ ] Protidin backup, ar ekbar restore kore dekha.
- [ ] `/readyz`-e uptime monitor.
- [ ] Nijer ba paid road routing ar map tile (ekhonkar gulo shudhu fair use).
- [ ] Privacy policy (location, phone, student ID, shishu-der totthyo).
- [ ] App-er nijer release keystore.
- [ ] Load test. Purono position muchhe felar niyom.
- [ ] `routewell.com` / `.com.bd`, Play Store, Facebook, DPDT trademark check.
- [ ] Ek pata-r sales proposal.

## Skip ba thema kaj

- [~] **Bazar research (deep research):** majhpothe bondho, report nai. Earning-er hishab gulo onuman.
- Billing: payment superadmin hate lekhe. Prai 10 customer hole bKash/SSLCommerz.
- `npm audit`: mobile-e 14 ta (Expo build tool). `--force` chalabe na.
- Phone app chalie dekha hoy ni.

## Shesh hoyeche

- [x] Routewell server: organizations, join code + admin approval, alada data/live message, superadmin, bus limit, pause.
- [x] Routewell web: join, approve, customer page, notun logo. Browser-e puro flow chalie dekha.
- [x] Test: 72 ta pass (tenant isolation ar purono bug-er test shoho).
- [x] Shudhu school na, je kono organization: `student` > `rider`, `faculty` > `priority`, `campus` > `base` (main location).
- [x] Naam **Routewell**, motto "No hardware. No hassle. Low cost.", logo design 3 (`brand/routewell/`).
- [x] `system-design-skills` install (`.claude/skills/`).
- `brand/pothik/` ager porikkha. `brand/routewell/samples.py` eta byabohar kore, tai emni muchben na.

> Ei file-e security durbolota lekha ache. Code public repo-te dile ei file baad din.
