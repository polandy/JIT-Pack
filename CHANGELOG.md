# Changelog

## [0.38.0](https://github.com/polandy/JIT-Pack/compare/v0.37.0...v0.38.0) (2026-12-29)


### Features

* **excursions:** excursions stand side by side as cards on a wide window (ADR-114) ([980cb8a](https://github.com/polandy/JIT-Pack/commit/980cb8a2a8198ac407e0b19d2bd8788978171dee))
* **shell:** once after an update the app says what is new (G-25, FR-19.13) ([#1082](https://github.com/polandy/JIT-Pack/issues/1082)) ([3517fd1](https://github.com/polandy/JIT-Pack/commit/3517fd1ac8271d08da77a0fd32d7407e9403f57f))

## [0.37.0](https://github.com/polandy/JIT-Pack/compare/v0.36.2...v0.37.0) (2026-12-29)


### Features

* **shell:** the wide head shows the / key on Search (G-12, ADR-114) ([#1078](https://github.com/polandy/JIT-Pack/issues/1078)) ([d062fe0](https://github.com/polandy/JIT-Pack/commit/d062fe0a17ff9557dd69a86a9e95f1c8e5176354))


### Bug Fixes

* a sheet left open never undoes another device's change ([#1063](https://github.com/polandy/JIT-Pack/issues/1063)) ([3abfc0d](https://github.com/polandy/JIT-Pack/commit/3abfc0d109920f210eea0be741d0cc9290debb3a))
* **deps-dev:** bump @vitest/eslint-plugin ([#1071](https://github.com/polandy/JIT-Pack/issues/1071)) ([cb1d401](https://github.com/polandy/JIT-Pack/commit/cb1d401cf617fb47313d808e6dfae5059ff9f0cc))
* **deps:** bump docker/library/alpine ([#1065](https://github.com/polandy/JIT-Pack/issues/1065)) ([2607dc3](https://github.com/polandy/JIT-Pack/commit/2607dc359eb8382467dbe0659464752be229a63a))
* **deps:** bump pocket-id/pocket-id ([#1066](https://github.com/polandy/JIT-Pack/issues/1066)) ([5830576](https://github.com/polandy/JIT-Pack/commit/58305769819d22493f6e4dc79bcd63cc590f86eb))
* **deps:** bump the client npm group and show a page Ionic 9.1.2 leaves hidden ([#1070](https://github.com/polandy/JIT-Pack/issues/1070)) ([4c76f7c](https://github.com/polandy/JIT-Pack/commit/4c76f7c91faf8a6b2a183e157e9b09533034ad56))
* **excursions:** moving one day never overwrites another device's day ([#1069](https://github.com/polandy/JIT-Pack/issues/1069)) ([c2acaf3](https://github.com/polandy/JIT-Pack/commit/c2acaf36ff34750a5ea5a031e859fd86f09ae1a7))
* limit what other websites, open sockets, push and link previews can do to the server ([#1076](https://github.com/polandy/JIT-Pack/issues/1076)) ([6b518df](https://github.com/polandy/JIT-Pack/commit/6b518dfa1cb5a7ce33425cffbc3cab2b22c56bb9))
* merging and undoing keep values, notes and photos ([#1072](https://github.com/polandy/JIT-Pack/issues/1072)) ([17e8f0c](https://github.com/polandy/JIT-Pack/commit/17e8f0c3a115539e8d4b6d3b56b94394e5e723f3))
* **shell:** one bottom toast at a time (G-23) ([#1080](https://github.com/polandy/JIT-Pack/issues/1080)) ([0a30341](https://github.com/polandy/JIT-Pack/commit/0a3034167a50aadaa438f5ab7a145fcfd8e1b6bb))
* **sync:** a late delete or amount change does not lose packed rows ([#1073](https://github.com/polandy/JIT-Pack/issues/1073)) ([825bf10](https://github.com/polandy/JIT-Pack/commit/825bf1019893b17faa908b939479ddaaf8fae28e))
* **sync:** a page whose account changed keeps a change the device refused to store (C2) ([672c630](https://github.com/polandy/JIT-Pack/commit/672c63065965a9df69e50d7cc079c7bacb15a3f4))
* **sync:** a replayed change is answered with what became of it ([#1077](https://github.com/polandy/JIT-Pack/issues/1077)) ([6addd12](https://github.com/polandy/JIT-Pack/commit/6addd126c0012ff16dc0ca327ea370895abaa45a))
* **sync:** the offline queue keeps order and tells the truth ([#1075](https://github.com/polandy/JIT-Pack/issues/1075)) ([c1d977f](https://github.com/polandy/JIT-Pack/commit/c1d977fbd2eb3b1b02ce88af3669159c18806cd1))
* tracks, group changes, restores and reviews keep what is there ([5945606](https://github.com/polandy/JIT-Pack/commit/5945606f31bb518ac844f23ab44654da44589578))
* **whatsnew:** the check refuses what it cannot read ([#1081](https://github.com/polandy/JIT-Pack/issues/1081)) ([89cc23e](https://github.com/polandy/JIT-Pack/commit/89cc23e7d2cc9f6cc5faf7d127f483fdc9287f62))

## [0.36.2](https://github.com/polandy/JIT-Pack/compare/v0.36.1...v0.36.2) (2026-12-26)


### Bug Fixes

* **sync:** nothing of one trip reaches or changes another trip (A5, A6, A10, A11) ([#1061](https://github.com/polandy/JIT-Pack/issues/1061)) ([3a34a7c](https://github.com/polandy/JIT-Pack/commit/3a34a7c67f242030663a136e0b7e82f3ed884e3f))

## [0.36.1](https://github.com/polandy/JIT-Pack/compare/v0.36.0...v0.36.1) (2026-12-25)


### Bug Fixes

* **sync:** a page left open across a login change restarts as the new account and stops using the first one's rows (C2, NFR-4.1b) ([#1060](https://github.com/polandy/JIT-Pack/issues/1060)) ([4e43e1d](https://github.com/polandy/JIT-Pack/commit/4e43e1dad1897a60d354085ea1b77192f1c12c11))
* **sync:** read syncing, not synced, until the first cycle has answered (G-2, FR-19.6) ([#1058](https://github.com/polandy/JIT-Pack/issues/1058)) ([9f52ced](https://github.com/polandy/JIT-Pack/commit/9f52ced211cdee44b9ae5589c21b0d9527822865))

## [0.36.0](https://github.com/polandy/JIT-Pack/compare/v0.35.0...v0.36.0) (2026-12-25)


### Features

* **shell:** no trip view shows the tab bar (ADR-116) ([#1055](https://github.com/polandy/JIT-Pack/issues/1055)) ([0ca8e5f](https://github.com/polandy/JIT-Pack/commit/0ca8e5f5b26f05ff1d205c374b35519e200c5aad))
* **shell:** the kernel's trip views share the scrolling head and the compact row (ADR-116, G-1) ([#1056](https://github.com/polandy/JIT-Pack/issues/1056)) ([f626f23](https://github.com/polandy/JIT-Pack/commit/f626f23095605b89127c7d379c7a12d3e1a29121))
* **shell:** the modules' trip views join the trip frame (ADR-116, G-1) ([#1057](https://github.com/polandy/JIT-Pack/issues/1057)) ([8f4a38f](https://github.com/polandy/JIT-Pack/commit/8f4a38f22493dfee638b085e58824c730b04c05e))
* **trip:** rows of shopping, tasks and excursions live in cards (ADR-116) ([#1054](https://github.com/polandy/JIT-Pack/issues/1054)) ([bc69386](https://github.com/polandy/JIT-Pack/commit/bc693864f1cc0a0cf4a544588ff207a50876bfe7))
* **wide:** the create action of the kernel screens is a head button from 1200 px (ADR-114) ([#1049](https://github.com/polandy/JIT-Pack/issues/1049)) ([bfb691d](https://github.com/polandy/JIT-Pack/commit/bfb691dfd3c1dd055def2eab97c6cef88390f436))
* **wide:** the create action of the module screens is a head button from 1200 px (ADR-114) ([#1052](https://github.com/polandy/JIT-Pack/issues/1052)) ([f5c1cdd](https://github.com/polandy/JIT-Pack/commit/f5c1cdd9c014c2155cf3bfe9b61e7d6b3e115dbe))


### Bug Fixes

* **sync:** a refused series no longer costs the trip made with it (FR-13.1) ([#1051](https://github.com/polandy/JIT-Pack/issues/1051)) ([9275a6a](https://github.com/polandy/JIT-Pack/commit/9275a6a03d29b7115aa12703e7c6c2c6c4456b3f))

## [0.35.0](https://github.com/polandy/JIT-Pack/compare/v0.34.0...v0.35.0) (2026-12-24)


### Features

* **search:** "/" opens the search of the screen ([#1044](https://github.com/polandy/JIT-Pack/issues/1044)) ([2f2e803](https://github.com/polandy/JIT-Pack/commit/2f2e803f36059e3ee15af3d6fc6438bc2a7f70d1))
* **settings:** a default traveller keeps the expiry date of their document (FR-2.5c) ([#1046](https://github.com/polandy/JIT-Pack/issues/1046)) ([ab434ed](https://github.com/polandy/JIT-Pack/commit/ab434ed11df0ff7f8a6ac76393f526a09e667393))
* **store:** a snapshot is written before a migration runs (NFR-4.5) ([e9604a4](https://github.com/polandy/JIT-Pack/commit/e9604a4db29a8491f40f5eca42b549651a22d5aa))
* **trips:** a calendar file for the trip (FR-2.9) ([#1045](https://github.com/polandy/JIT-Pack/issues/1045)) ([952f425](https://github.com/polandy/JIT-Pack/commit/952f4259b7bed0ac46b8d3afce6a5f8b8fc7a4bd))


### Bug Fixes

* **client:** the template editor does not scroll sideways and the preparation badge is readable ([#1041](https://github.com/polandy/JIT-Pack/issues/1041)) ([811fb6e](https://github.com/polandy/JIT-Pack/commit/811fb6e17a6ea0c360dce44814061c22360434b4))
* **review:** the review says why it has nothing to propose (FR-9.2) ([#1043](https://github.com/polandy/JIT-Pack/issues/1043)) ([db1f92c](https://github.com/polandy/JIT-Pack/commit/db1f92cba922814e392ba11f0ec6e12d716898d5))
* **search:** "/" focuses the field of its own screen while the last one is still leaving (G-12) ([#1048](https://github.com/polandy/JIT-Pack/issues/1048)) ([2d2a9c5](https://github.com/polandy/JIT-Pack/commit/2d2a9c58ad03686909e4a43d230716363be1394e))
* **settings:** the move from Local mode names what it leaves behind ([#1037](https://github.com/polandy/JIT-Pack/issues/1037)) ([34ca861](https://github.com/polandy/JIT-Pack/commit/34ca8617cf7c94850c8b7efa84988bde707f39ef))
* **trips:** a series arriving under the open list no longer changes the choice (FR-13.1) ([#1047](https://github.com/polandy/JIT-Pack/issues/1047)) ([cc13331](https://github.com/polandy/JIT-Pack/commit/cc133313476ebf29c051ab50834b77ebb2399031))

## [0.34.0](https://github.com/polandy/JIT-Pack/compare/v0.33.0...v0.34.0) (2026-12-24)


### Features

* **api:** a failed request and a refused change leave a line in the log ([90d8595](https://github.com/polandy/JIT-Pack/commit/90d8595e92dd22645ab1001465d86b687c7f9953))
* **cli:** jitpackd backup writes a consistent snapshot of a running instance ([#1015](https://github.com/polandy/JIT-Pack/issues/1015)) ([a30f15b](https://github.com/polandy/JIT-Pack/commit/a30f15bec8643bb6dd4601e5d563a1eb48936311))
* **sync:** a change that was not sent can be discarded (G-2) ([#1012](https://github.com/polandy/JIT-Pack/issues/1012)) ([2c10ab5](https://github.com/polandy/JIT-Pack/commit/2c10ab553cded904ff441f18c866904e202a2964))
* **sync:** copy all, send all again, and the indicator warns with the number of unsent changes (G-2) ([cd979df](https://github.com/polandy/JIT-Pack/commit/cd979df77afb6d0d0972a2dfef652a6acebfc334))
* **sync:** Server mode asks the browser to keep its storage ([#1034](https://github.com/polandy/JIT-Pack/issues/1034)) ([f9487e1](https://github.com/polandy/JIT-Pack/commit/f9487e1b92f9e9efd4caf2b92894bd574dea2701))


### Bug Fixes

* **api:** /health answers 503 when the database does not ([#1013](https://github.com/polandy/JIT-Pack/issues/1013)) ([64eb718](https://github.com/polandy/JIT-Pack/commit/64eb71843c9e4f3f2be9e72e25fc01b9c4c7bfcf))
* **client:** a view tapped during a page change is shown, not an empty screen (G-9) ([#1024](https://github.com/polandy/JIT-Pack/issues/1024)) ([f45ba5f](https://github.com/polandy/JIT-Pack/commit/f45ba5f157e96df89ceaf41a24215932bdde01ba))
* **deps:** bump pocket-id/pocket-id ([#1028](https://github.com/polandy/JIT-Pack/issues/1028)) ([e535f0e](https://github.com/polandy/JIT-Pack/commit/e535f0e0532d82ad0f8576f554560ee23de10b37))
* **store:** the newer-database refusal points to the backup, not to rm (ADR-067) ([#1014](https://github.com/polandy/JIT-Pack/issues/1014)) ([cea7d63](https://github.com/polandy/JIT-Pack/commit/cea7d63ed27a4607e9f1fba4085f0c04a3a932e2))
* **sync:** a corrected device date takes effect without a reload (C3) ([#1020](https://github.com/polandy/JIT-Pack/issues/1020)) ([829bcdc](https://github.com/polandy/JIT-Pack/commit/829bcdc988941995ba13d49807f1b61302320a42))
* **sync:** every refusal before the store repairs the row on the device (ADR-031) ([02ec38c](https://github.com/polandy/JIT-Pack/commit/02ec38cb694651085b4b4abf2b3046902bad14cb))
* **sync:** no change goes out under another login or counts as applied unconfirmed ([#1010](https://github.com/polandy/JIT-Pack/issues/1010)) ([426f494](https://github.com/polandy/JIT-Pack/commit/426f494302cb661ce5dc71c760facda39c8148a4))

## [0.33.0](https://github.com/polandy/JIT-Pack/compare/v0.32.2...v0.33.0) (2026-12-23)


### Features

* **sync:** a change that was not sent can be sent again (G-2) ([#1008](https://github.com/polandy/JIT-Pack/issues/1008)) ([ebdb176](https://github.com/polandy/JIT-Pack/commit/ebdb176da317197fa225336912462d58562467be))
* **sync:** the sync sheet lists the changes that were not sent (G-2) ([#1005](https://github.com/polandy/JIT-Pack/issues/1005)) ([3ce1a43](https://github.com/polandy/JIT-Pack/commit/3ce1a434bfc33500682f9d363912dda476f30b66))


### Bug Fixes

* **prompts:** a name typed while the prompt arrives is kept (FR-31.11) ([#1009](https://github.com/polandy/JIT-Pack/issues/1009)) ([ac8a3b8](https://github.com/polandy/JIT-Pack/commit/ac8a3b87718714c09d0e4f0c711617874d6c3969))
* **sync:** a carried-over outbox sends nothing twice and nothing under another account ([#1007](https://github.com/polandy/JIT-Pack/issues/1007)) ([560fc49](https://github.com/polandy/JIT-Pack/commit/560fc497e50a81efc58ffe91a2f68797177d614e))
* **sync:** the account that made a set-aside change can send it again (C2) ([#1003](https://github.com/polandy/JIT-Pack/issues/1003)) ([ffcfa57](https://github.com/polandy/JIT-Pack/commit/ffcfa57a3a48e9cb5c66eab6517e58c9e4e0e165))

## [0.32.2](https://github.com/polandy/JIT-Pack/compare/v0.32.1...v0.32.2) (2026-12-22)


### Bug Fixes

* **client:** WebKit keeps a group's heading with its card and the full 44 px target ([#999](https://github.com/polandy/JIT-Pack/issues/999)) ([e7a3682](https://github.com/polandy/JIT-Pack/commit/e7a3682e6d6bdab630fcd32b81a0bf200489b487))
* **deploy:** move the Pocket ID stack to v3.1.0 ([#986](https://github.com/polandy/JIT-Pack/issues/986)) ([5214e38](https://github.com/polandy/JIT-Pack/commit/5214e38908426df8fe93c3243fc8a55efe986287))
* **sync:** a pull from 0 never hands out a cursor below the purge horizon ([#990](https://github.com/polandy/JIT-Pack/issues/990)) ([6f1f20f](https://github.com/polandy/JIT-Pack/commit/6f1f20f6003a095e8bf0c611e772d3e5f689a28e))
* **sync:** an interrupted replay starts again ([#995](https://github.com/polandy/JIT-Pack/issues/995)) ([59f3010](https://github.com/polandy/JIT-Pack/commit/59f301078a0e38c49ea49bd5db325ad44740c5a8))
* **sync:** only JIT-Pack's own refusal parks a batch or ends a session ([#996](https://github.com/polandy/JIT-Pack/issues/996)) ([9c6f4d7](https://github.com/polandy/JIT-Pack/commit/9c6f4d7c9bca1e2a8f1ccf5de21406e67537b243))
* **sync:** refuse a pull cursor beyond the feed's head ([#997](https://github.com/polandy/JIT-Pack/issues/997)) ([a9ae5b7](https://github.com/polandy/JIT-Pack/commit/a9ae5b77ff1be06091c4efa45e8c8a65648707db))

## [0.32.1](https://github.com/polandy/JIT-Pack/compare/v0.32.0...v0.32.1) (2026-12-19)


### Miscellaneous Chores

* **release:** release 0.32.1 ([#978](https://github.com/polandy/JIT-Pack/issues/978)) ([8d3d64f](https://github.com/polandy/JIT-Pack/commit/8d3d64f86647407b847a6325899205f38a9e8077))

## [0.32.0](https://github.com/polandy/JIT-Pack/compare/v0.31.0...v0.32.0) (2026-12-04)


### Features

* **client:** wide desktop frame with sidebar, head actions and wide measure (ADR-114) ([#964](https://github.com/polandy/JIT-Pack/issues/964)) ([d530dfc](https://github.com/polandy/JIT-Pack/commit/d530dfc1babc383341dc91c6c280d9233e8efc29))
* one-time WebSocket ticket, sealed IdP token, lazy locale and bundle budget (C8, A5) ([#958](https://github.com/polandy/JIT-Pack/issues/958)) ([6c51e15](https://github.com/polandy/JIT-Pack/commit/6c51e1572ebd5d124b5ffc50a28b9cf164a95502))
* **sync:** server mode keeps a row cache on the device (ADR-112) ([#955](https://github.com/polandy/JIT-Pack/issues/955)) ([a6ac0d5](https://github.com/polandy/JIT-Pack/commit/a6ac0d5a73ad1dc5afcb5e6392ea1c457ca5cb04))

## [0.31.0](https://github.com/polandy/JIT-Pack/compare/v0.30.0...v0.31.0) (2026-12-03)


### Features

* **ui:** contrast and touch targets (review slice 7) ([#952](https://github.com/polandy/JIT-Pack/issues/952)) ([bc7621d](https://github.com/polandy/JIT-Pack/commit/bc7621d61b5ecaed3d2a2d6af91d29cf77a36a84))
* **ui:** labelled view bar, the list rule and Local's chip (ADR-111) ([#954](https://github.com/polandy/JIT-Pack/issues/954)) ([9c76c9d](https://github.com/polandy/JIT-Pack/commit/9c76c9dd081312d27a713a8eb0c3baabbae1b2d5))

## [0.30.0](https://github.com/polandy/JIT-Pack/compare/v0.29.0...v0.30.0) (2026-12-03)


### Features

* **local:** full copy of the device, a lasting not-saved state and one tab at a time ([#951](https://github.com/polandy/JIT-Pack/issues/951)) ([5431328](https://github.com/polandy/JIT-Pack/commit/5431328badb699874a3caf26482e27f3220d1ac6))
* **sync:** bound the change feed by device cursors, document backup and restore ([#948](https://github.com/polandy/JIT-Pack/issues/948)) ([59cbd32](https://github.com/polandy/JIT-Pack/commit/59cbd32e452fcd8369d138d51711f13a7b65d75a))
* **sync:** outbox rows carry their account; another account's are parked ([#949](https://github.com/polandy/JIT-Pack/issues/949)) ([48bccad](https://github.com/polandy/JIT-Pack/commit/48bccadd0ce7f301b3fe3d1935373bb564033ffa))


### Bug Fixes

* harden CSP, request deadlines, OIDC nonce, per-user idempotency and upload sniffing ([#947](https://github.com/polandy/JIT-Pack/issues/947)) ([12d9fc7](https://github.com/polandy/JIT-Pack/commit/12d9fc70487af3847833221c73a24f137c5196fd))
* serialise auth refresh across tabs and cap the push clock horizon ([#945](https://github.com/polandy/JIT-Pack/issues/945)) ([628e838](https://github.com/polandy/JIT-Pack/commit/628e838e00952fcb17732f4b11b8ed73e981d5f0))
* **sync:** one spelling per instance in the outbox stamp ([#950](https://github.com/polandy/JIT-Pack/issues/950)) ([894c0a3](https://github.com/polandy/JIT-Pack/commit/894c0a3b37c6a2217406b6386e868d8959d5ec35))

## [0.29.0](https://github.com/polandy/JIT-Pack/compare/v0.28.2...v0.29.0) (2026-12-02)


### Features

* boot and error states (G-24) ([ff85a26](https://github.com/polandy/JIT-Pack/commit/ff85a2693d44c2822912c4fbe16f9a83077ff1e6))

## [0.28.2](https://github.com/polandy/JIT-Pack/compare/v0.28.1...v0.28.2) (2026-11-20)


### Bug Fixes

* an insert onto an existing row keeps its author (invariant 3) ([#930](https://github.com/polandy/JIT-Pack/issues/930)) ([37bef23](https://github.com/polandy/JIT-Pack/commit/37bef2369616ab55e8d22703c675268eb06505a5))
* honest sync status (failed drain stays offline, 30 s request timeout) ([#932](https://github.com/polandy/JIT-Pack/issues/932)) ([1137e60](https://github.com/polandy/JIT-Pack/commit/1137e606a5eb4eeed53be3ec41c74122c492556e))
* undo after a bulk delete keeps an entry's idea link (FR-30.9, FR-29.13) ([#933](https://github.com/polandy/JIT-Pack/issues/933)) ([b7846fe](https://github.com/polandy/JIT-Pack/commit/b7846fe8ac0f7784106b58f7802969a9e1575581))

## [0.28.1](https://github.com/polandy/JIT-Pack/compare/v0.28.0...v0.28.1) (2026-11-06)


### Bug Fixes

* **api:** retry OIDC discovery in the background instead of exiting ([#895](https://github.com/polandy/JIT-Pack/issues/895)) ([08eae76](https://github.com/polandy/JIT-Pack/commit/08eae76734c659067e618edb4308b03e69afc06d))

## [0.28.0](https://github.com/polandy/JIT-Pack/compare/v0.27.0...v0.28.0) (2026-10-30)


### Features

* a preparation step on a day-plan entry, due a lead before it or on a day of its own (FR-29.21, FR-29.15) ([74988ab](https://github.com/polandy/JIT-Pack/commit/74988abb957c518197397f1e2800b100f1d2708a))
* the day plan's task line carries the task's reminder time (FR-7.18, FR-29.15) ([bf77808](https://github.com/polandy/JIT-Pack/commit/bf77808cca0b82396cbbc1088f535f024204027f))


### Bug Fixes

* a scroll's own end closes the FR-21.17 gesture window, not a timer's silence ([b74d751](https://github.com/polandy/JIT-Pack/commit/b74d75102f96aec54ef1af476ce5ed79e52c5e32))
* a shared master item across travelers' rows lands as one, not N ([0374cea](https://github.com/polandy/JIT-Pack/commit/0374cea74d71414b61df43feb9d7f74f4bce4646))
* M25's no-op batch snackbar offers no undo of the act before (E2E-M25-24, FR-7.8) ([#861](https://github.com/polandy/JIT-Pack/issues/861)) ([04d380a](https://github.com/polandy/JIT-Pack/commit/04d380acaaee9fa4762a1acbe4e15fc8f9ed0b57))
* M4's browse sheet settles a set with nothing left open (E2E-M4-162, FR-25.13f) ([#864](https://github.com/polandy/JIT-Pack/issues/864)) ([cea636b](https://github.com/polandy/JIT-Pack/commit/cea636b9c46ccff1fb86e01ddc718334ec5fd6d8))
* notification toasts show one at a time, a burst becomes one summary (FR-6.2, G-23) ([07a259d](https://github.com/polandy/JIT-Pack/commit/07a259d38284103b62a6b3728274240a49ee53ce))
* the browse sheet's pack verb leaves a skipped row skipped (FR-25.13f, M4) ([#855](https://github.com/polandy/JIT-Pack/issues/855)) ([5e6ff4e](https://github.com/polandy/JIT-Pack/commit/5e6ff4e20e3c0ede7761e94eb7ee42f65b0e0658))
* tighten the Today card's empty line in the dashboard hero ([180e332](https://github.com/polandy/JIT-Pack/commit/180e3322a4cc2eafc170faa8a4f06806c87f74ed))

## [0.27.0](https://github.com/polandy/JIT-Pack/compare/v0.26.0...v0.27.0) (2026-10-24)


### Features

* a packed row takes a short pack note, written from the pack snackbar and read on the row and in M5 (FR-25.33) ([#841](https://github.com/polandy/JIT-Pack/issues/841)) ([54a079f](https://github.com/polandy/JIT-Pack/commit/54a079fd276c58045a65992c88386dd6cb494816))
* a planning trip names what the series' last trip missed, and a trip's series is editable on its properties (FR-9.5, FR-2.7, [#842](https://github.com/polandy/JIT-Pack/issues/842)) ([40222ef](https://github.com/polandy/JIT-Pack/commit/40222ef9c45478a0bc9d6de6ef8e4cf31830b9be))
* a series carries tasks for every trip in it, due a lead before the trip start (FR-13.4, ADR-106) ([#847](https://github.com/polandy/JIT-Pack/issues/847)) ([ad0462e](https://github.com/polandy/JIT-Pack/commit/ad0462eba084320818bc1437f47d379348041fe8))
* a task may carry a reminder time on its due day, reminded at that time on the server's clock (FR-7.18, ADR-105) ([#845](https://github.com/polandy/JIT-Pack/issues/845)) ([1f5fa91](https://github.com/polandy/JIT-Pack/commit/1f5fa91c44f12f09ef3dc67d55fcdba70420f2f7))
* an idea carries its own preparation, each step due its lead before the idea's day (FR-29.21, ADR-104) ([6e93923](https://github.com/polandy/JIT-Pack/commit/6e93923b9665f89251f32a464ffa7d09bb7d2c11))
* **client:** the tag chooser offers every tag, folded to two lines behind „Alle N zeigen“ (FR-24.1, M10) ([#840](https://github.com/polandy/JIT-Pack/issues/840)) ([25ded62](https://github.com/polandy/JIT-Pack/commit/25ded624bf535569ad1046edff0be36e47dfdda3))
* **g12:** a tab root holds search and ⋮ alone — the imports and M9's view become words (FR-24.4, FR-24.9, ADR-050 amendment 1, UX-05) ([#708](https://github.com/polandy/JIT-Pack/issues/708)) ([006c657](https://github.com/polandy/JIT-Pack/commit/006c657e08a1bfea41c733bf4e3d2d562e5e4b56))
* **g12:** the trip switcher's row says it scrolls — fades, snap, the current pill centred (FR-21.21, ADR-051 amendment 5, UX-04) ([#706](https://github.com/polandy/JIT-Pack/issues/706)) ([04965ae](https://github.com/polandy/JIT-Pack/commit/04965ae46f9fff2130be7d1c9326b59c16e2e48d))
* **g22:** the app greets with its mark — the backpack packs itself and flies into the app bar, once per start, off in M17 (FR-21.29, G-22) ([#724](https://github.com/polandy/JIT-Pack/issues/724)) ([3c552b4](https://github.com/polandy/JIT-Pack/commit/3c552b4872826a1b979680d04da3cc32a1267835))
* **g9,g12:** on desktop the page's cluster ends where the column does — sync glyph and gear keep the corner (G-9, G-12, ADR-050 amendment 2, UX-14) ([#722](https://github.com/polandy/JIT-Pack/issues/722)) ([1b69f77](https://github.com/polandy/JIT-Pack/commit/1b69f77c8ded0065c76c0da2580959745e797351))
* judge a trip afterwards in three verdicts and a reason (FR-9.6, ADR-103) ([#843](https://github.com/polandy/JIT-Pack/issues/843)) ([e835fa8](https://github.com/polandy/JIT-Pack/commit/e835fa82ea40e5eeaccd344b587c30ef89468b96))
* **m11,m21:** every row says whose it is — the traveller on M11's second line, one M21 line per thing written pro Person (FR-10.2, FR-27.5, UX-13) ([#721](https://github.com/polandy/JIT-Pack/issues/721)) ([ab30a0d](https://github.com/polandy/JIT-Pack/commit/ab30a0d56f7de05386e5cca23992062aa73f292c))
* **m1:** on the road the hero works the day, the packing one line below (FR-7.10, UX-02) ([#699](https://github.com/polandy/JIT-Pack/issues/699)) ([33cc81d](https://github.com/polandy/JIT-Pack/commit/33cc81df8ae1626fb73fa255289ffdae3623f6a4))
* **m1:** what is due stands in the head — the due line replaces the opening toast, each count leading to its block (FR-7.11, FR-30.10, UX-15) ([#723](https://github.com/polandy/JIT-Pack/issues/723)) ([952a45d](https://github.com/polandy/JIT-Pack/commit/952a45d22e429d07e5ced23be09342f00441d28a))
* **m28,m29:** the idea sheet leads with its next step — Auf die Shortlist, Einplanen… into M29, Gemacht; the rest behind ⋮ (FR-29.2, FR-29.14, FR-21.12, UX-12) ([#720](https://github.com/polandy/JIT-Pack/issues/720)) ([37b9b1c](https://github.com/polandy/JIT-Pack/commit/37b9b1ccbc2d503371ff56ea4b1fcd0a7b9d7e12))
* **m29,m31:** one word per meal slot — the short noun in M29's time column, Mahlzeit as its label, zw. retired (§3.33, FR-29.15, UX-10) ([#718](https://github.com/polandy/JIT-Pack/issues/718)) ([57a38d6](https://github.com/polandy/JIT-Pack/commit/57a38d63cccfd8f0131867180314f947873ab3bd))
* **m29:** one shape per meaning on a day line — a task's checkbox, named rings, no idea tick; the time column says a time, a slot, ganztags or nothing (FR-29.15, UX-09) ([#717](https://github.com/polandy/JIT-Pack/issues/717)) ([eaec092](https://github.com/polandy/JIT-Pack/commit/eaec092cc16257c08b40ea6baeff675af535b1f0))
* **m2:** the hero is M1's card — no glyph row, the phase and day line, a ⋮ for a mouse (FR-21.15, UX-06) ([#713](https://github.com/polandy/JIT-Pack/issues/713)) ([922a503](https://github.com/polandy/JIT-Pack/commit/922a5034cd56ae99cca66b4827fb726717e8fe95))
* **m31,m5:** every chip whole — slots in short words, days under the fades, for-whom toggles as wide as their word (G-13, FR-25.28, FR-33.1, UX-08) ([#716](https://github.com/polandy/JIT-Pack/issues/716)) ([8d7c1b1](https://github.com/polandy/JIT-Pack/commit/8d7c1b105524b73f4ffe6b279ff4b421ef139ead))
* **m3:** the dates on step 1, a footer that stays put — Schritt n · Name in the head, M9's search row on step 3 (FR-2.1c, G-16, UX-11) ([#719](https://github.com/polandy/JIT-Pack/issues/719)) ([d1007ee](https://github.com/polandy/JIT-Pack/commit/d1007ee280c4f3bbf5ee1edcbc7f37efc04d90d6))
* **m4:** the who column is the lead slot — every name one slot in (FR-25.28, UX-03) ([#704](https://github.com/polandy/JIT-Pack/issues/704)) ([f336264](https://github.com/polandy/JIT-Pack/commit/f336264885ece4b98011a8c105c24d6f7555d1e6))
* **m6,m25:** the ＋ is the one door to the composer — closed at rest, open on an empty list (FR-21.24, FR-30.6, FR-7.14, UX-07) ([#715](https://github.com/polandy/JIT-Pack/issues/715)) ([ba1cbe8](https://github.com/polandy/JIT-Pack/commit/ba1cbe88c2a6106e37f244544c6dacc2fc8f2732))
* **planner:** an idea carries any number of links, each named and sorted by hand (FR-29.22, ADR-107) ([2c72837](https://github.com/polandy/JIT-Pack/commit/2c7283741f45158f65d42b324e993447da69f259))


### Bug Fixes

* an older presence snapshot is never sent after a newer one (FR-4.6, G-10) ([#836](https://github.com/polandy/JIT-Pack/issues/836)) ([ff9f98c](https://github.com/polandy/JIT-Pack/commit/ff9f98cf98de677994716a3d1e81a700d21d01a1))
* **client:** an alias whose target is itself aliased is no alias (ADR-069) ([#789](https://github.com/polandy/JIT-Pack/issues/789)) ([6ab9608](https://github.com/polandy/JIT-Pack/commit/6ab960829df2b3b398dba94ad07eaadad4523b91))
* **client:** every screen reads the orchestrator's clock; M1's late packers stand on the local day (FR-5.1) ([#702](https://github.com/polandy/JIT-Pack/issues/702)) ([c239493](https://github.com/polandy/JIT-Pack/commit/c239493e9359445ded6c840b41fdd88c178d9326))
* **client:** M27's browse sheet adds a free thing packed or skipped, not open (ARCH-21b) ([#773](https://github.com/polandy/JIT-Pack/issues/773)) ([e5ff70c](https://github.com/polandy/JIT-Pack/commit/e5ff70c3a6d7e788b9757023f42572c2e4fb8ca7))
* **g14:** a row menu lists acts, flags, then the delete — a hairline between, the delete in Ember (G-14, FR-5.5, FR-24.15, UX-22) ([#738](https://github.com/polandy/JIT-Pack/issues/738)) ([28693a9](https://github.com/polandy/JIT-Pack/commit/28693a98b6410a819ccf52aa03e2642a9a0412dd))
* **m26:** the thread view heads with its title or *Notiz* — an untitled note's words stand once (FR-7.13, UX-17) ([#728](https://github.com/polandy/JIT-Pack/issues/728)) ([675111b](https://github.com/polandy/JIT-Pack/commit/675111bf2468997587dc2ee9e752f8c2d93196e8))
* **m2:** a planned row is name, dates and one chip — both group counts on it, the changes in a sheet behind it (FR-27.4, UX-20) ([#735](https://github.com/polandy/JIT-Pack/issues/735)) ([fdb27a6](https://github.com/polandy/JIT-Pack/commit/fdb27a6acb5aa93a21088515719aa218fe3142ab))
* **m4:** the search opens in the progress card's place in the sticky band, its ✕ the round control (G-12, FR-25.11k, G-14, UX-18) ([#730](https://github.com/polandy/JIT-Pack/issues/730)) ([e8e612a](https://github.com/polandy/JIT-Pack/commit/e8e612a247b14913b26462fa2cac2b5770faa504))
* **m5:** Vorher kaufen takes no new row once the trip is under way, not only once the packing is closed (ARCH-32ec) ([#832](https://github.com/polandy/JIT-Pack/issues/832)) ([b6964e8](https://github.com/polandy/JIT-Pack/commit/b6964e86bd5fa6fadcd5bc13558e09fde7cc1255))
* **m7,m8:** the section head's count ends where its card ends — the head inset by what holds it (FR-21.11, G-13, UX-16) ([#725](https://github.com/polandy/JIT-Pack/issues/725)) ([5ee2d6b](https://github.com/polandy/JIT-Pack/commit/5ee2d6b37a8ccb1221addf83ab5278abd68e5f97))
* **m9:** under its own tag's heading a row stops borrowing the tag's mark — the slot stays, empty (G-15, FR-24.13, FR-28.4, UX-19) ([#734](https://github.com/polandy/JIT-Pack/issues/734)) ([eb8b1ef](https://github.com/polandy/JIT-Pack/commit/eb8b1ef76b967820084532661693ab7379cd1e73))
* **planner:** deleting an excursion made from an idea takes the idea's day with it (FR-29.15) ([#796](https://github.com/polandy/JIT-Pack/issues/796)) ([f3b12ec](https://github.com/polandy/JIT-Pack/commit/f3b12ece54873fdb41380a2420083f09f4703912))
* **store:** server-owned columns are one pipeline step, and a revert runs it with the scope (ARCH-03, NFR-4.2a) ([5f65706](https://github.com/polandy/JIT-Pack/commit/5f657060f08f9735715b775b96d21d762cdeb851))
* **sync:** a push's side effects read each mutation's own verdict (Sync-API §5, FR-6.2, G-3) ([#698](https://github.com/polandy/JIT-Pack/issues/698)) ([8b9b429](https://github.com/polandy/JIT-Pack/commit/8b9b42970f6324d59de31b5eb412b14e554cfd2c))
* **tasks:** every writer of a new task asks whether the trip is under way, not the packing stamp alone (ARCH-32eb) ([#831](https://github.com/polandy/JIT-Pack/issues/831)) ([c63560f](https://github.com/polandy/JIT-Pack/commit/c63560f2d026f7c10ea95f7487b2e28b3183e850))
* the words the family trips over — a trip is copied, the URL stands in a field, the build lives in M17, M5's glance names exceptions (UX-21) ([#736](https://github.com/polandy/JIT-Pack/issues/736)) ([524f4d3](https://github.com/polandy/JIT-Pack/commit/524f4d39cf2b4aefcde4af6c7e22137975dc081d))
* **wiregen:** a frame table refuses a key that is a constant of another enum (ARCH-05c) ([#806](https://github.com/polandy/JIT-Pack/issues/806)) ([be87145](https://github.com/polandy/JIT-Pack/commit/be87145cfd780d952f855d51ab76d302e836898c))

## [0.26.0](https://github.com/polandy/JIT-Pack/compare/v0.25.0...v0.26.0) (2026-10-06)


### Features

* **m27:** changing a connection starts from its own stops and times, editable by hand (FR-29.18) ([#694](https://github.com/polandy/JIT-Pack/issues/694)) ([5620230](https://github.com/polandy/JIT-Pack/commit/5620230f9d85c00b63bdddf8c69a0c1431f15e48))
* **m29:** a day-plan entry names whom it is for, and the plan narrows to some travellers (FR-29.15) ([#692](https://github.com/polandy/JIT-Pack/issues/692)) ([f1098e5](https://github.com/polandy/JIT-Pack/commit/f1098e541a3c85170ee2b00ae864e0501c1f2886))
* **m6:** what was bought stands under the day it was bought (FR-30.15) ([#695](https://github.com/polandy/JIT-Pack/issues/695)) ([a2c1bbf](https://github.com/polandy/JIT-Pack/commit/a2c1bbf591675715cd2c32968f294d9601983cd5))


### Bug Fixes

* **drag:** the edge scroll keeps its pace on a slow device and stops at once at its end (G-21, FR-33.15) ([#696](https://github.com/polandy/JIT-Pack/issues/696)) ([8eb2ec8](https://github.com/polandy/JIT-Pack/commit/8eb2ec8743c9f3d8c01def8c05a7c764b4e74d33))
* **m27:** a save pressed as the taken connection opens is not lost; the sheet says when it stands (E2E-M27-18, FR-29.18) ([#697](https://github.com/polandy/JIT-Pack/issues/697)) ([8472caa](https://github.com/polandy/JIT-Pack/commit/8472caa19c09e54295e9d8f0ed7ebfe93b4b6ef8))

## [0.25.0](https://github.com/polandy/JIT-Pack/compare/v0.24.0...v0.25.0) (2026-10-05)


### Features

* **deploy:** a household stack with Pocket ID behind Traefik — accounts without an identity provider of your own ([#666](https://github.com/polandy/JIT-Pack/issues/666)) ([e9af339](https://github.com/polandy/JIT-Pack/commit/e9af339339dfab1e697f05269d09dd051d6fcd74))
* **m27:** an excursion's day — the way there, the route and the way back, with the time on the spot (FR-29.18, FR-31.15) ([30eff85](https://github.com/polandy/JIT-Pack/commit/30eff857b1a190c26b4caaaedbe5f443af76e4a6))
* **m29:** an entry carries its connection — the Swiss timetable in a step, from where one is, on a map (FR-29.15, FR-29.18, ADR-086) ([#682](https://github.com/polandy/JIT-Pack/issues/682)) ([ba213e8](https://github.com/polandy/JIT-Pack/commit/ba213e8775ea62befecdba751d1295c4f2e1c73e))
* **m31:** a meal is dragged to another day and slot; every drag carries a chip above the finger and scrolls at the edge (FR-33.15, G-21, ADR-094) ([#689](https://github.com/polandy/JIT-Pack/issues/689)) ([7694ee5](https://github.com/polandy/JIT-Pack/commit/7694ee52d7e40b26b824b74304dc9e4cb9664e96))
* **m31:** a meal moved days later asks whether its bought fresh ingredients last (FR-33.15) ([#690](https://github.com/polandy/JIT-Pack/issues/690)) ([f26e201](https://github.com/polandy/JIT-Pack/commit/f26e201631fdd52baf5b59b7b0645c9a65239b30))
* **m31:** a trip's meal plan — meals on the day plan, their ingredients on the shopping list (§3.33, ADR-092) ([#684](https://github.com/polandy/JIT-Pack/issues/684)) ([9ce0730](https://github.com/polandy/JIT-Pack/commit/9ce07308f010a1d5339f4ad57183b8455c775779))
* **m31:** ingredients are remembered across trips and summed on the shopping list, fresh food only across a day (FR-33.12–33.14, ADR-093) ([#686](https://github.com/polandy/JIT-Pack/issues/686)) ([e888907](https://github.com/polandy/JIT-Pack/commit/e888907ff8f2f214222487ed97fc9899f1fbf212))
* **m6:** a bought entry goes back on the list from its row, the purchase kept (FR-30.14, E2E-M6-41) ([b7ee9de](https://github.com/polandy/JIT-Pack/commit/b7ee9de3bc69395571bc52191f8b8d1119885a83))
* **planner:** an excursion's connections are added on its screen and shown on the day plan (FR-29.18) ([876b9b4](https://github.com/polandy/JIT-Pack/commit/876b9b47072d20e1a4acc4a3eaf73d9f1ddba10e))
* **planner:** an idea and the excursion made from it are one line on the day plan (FR-29.13, FR-29.15) ([708a47e](https://github.com/polandy/JIT-Pack/commit/708a47e57e0621852ff9c032b8c745133596e448))


### Bug Fixes

* **i18n:** dates and numbers follow the device's region, read from its time zone (NFR-4.12) ([#685](https://github.com/polandy/JIT-Pack/issues/685)) ([b2a86cc](https://github.com/polandy/JIT-Pack/commit/b2a86cc524caf389d4c0bec40753411b880c1c0d))
* **m1:** a tap on the hero's preview opens the trip in place; the e2e worker is blocked outside the PWA cases (E2E-M1-01, E2E-FLOW-09) ([#688](https://github.com/polandy/JIT-Pack/issues/688)) ([1014368](https://github.com/polandy/JIT-Pack/commit/1014368788b0b4dd90881c4ea518f1ac8f5957c3))
* **m28:** removing an idea waits for its sheet's route to close, so the next tap is not undone (FR-29.13, E2E-M28-23) ([#678](https://github.com/polandy/JIT-Pack/issues/678)) ([d4fb2ed](https://github.com/polandy/JIT-Pack/commit/d4fb2ed92b727d8eb18abab4bb359a1f538fc695))
* **m4:** the packing list heads itself over the trip's name like every other trip view (G-9, FR-21.27) ([def3bb7](https://github.com/polandy/JIT-Pack/commit/def3bb73fd2da0b685e355e417160bc39f5ca377))

## [0.24.0](https://github.com/polandy/JIT-Pack/compare/v0.23.0...v0.24.0) (2026-10-02)


### Features

* **planner:** a trip under way with nothing on today's plan opens on its errands (FR-29.7) ([#658](https://github.com/polandy/JIT-Pack/issues/658)) ([6b14841](https://github.com/polandy/JIT-Pack/commit/6b148419fa824f4758b7a1ee90e07bbaed5dc589))
* **planner:** an idea becomes an excursion, a task or a shopping entry (FR-29.13) ([#662](https://github.com/polandy/JIT-Pack/issues/662)) ([d35432d](https://github.com/polandy/JIT-Pack/commit/d35432d9ce142f05523c026f6c7e44c96202867a))

## [0.23.0](https://github.com/polandy/JIT-Pack/compare/v0.22.0...v0.23.0) (2026-10-02)


### Features

* a connection in the day plan, read from a pasted SBB link (FR-29.18, ADR-086) ([#644](https://github.com/polandy/JIT-Pack/issues/644)) ([f480bdf](https://github.com/polandy/JIT-Pack/commit/f480bdf52c48c16262034345a74d5f2b001c837b))
* a new idea, a word about one and the shortlist notify the trip (FR-29.8) ([#632](https://github.com/polandy/JIT-Pack/issues/632)) ([55f282c](https://github.com/polandy/JIT-Pack/commit/55f282c2068ddf44d93f727bd631e8cf4f1a7c04))
* a track's route is edited and drawn on the map, along paths from BRouter (FR-29.20, ADR-088) ([#643](https://github.com/polandy/JIT-Pack/issues/643)) ([e0515c8](https://github.com/polandy/JIT-Pack/commit/e0515c8eb1c3811012b8b626100cf4ee5e5a6653))
* a trip opens on the view its dates decide, and M1 shows today's plan (FR-29.7) ([#646](https://github.com/polandy/JIT-Pack/issues/646)) ([0c22c70](https://github.com/polandy/JIT-Pack/commit/0c22c70a6f78d5dc211d614c2ae9fc4366419c87))
* an activity log — who changed what, per trip and for the inventory (FR-32) ([#633](https://github.com/polandy/JIT-Pack/issues/633)) ([bfb064f](https://github.com/polandy/JIT-Pack/commit/bfb064fafd9c1e3a4d7b416b9e2da4f819e767cc))
* an excursion carries GPX tracks like an idea, its route first on its page (FR-31.15, ADR-089) ([#645](https://github.com/polandy/JIT-Pack/issues/645)) ([e50ff29](https://github.com/polandy/JIT-Pack/commit/e50ff298a7a5a027dbce6535b7f1ad9fdf1069fe))
* GPX tracks on an idea — a map, the figures and the time, hike or bike (FR-29.17, ADR-085) ([#636](https://github.com/polandy/JIT-Pack/issues/636)) ([c2410c5](https://github.com/polandy/JIT-Pack/commit/c2410c5fc76b96e1f02e2246803c3fb77b6b1537))
* several shopping entries deleted in one act, with one undo (FR-30.9) ([#630](https://github.com/polandy/JIT-Pack/issues/630)) ([7a2b28a](https://github.com/polandy/JIT-Pack/commit/7a2b28aa526d160a7980880acf2e7fcd094475a1))
* the day plan — a trip's days with its planned ideas, excursions, tasks and entries of its own (FR-29.14, FR-29.15) ([#638](https://github.com/polandy/JIT-Pack/issues/638)) ([fa91697](https://github.com/polandy/JIT-Pack/commit/fa91697d036e329865f5dbb9391a3e11ce891622))
* where everybody is on the track map — my own position, and the others' who share it (FR-29.19, ADR-087) ([#641](https://github.com/polandy/JIT-Pack/issues/641)) ([00fa301](https://github.com/polandy/JIT-Pack/commit/00fa301782442c0bddb8c287dc08a5853ed4760f))


### Bug Fixes

* a start under the service worker no longer stalls on a lost module preload (NFR-4.13, ADR-019) ([#656](https://github.com/polandy/JIT-Pack/issues/656)) ([6b945d6](https://github.com/polandy/JIT-Pack/commit/6b945d640fb305a8ba431dfa52894916c9c0d09f))
* an older roster snapshot is never sent after a newer one (FR-4.9) ([#639](https://github.com/polandy/JIT-Pack/issues/639)) ([6d83d13](https://github.com/polandy/JIT-Pack/commit/6d83d1387a8d613548fe76d9abed26fadcb3574c))
* the notification toast's Open button speaks the reader's language (NFR-4.12) ([#634](https://github.com/polandy/JIT-Pack/issues/634)) ([0c75806](https://github.com/polandy/JIT-Pack/commit/0c7580642058dc4c9ad0f462451b676aeb18f08e))

## [0.22.0](https://github.com/polandy/JIT-Pack/compare/v0.21.0...v0.22.0) (2026-09-30)


### Features

* a pasted link suggests an idea's title and description and brings its picture (FR-29.16, ADR-082) ([#623](https://github.com/polandy/JIT-Pack/issues/623)) ([01ef817](https://github.com/polandy/JIT-Pack/commit/01ef817b43ff3bb4eaf3997653b9670e0ad4450d))
* a trip note may name the excursion it is about (FR-7.15) ([#627](https://github.com/polandy/JIT-Pack/issues/627)) ([4a6907a](https://github.com/polandy/JIT-Pack/commit/4a6907a658fea58cfc25dbe4db1568173d2238d8))
* **client:** a date range is one field — one sheet, two taps, months stacked (FR-2.1d, FR-31.1, ADR-080) ([#621](https://github.com/polandy/JIT-Pack/issues/621)) ([6c1e806](https://github.com/polandy/JIT-Pack/commit/6c1e80601f15894d1771c15135251c9a85032e6d))
* pictures on an idea — a banner on the card, a mosaic and a viewer in the idea (FR-29.5, ADR-081) ([#622](https://github.com/polandy/JIT-Pack/issues/622)) ([62efac7](https://github.com/polandy/JIT-Pack/commit/62efac76c1233ed25c8e1b5ecef52a62253715e0))
* shopping lines and tasks placed by hand within their group (FR-30.13, FR-7.17) ([#629](https://github.com/polandy/JIT-Pack/issues/629)) ([7242728](https://github.com/polandy/JIT-Pack/commit/7242728f79ae92e30a906b432f888358f630aeb0))
* the leftovers follow the trip into its during phase (FR-7.16) ([0c06be7](https://github.com/polandy/JIT-Pack/commit/0c06be7320470ab65852bcc0270291a281d684ff))
* the planner's ideas — a board of ideas with votes and a discussion, inside a trip (§3.29, ADR-078) ([#617](https://github.com/polandy/JIT-Pack/issues/617)) ([bf18d36](https://github.com/polandy/JIT-Pack/commit/bf18d36e663cc9e5c4d14a5b3c14ceb6de7a75f7))


### Bug Fixes

* **client:** the queue count rides the sync glyph's corner, so the app bar no longer jumps (G-2) ([#624](https://github.com/polandy/JIT-Pack/issues/624)) ([47d8912](https://github.com/polandy/JIT-Pack/commit/47d8912cb38d885561fc6c04f0b1e6d5e0c4e649))

## [0.21.0](https://github.com/polandy/JIT-Pack/compare/v0.20.0...v0.21.0) (2026-09-27)


### Features

* a purchase can be handed to somebody, and a task row is one line again (FR-30.12, FR-7.14) ([#612](https://github.com/polandy/JIT-Pack/issues/612)) ([ab47665](https://github.com/polandy/JIT-Pack/commit/ab476656e983a59ae154fe09e9110c3e84e59f4e))
* **client:** the excursion list takes the rest of M4's parts (FR-31.6) ([#616](https://github.com/polandy/JIT-Pack/issues/616)) ([362d70a](https://github.com/polandy/JIT-Pack/commit/362d70a68bb7324443d79536d6d234adc1aefb1d))
* **client:** the fold row and the quick-add card carry the group's mark (FR-28.8) ([#610](https://github.com/polandy/JIT-Pack/issues/610)) ([ae9b4c9](https://github.com/polandy/JIT-Pack/commit/ae9b4c9af44d907814190341dde9099d06151374))
* **client:** Vor der Reise takes nothing new once the trip is under way, on both lists (FR-7.14, FR-30.8) ([#613](https://github.com/polandy/JIT-Pack/issues/613)) ([a42b6ee](https://github.com/polandy/JIT-Pack/commit/a42b6ee0d822f69e70a1e27e6c73dab6ece39671))
* excursions — a small packing list inside a trip, borrowing from the suitcase, started from and saved as a Gruppe (FR-31, ADR-077) ([#614](https://github.com/polandy/JIT-Pack/issues/614)) ([407b783](https://github.com/polandy/JIT-Pack/commit/407b78343f22e61938538c42f9a4ddbee86c5c0d))


### Bug Fixes

* **client:** a focus ends M4's scroll gesture, and the scroll helper sees the window open (FR-21.17) ([#615](https://github.com/polandy/JIT-Pack/issues/615)) ([46f63e2](https://github.com/polandy/JIT-Pack/commit/46f63e25d8146cc875afb95cb41d57c3589880b0))

## [0.20.0](https://github.com/polandy/JIT-Pack/compare/v0.19.0...v0.20.0) (2026-09-26)


### Features

* a shopping entry names its due day, leads M6 and M1, and the morning run reminds every member (FR-30.10) ([#605](https://github.com/polandy/JIT-Pack/issues/605)) ([b852a20](https://github.com/polandy/JIT-Pack/commit/b852a20f23ddba5d075308576a8caef452fcd398))
* a task names its due day, the server reminds at six, and a finished packing closes before (FR-7.11, FR-7.12) ([#600](https://github.com/polandy/JIT-Pack/issues/600)) ([c4b52ca](https://github.com/polandy/JIT-Pack/commit/c4b52caaa39aae393f7e4c82287ae22dc9d0a2f7))
* **client:** a selection wears the app bar, a ⋮ holds its own context, and the trip's steps are M2's (G-20, G-12, FR-9.3) ([#598](https://github.com/polandy/JIT-Pack/issues/598)) ([ca0cd34](https://github.com/polandy/JIT-Pack/commit/ca0cd34392def9f1abc41fe33a0ab35159e84014))
* **client:** M25 reworked for use, and M6 reads like it — what is due leads, one composer files as you type, one tag dialog (FR-7.14, FR-30.11) ([#606](https://github.com/polandy/JIT-Pack/issues/606)) ([e3f0549](https://github.com/polandy/JIT-Pack/commit/e3f05494265e75dc5c5cbec70f60f8db78cde604))
* **client:** the trip switcher words only where you stand, and a held glyph names itself (ADR-051 amendment 3) ([#601](https://github.com/polandy/JIT-Pack/issues/601)) ([a79510d](https://github.com/polandy/JIT-Pack/commit/a79510de07da5ca24d265388fd53c804645d3d22))
* trip notes become threads on a view of their own — titled notes, replies one level deep, read like a conversation (FR-7.13) ([#602](https://github.com/polandy/JIT-Pack/issues/602)) ([b4b0210](https://github.com/polandy/JIT-Pack/commit/b4b02101d8f2848cfd28d226b1c65cec8593d573))

## [0.19.0](https://github.com/polandy/JIT-Pack/compare/v0.18.0...v0.19.0) (2026-09-24)


### Features

* **client:** every row menu wears the bottom sheet's shape (G-14) ([#588](https://github.com/polandy/JIT-Pack/issues/588)) ([178b6d9](https://github.com/polandy/JIT-Pack/commit/178b6d9b751a595c7b80870bf5ae17a297a8e185))
* **client:** hidden master data and luggage select like the other lists (FR-24.3, FR-10.2, ADR-075) ([#587](https://github.com/polandy/JIT-Pack/issues/587)) ([03b4381](https://github.com/polandy/JIT-Pack/commit/03b4381cac28373799e298862bab4ac6dc0eb22a))
* **client:** M2 opens a trip's actions on a hold or right-click, like M4 and M7 — the hero card too (FR-4.5, FR-9.1, FR-18.3, ADR-075) ([#586](https://github.com/polandy/JIT-Pack/issues/586)) ([08cc02a](https://github.com/polandy/JIT-Pack/commit/08cc02a3836ef11dd6a95c2137c0c330c69c2d5e))
* **client:** tasks and shopping share one list — a hold selects, the grip drags ([#583](https://github.com/polandy/JIT-Pack/issues/583)) ([4035246](https://github.com/polandy/JIT-Pack/commit/4035246b42516854b7b91a97ebd8dc148fec88db))
* **client:** the inventory selects like the shopping list and the tasks (FR-24.9, ADR-075) ([#584](https://github.com/polandy/JIT-Pack/issues/584)) ([674065f](https://github.com/polandy/JIT-Pack/commit/674065fa8ff55b55648dcf3b7504a70bfdbf959f))
* **client:** the tag manager selects and reorders like the lists, and the browse sheet heads its groups like M9 (FR-24.10, FR-24.14, FR-25.13d, ADR-075) ([#585](https://github.com/polandy/JIT-Pack/issues/585)) ([fc02f78](https://github.com/polandy/JIT-Pack/commit/fc02f780177da4d0a8828fb2183a87e7689ae57e))
* **shopping:** retag several entries at once, drag an entry to retag it, and undo a bought row (FR-30.9/FR-25.11j) ([#576](https://github.com/polandy/JIT-Pack/issues/576)) ([c3cb4c7](https://github.com/polandy/JIT-Pack/commit/c3cb4c7e8c1ce7def54b95508c27626a66964a7d))


### Bug Fixes

* **client:** M2 opens a row menu asked for while the last one is leaving ([#589](https://github.com/polandy/JIT-Pack/issues/589)) ([48ff4dc](https://github.com/polandy/JIT-Pack/commit/48ff4dca061172fbd757cc1eb054f11dee2c729d))

## [0.18.0](https://github.com/polandy/JIT-Pack/compare/v0.17.0...v0.18.0) (2026-09-22)


### Features

* ask packed or forgotten once the packing is closed (FR-5.11) ([9a062b8](https://github.com/polandy/JIT-Pack/commit/9a062b85cfcb157566c8f19b51c6fc452ae866ca))
* **client:** once the packing is done the hero works the tasks and the shopping in place (FR-7.10) ([14ccd65](https://github.com/polandy/JIT-Pack/commit/14ccd65eb1ce5f2ef3b37700f42f10d5834c436c))
* shopping entries carry one tag, grouped by it, chosen in a search-or-create sheet (FR-30.9) ([fa860e1](https://github.com/polandy/JIT-Pack/commit/fa860e11bc5e63a0534744a070f574d784963be3))
* trip notes, read by every traveller and ticked per person (FR-7.9) ([2db6cce](https://github.com/polandy/JIT-Pack/commit/2db6cceb2d5e5ae3a0b8cae664fcb413f251cc9a))

## [0.17.0](https://github.com/polandy/JIT-Pack/compare/v0.16.0...v0.17.0) (2026-09-21)


### Features

* a task carries one tag, and M25 groups by it (FR-7.8) ([5bedeaf](https://github.com/polandy/JIT-Pack/commit/5bedeaffc6933469076ffd8761b68449f73a08e3))
* a task says when it is due, and the tasks get a screen (FR-7.7) ([de32ff9](https://github.com/polandy/JIT-Pack/commit/de32ff92731eb35a7c6d7cd2c54db972b3a10f6e))
* **store:** an existing database upgrades itself (ADR-067) ([6d9d2d7](https://github.com/polandy/JIT-Pack/commit/6d9d2d74c034283479133fcc8b7df64afbe86a37))
* the inventory merges what is duplicated — tags, and items (FR-24.14, FR-24.15, FR-1.9) ([fc32c5c](https://github.com/polandy/JIT-Pack/commit/fc32c5ce16a226c92d6ee357fa01b514e2add268))
* the packing list can be declared finished (FR-5.10, FR-30.8) ([582d97f](https://github.com/polandy/JIT-Pack/commit/582d97f0ee173bcc9b044975213dd5a3f9445568))


### Bug Fixes

* **client:** a task is ticked at the row's own edge (FR-7.3/FR-7.6) ([ac51073](https://github.com/polandy/JIT-Pack/commit/ac51073f4cb264863ee7ba3724fe0b305f985e1d))
* **client:** the reveal bar and the finished list name what they cover (FR-25.2, FR-5.10) ([244ec99](https://github.com/polandy/JIT-Pack/commit/244ec992245abc6a400ba00187744850063d8a88))
* **client:** the save indicator gets a voice present before it speaks (FR-25.15) ([9ec5505](https://github.com/polandy/JIT-Pack/commit/9ec5505e286f6f5102e7457a466ba6584a98bd65))
* **cli:** every command names the writes an instance rejected (FR-18.7, FR-18.8) ([3ba1b1b](https://github.com/polandy/JIT-Pack/commit/3ba1b1b242e4d3ea5b94c6bf70099b74786ef856))

## [0.16.0](https://github.com/polandy/JIT-Pack/compare/v0.15.0...v0.16.0) (2026-09-20)


### Features

* **client:** a row's preparation is a task of the trip (FR-7.6) ([0279efc](https://github.com/polandy/JIT-Pack/commit/0279efcabe4042d8a38b676bdf3ef8b3cf6ae19c))
* **client:** a selection can be assigned, linked and accompanied (FR-24.9) ([9a98912](https://github.com/polandy/JIT-Pack/commit/9a98912b4cab847431434fd363ff37cd7cc2766b))
* **client:** only the views a trip is worked in earn a pill (FR-21.21) ([67b4dfb](https://github.com/polandy/JIT-Pack/commit/67b4dfbee7b8f3ec41cf8c01d31265d5e9e24707))


### Bug Fixes

* **client:** a BUY_LOCAL row packed on the packing list is a bought one (FR-25.11j) ([34d7f03](https://github.com/polandy/JIT-Pack/commit/34d7f033d6b2eec37b44e2490132779f674a1515))
* **client:** the save indicator speaks only once it has written something (FR-25.15) ([e250d8a](https://github.com/polandy/JIT-Pack/commit/e250d8aad46c7e2c87946ee76ec57f81e3348380))

## [0.15.0](https://github.com/polandy/JIT-Pack/compare/v0.14.0...v0.15.0) (2026-09-20)


### Features

* **client:** a trip todo names whose job it is (FR-7.5) ([7bf667d](https://github.com/polandy/JIT-Pack/commit/7bf667d72dcefd0c20045c55892fa8f2a1d983ff))
* **client:** the per-person rings and M12's bars are quick filters that pick several (FR-25.29, FR-8.2) ([#534](https://github.com/polandy/JIT-Pack/issues/534)) ([0277fa4](https://github.com/polandy/JIT-Pack/commit/0277fa49c5e61f3ed96e55e69e1adea11103bc88))
* **client:** the sync sheet names who is packing a shared trip (FR-4.9) ([816ce86](https://github.com/polandy/JIT-Pack/commit/816ce86a11d9e380e05befd73a4d934b5c970a9b))
* **cli:** jitpack tags retags an inventory from a plan file (FR-18.9) ([d66867d](https://github.com/polandy/JIT-Pack/commit/d66867dc163098647c7bbb65182639787a5e99b2))
* the shopping list becomes a module of its own (FR-30, ADR-066) ([71b907a](https://github.com/polandy/JIT-Pack/commit/71b907a572b7f4db72dd2ce80405a71feadbae3c))


### Bug Fixes

* **client:** a tap beside M4's checkbox packs the row (G-6) ([595e5f6](https://github.com/polandy/JIT-Pack/commit/595e5f6b239a09720ea0b9a7a881955e1d174e05))
* **client:** M4's head answers only a scroll the reader made (FR-21.17) ([ee66230](https://github.com/polandy/JIT-Pack/commit/ee6623072a20f409d819313347ff270f370f84e8))
* **client:** search finds packed rows; the Erledigte switch and short lists stop misbehaving (FR-25.32, FR-21.17) ([d003ad1](https://github.com/polandy/JIT-Pack/commit/d003ad1f80c72aca1ec7fc4ab6a95ed99631455e))
* **client:** the Gepackte-anzeigen bar goes while a search term is typed (FR-25.32) ([5268647](https://github.com/polandy/JIT-Pack/commit/52686473f391a9059a122e1a1e9940983ae8f3e0))
* **client:** the Spätpacker bar goes while a search term is typed (FR-25.32) ([df5a861](https://github.com/polandy/JIT-Pack/commit/df5a861e363bf7f5ec2ce8cc5866fe604b860f5c))

## [0.14.0](https://github.com/polandy/JIT-Pack/compare/v0.13.0...v0.14.0) (2026-09-19)


### Features

* a removed row takes its unused inventory item along (FR-5.8, ADR-065) ([b1c4bdc](https://github.com/polandy/JIT-Pack/commit/b1c4bdc16e6633e805014b244eb4a29e72e289c4))
* **client:** a default traveller can be an existing account (FR-2.5a) ([2f3c522](https://github.com/polandy/JIT-Pack/commit/2f3c52260df4c628c05dfe7e369fe5b187308966))
* **client:** a per-person cluster head offers what a row's menu does (FR-25.26) ([#524](https://github.com/polandy/JIT-Pack/issues/524)) ([6d1ba43](https://github.com/polandy/JIT-Pack/commit/6d1ba43437315a86931cb345d4efe0364f6a2c3d))
* **client:** a row is bought at the destination from its own menu (FR-5.9) ([11db479](https://github.com/polandy/JIT-Pack/commit/11db47959469730442e7883001c59ba37ada32c2))
* **client:** an inventory item names who it is usually assigned to (FR-1.9) ([1847dea](https://github.com/polandy/JIT-Pack/commit/1847deafe51b3f24e1e6d8d8b7df0f5d8120357c))
* **client:** every act on the packing list can be taken back (FR-25.31) ([617df1f](https://github.com/polandy/JIT-Pack/commit/617df1feb2d273b26546070ac01a2e575f2a271d))
* **client:** filtered to one person, a per-person item is a plain row (FR-25.30) ([18d4120](https://github.com/polandy/JIT-Pack/commit/18d4120f235bd2a958da448a87b3e720a4f32c08))
* **client:** M10's dependency pickers create what they did not find (FR-24.11) ([4c34b68](https://github.com/polandy/JIT-Pack/commit/4c34b68c15137eefdb75ad54a84ca139a7f9d1a3))
* **client:** M3 adds an existing account as a traveller and a member (FR-2.5) ([6c13b57](https://github.com/polandy/JIT-Pack/commit/6c13b57e8a8baebd9c7703e3b55111a187104b7a))
* **client:** M4 shows how far each traveler is packed (FR-25.29) ([a761189](https://github.com/polandy/JIT-Pack/commit/a7611897617c321772725d880ba377f4986c580c))
* **client:** M7's row menu shares a Vorlage through the share sheet (FR-18.2) ([4165ae2](https://github.com/polandy/JIT-Pack/commit/4165ae22ce46f5fc96cd0cad3caaf46029fd6c41))
* **client:** the add composer searches the inventory and creates what it did not find (FR-24.11) ([373847e](https://github.com/polandy/JIT-Pack/commit/373847eed072f98b48bbf775aa78d8802d1811ca))
* **client:** the browse-sheet searches, and creates what it did not find (FR-25.13j) ([aff337e](https://github.com/polandy/JIT-Pack/commit/aff337e8ad6b1b5c0701acdf0d22ead938a94152))
* **client:** the inventory tidies itself up, and a tag carries a mark (FR-24.12, FR-24.13) ([6df8580](https://github.com/polandy/JIT-Pack/commit/6df85807be64bc27d9ce7a8ea5889501a75ccaac))
* **client:** the item mark palette grows from 102 to 352 entries (FR-28.2) ([ea28cf4](https://github.com/polandy/JIT-Pack/commit/ea28cf4b656fe2cacc47ccf809f166db2150856f))
* **client:** the sync detail says when the last sync completed (FR-19.6) ([9c25b48](https://github.com/polandy/JIT-Pack/commit/9c25b4808ea850b3e38a5ba716da6d45575f5d8a))
* **client:** ticking a task off offers the snackbar's undo (FR-7.4, FR-25.2) ([9390642](https://github.com/polandy/JIT-Pack/commit/9390642609f83a9f9d33055de744ceec7b5d40ad))

## [0.13.0](https://github.com/polandy/JIT-Pack/compare/v0.12.0...v0.13.0) (2026-09-18)


### Features

* **client:** a trip takes renamed items' names over on request (FR-27.16) ([acc3489](https://github.com/polandy/JIT-Pack/commit/acc348994f5a869fd332d9923bb515f05143b3b4))
* **client:** the inventory search creates what it did not find (FR-24.11) ([57be673](https://github.com/polandy/JIT-Pack/commit/57be67303d08f5969557e171b849b37df7d15a3b))
* **client:** trip todos head the packing list and stand beside the share (FR-7.4) ([ca22b47](https://github.com/polandy/JIT-Pack/commit/ca22b47bb2d4ffceed8154826a6b81f3ee7c1b40))
* **client:** who an item is for is answered on the row (FR-25.28) ([52400e0](https://github.com/polandy/JIT-Pack/commit/52400e0c9a192dde4a8ed6f4ebe82a99cf756932))

## [0.12.0](https://github.com/polandy/JIT-Pack/compare/v0.11.0...v0.12.0) (2026-09-18)


### Features

* **client:** what is packed on departure day gets out of the way (FR-25.27) ([ff309a7](https://github.com/polandy/JIT-Pack/commit/ff309a7cf4092cc6e7eb2126097bf5533d121f81))
* **m4:** take a row off the packing list (FR-5.8) ([#491](https://github.com/polandy/JIT-Pack/issues/491)) ([f735804](https://github.com/polandy/JIT-Pack/commit/f7358043e8008fa118d2d7b6984fc55bc272a1a1))
* trip todos written in the trip, reported on the dashboard (FR-7.4) ([#490](https://github.com/polandy/JIT-Pack/issues/490)) ([e690999](https://github.com/polandy/JIT-Pack/commit/e6909995ada58c4fd4d0dd83031851a2f4a36a2b))


### Bug Fixes

* **m4:** a companion stays while anything on the list still needs it (FR-20.2) ([#493](https://github.com/polandy/JIT-Pack/issues/493)) ([d53418a](https://github.com/polandy/JIT-Pack/commit/d53418a7805fb9f101f25f38b12395b94e46439b))

## [0.11.0](https://github.com/polandy/JIT-Pack/compare/v0.10.0...v0.11.0) (2026-09-18)


### Features

* **client:** a packing row's amount can be changed where the row is (FR-25.24) ([8bd0615](https://github.com/polandy/JIT-Pack/commit/8bd061595e8a61184aeccd6928142a2cb247e0ea))
* **client:** assignment and the late-packer flag are set from the row (FR-25.25, FR-25.26) ([395e887](https://github.com/polandy/JIT-Pack/commit/395e8870a025c4253775f93f95bc9ba5f5505c93))
* **client:** the inventory can act on several items at once (FR-24.9) ([57f3e9e](https://github.com/polandy/JIT-Pack/commit/57f3e9e420e06a4fb98ad96cf8bec42eae279b92))
* **client:** the inventory can fix its own tags (FR-24.10) ([b262dfd](https://github.com/polandy/JIT-Pack/commit/b262dfd811ab5861e0785179121736e2e9995278))
* **client:** the inventory gets tools that stay, a search that reaches its data, and tags without a swipe axis ([#468](https://github.com/polandy/JIT-Pack/issues/468)) ([101c70a](https://github.com/polandy/JIT-Pack/commit/101c70a16504eb02d58201de65217fc8e8446cea))
* the instance can say a newer release exists (FR-23.8) ([62ab3f2](https://github.com/polandy/JIT-Pack/commit/62ab3f2d293595afe23cd7329ee3ff67316fc956))


### Bug Fixes

* **client:** a toast says when it has finished arriving (FR-9.4) ([b481610](https://github.com/polandy/JIT-Pack/commit/b48161042a241d92380b563fd9cdb1de14a58256))
* **client:** M2 says the list is loading instead of claiming it is empty ([#462](https://github.com/polandy/JIT-Pack/issues/462)) ([612439d](https://github.com/polandy/JIT-Pack/commit/612439da42104118410278f120f761c55eff221b))
* **client:** M5's detail pane is a column of the frame, not a layer on the screen ([37c8c1a](https://github.com/polandy/JIT-Pack/commit/37c8c1a7a3e6e436d282ea424cd5e8b1a15079e5))
* **client:** nine more empty states wait for their rows ([#465](https://github.com/polandy/JIT-Pack/issues/465)) ([49d12eb](https://github.com/polandy/JIT-Pack/commit/49d12ebcb46ec04ad20b7828ce648c6a1a2e8719))
* **client:** settings stops rendering over the screen it was opened from ([#467](https://github.com/polandy/JIT-Pack/issues/467)) ([e952a5e](https://github.com/polandy/JIT-Pack/commit/e952a5e3749b855f81915e35aba74e4ea9aba1da))
* **client:** the app bar names the build once, not twice ([c3be782](https://github.com/polandy/JIT-Pack/commit/c3be78279c953b4ecb1c768b90ee3a6ef850e1ec))
* **client:** the numbers above a loading notice wait for their rows too (ADR-033) ([5099ea6](https://github.com/polandy/JIT-Pack/commit/5099ea613f7f4d7bca29fdd586214f3a3600d00b))
* **client:** the update banner covers the content, not the screen's name (FR-19.7) ([56f97d8](https://github.com/polandy/JIT-Pack/commit/56f97d8b51e182f5ba5f69b282b14a17876a0a5e))
* **client:** the update banner stops moving the page under a finger ([#466](https://github.com/polandy/JIT-Pack/issues/466)) ([0af127a](https://github.com/polandy/JIT-Pack/commit/0af127a4ffb6cc5963d5ac35a1a7e8cb825694ee))
* **client:** three things the inventory said that were not true ([053c13c](https://github.com/polandy/JIT-Pack/commit/053c13c0d9d38ea87d0866616b116e8ad239a184))
* **e2e:** packItem returns when the write left, not when the row painted ([500b5e5](https://github.com/polandy/JIT-Pack/commit/500b5e5482b53457db63e865a6c5ca66d2beb93a))

## [0.10.0](https://github.com/polandy/JIT-Pack/compare/v0.9.0...v0.10.0) (2026-09-13)


### Features

* agent-CLI tooling parity (hooks, docs) ([11a9579](https://github.com/polandy/JIT-Pack/commit/11a95791df74548feac1586ebc8b894a63ae9ae4))
* **client:** a device can say what failed, and be repaired (FR-19.6, FR-19.9) ([a3a9eb9](https://github.com/polandy/JIT-Pack/commit/a3a9eb901248777329247bb75c0b57960a247a6e))
* **client:** a settled browse-sheet line can be reset, and found (FR-25.13i) ([d7ce930](https://github.com/polandy/JIT-Pack/commit/d7ce9302cfe84b6d6b900f0936d2232943a6a3e4))
* **client:** declare a dependency from the main item too (FR-20.1) ([56a38e7](https://github.com/polandy/JIT-Pack/commit/56a38e7f5a28719ac673451a6fcc9f6d9ba9d215))
* **client:** M22 adds a traveller as an account in one act (FR-2.5) ([9a180a7](https://github.com/polandy/JIT-Pack/commit/9a180a76c29c72d81d820480e4c339822c6d3856))
* **client:** M22 records a traveller as an account (FR-2.5, ADR-058) ([b4c28bd](https://github.com/polandy/JIT-Pack/commit/b4c28bd6163d04e27a0b59780659794d779e362a))
* **client:** M4 packing list gets a Status facet (FR-25.11l) ([08975e1](https://github.com/polandy/JIT-Pack/commit/08975e1db25d0465003e2d38336fa70f3cc4899d))


### Bug Fixes

* **client:** a failed token refresh backs off instead of looping (Sync-API §2, ADR-059) ([6238117](https://github.com/polandy/JIT-Pack/commit/62381178b50c4b66290732a5ad817032dbf7931f))
* **client:** a skipped row no longer counts as packed (amends FR-25.22) ([ff8a2db](https://github.com/polandy/JIT-Pack/commit/ff8a2db041b5380d472aad301981f4673f4ff722))
* **client:** M3 review overrides follow the item, not the slot ([2c13c7a](https://github.com/polandy/JIT-Pack/commit/2c13c7a87fa89a7bd3a4061c54bd679981f73b94))
* **client:** remove the quick-add composer's related-item chip row ([00fe818](https://github.com/polandy/JIT-Pack/commit/00fe81854b35463b79d388508132a55a699e1540))
* close TODO-minors-pr3 items 1-3 (devcode rebuild, E2E-M3-15, E2E-M5-10) ([b95b5b0](https://github.com/polandy/JIT-Pack/commit/b95b5b01c79e667601a8f0fa8620fc79c005aa8d))
* **e2e:** block service workers on the WebKit project ([531d5c3](https://github.com/polandy/JIT-Pack/commit/531d5c3bba2ba58d972358f37f1d4a6b0e2fad9b))

## [0.9.0](https://github.com/polandy/JIT-Pack/compare/v0.8.0...v0.9.0) (2026-09-12)


### Features

* **api:** notify a linked traveler's account on roster assignment (FR-2.5, ADR-058) ([51ba4ec](https://github.com/polandy/JIT-Pack/commit/51ba4ec4cb3d99fb540faac607a31f8a1339f451))
* **client:** a per-person cluster folds, and starts shut (FR-25.23) ([#442](https://github.com/polandy/JIT-Pack/issues/442)) ([c9a9749](https://github.com/polandy/JIT-Pack/commit/c9a9749ff6beffa59fe74e2bfc2e31c21b0c848a))
* **client:** assign one or more travelers from the inventory browse-sheet (FR-25.13h) ([3b14038](https://github.com/polandy/JIT-Pack/commit/3b14038f0ae122cd219a41b70a1476df6bc0fba7))
* **client:** show app version + commit hash in header and Settings About ([c409b32](https://github.com/polandy/JIT-Pack/commit/c409b32e748c69e63830ccca27532f5b6503f1c4))


### Bug Fixes

* **client:** let the tablet-width content measure grow on M4 (FR-21.26) ([1ceca8b](https://github.com/polandy/JIT-Pack/commit/1ceca8beb65ebd2337c34d00b36f23217eec571c))

## [0.8.0](https://github.com/polandy/JIT-Pack/compare/v0.7.2...v0.8.0) (2026-09-11)


### Features

* **client:** the browse-sheet puts an item on every traveller in one tap (FR-25.13g) ([bcfadb0](https://github.com/polandy/JIT-Pack/commit/bcfadb034f013c25352d017c62ffaee994ce3444))
* **client:** the membership roster gets an "Alle Reisenden" head row (FR-25.21c) ([7768753](https://github.com/polandy/JIT-Pack/commit/776875303c7cb515f4bad986ae024b7f8115fcb5))


### Bug Fixes

* **api:** a broadcast waits for no peer, and an error stops reading as a 404 (ADR-057) ([90facd1](https://github.com/polandy/JIT-Pack/commit/90facd15b7955c0af0749634b1d58293b9a96123))
* **api:** a request body is bounded before it is decoded ([b59f4fd](https://github.com/polandy/JIT-Pack/commit/b59f4fdb1d6e3f7f17520ca41877756ded360c69))
* **api:** a Web Push delivery is no longer discarded by shutdown (NFR-4.6, ADR-055) ([b5657b6](https://github.com/polandy/JIT-Pack/commit/b5657b6166ffd3d0cf59c30f9596cd263e2681be))
* **api:** a WebSocket subscription is authorised on every send (ADR-056) ([798f740](https://github.com/polandy/JIT-Pack/commit/798f740c4da2c7feec580ee5adbc126b4e6fa2cb))
* **client:** a per-person position an empty roster cannot place is reported (FR-2.5b) ([ecc5452](https://github.com/polandy/JIT-Pack/commit/ecc5452851d471d033d5242402b2289acc49bb8f))
* **client:** six minors on four screens (G-18, FR-21.9, FR-20.4, FR-16.2) ([cbca88e](https://github.com/polandy/JIT-Pack/commit/cbca88eacd4927e0b8d6931c40d1ed9fc4466e03))
* **client:** three screens that treated an interruption as an answer ([2333362](https://github.com/polandy/JIT-Pack/commit/2333362be9ff8368fcaf043f01728d2a4165901e))
* **domain:** four rules that were right about the ordinary case ([51f96dd](https://github.com/polandy/JIT-Pack/commit/51f96dd45a233f32cdf8194503e3677c6668df2c))
* **store:** a conflict entry stops outliving the row it audits (NFR-4.2a) ([864591e](https://github.com/polandy/JIT-Pack/commit/864591eb94ef400b92e65fbe81781a8c07d88e66))
* **sync:** a write older than the delete does not bring the row back (ADR-052) ([f1ed411](https://github.com/polandy/JIT-Pack/commit/f1ed411eae903d82583d452583492ca8f82fd993))

## [0.7.2](https://github.com/polandy/JIT-Pack/compare/v0.7.1...v0.7.2) (2026-09-09)


### Bug Fixes

* **client:** M1's cards are the app's card (FR-21.28) ([bf4a4db](https://github.com/polandy/JIT-Pack/commit/bf4a4db3801e1bbc21b4ffb1936662d6912f7013))

## [0.7.1](https://github.com/polandy/JIT-Pack/compare/v0.7.0...v0.7.1) (2026-09-09)


### Bug Fixes

* **client:** M1's greeting is M1's page head (FR-21.27) ([89d2814](https://github.com/polandy/JIT-Pack/commit/89d2814f8e7528258a441fb22cff3c30b21d9b57))

## [0.7.0](https://github.com/polandy/JIT-Pack/compare/v0.6.0...v0.7.0) (2026-09-08)


### Features

* **client:** every fraction on M4 counts the same thing (FR-25.22, FR-21.16) ([8c8052d](https://github.com/polandy/JIT-Pack/commit/8c8052d93996a2915f1eee8feffdcd82176aee77))
* **client:** M4 gives its space back, and every line that names an item stands in one column (FR-21.17 … 21.20) ([27bfb89](https://github.com/polandy/JIT-Pack/commit/27bfb89bc5d7c31027d652c1d2c6fd9b238ec4c1))
* **client:** the packing list draws its own progress, and one door opens the quick-add (FR-21.23, FR-21.24, FR-21.25) ([49d8575](https://github.com/polandy/JIT-Pack/commit/49d8575aa387e9ef8e4d6ff717474d23b51c86ec))
* **client:** the trip's four views are a switcher in the page head (FR-21.21, FR-21.22) ([5856fd9](https://github.com/polandy/JIT-Pack/commit/5856fd927960d51bc65e7479c53caf4e546dd315))


### Bug Fixes

* **client:** a generated row is filed under the item's tag (FR-24.2) ([e187736](https://github.com/polandy/JIT-Pack/commit/e187736ca8b131e0aa9dcbc007863715c497a8d9))
* **client:** one content measure, kept by every screen (FR-21.26) ([aecabba](https://github.com/polandy/JIT-Pack/commit/aecabba363cddf025b1a99424fca16af80b0bb94))
* **client:** the token gate reads a colour in every notation (invariant 9b) ([ae888f5](https://github.com/polandy/JIT-Pack/commit/ae888f5938989c0a690dbd13da5412dcd16eb006))
* **sync:** a clock outside the format is refused, not stored ([8055493](https://github.com/polandy/JIT-Pack/commit/8055493c60ad99a1c73f6bb08d1f5168a2de68e3))

## [0.6.0](https://github.com/polandy/JIT-Pack/compare/v0.5.0...v0.6.0) (2026-09-07)


### Features

* **client:** a section head names its block, and its count sits beside it (FR-21.11) ([0e51838](https://github.com/polandy/JIT-Pack/commit/0e5183822b8a119dc637b088f5cddedba345e59b))
* **client:** a sheet's head is a component, and every sheet leaves the same way (FR-21.12) ([cecd786](https://github.com/polandy/JIT-Pack/commit/cecd7862e5a11d8a2e0e895651b98758a69752ef))
* **client:** M4's row is mark, name and a control at the thumb, and a done row sinks ([769e658](https://github.com/polandy/JIT-Pack/commit/769e65894f659bd6317fedaa6f4bce174bf6ecae))
* **client:** one Ionic mode, and the controls Material shaped are told once (ADR-049) ([4691bcc](https://github.com/polandy/JIT-Pack/commit/4691bccf8ecca99b7ab2c8ed30d9076d8d1b65a2))
* **client:** the app paints its own palette, Bergluft, over Catppuccin (ADR-048, FR-21.2) ([2ad3f82](https://github.com/polandy/JIT-Pack/commit/2ad3f828b5a0f733cad69bd3488f55bc9f872e96))
* **client:** the page names itself, and the bar carries at most three glyphs (ADR-050) ([262954c](https://github.com/polandy/JIT-Pack/commit/262954c989b9fad05f84aad217f96fdce58d7b58))
* **client:** the trip you are on is a card, not a row (FR-21.13) ([dfeae6c](https://github.com/polandy/JIT-Pack/commit/dfeae6ccfe443caef8eaf0fd90e155accbe50bae))
* **client:** the trip you are packing is a card on M2 too (FR-21.15) ([d625c04](https://github.com/polandy/JIT-Pack/commit/d625c04448e96efefe66d903cf44c33bba71e80a))
* **client:** the type scale carries the body text, not Ionic (FR-21.14) ([f9e6cf9](https://github.com/polandy/JIT-Pack/commit/f9e6cf968040a1f34510e0ef67268398f76e9a9c))


### Bug Fixes

* **client:** a trip screen loads its own partition, not M4's (U-10) ([b6d2f0d](https://github.com/polandy/JIT-Pack/commit/b6d2f0d5adb3f7c5bd94e3d78c87b2e2aacd8955))
* **client:** the date sheet's calendar is ready when the sheet has landed, and the walk to a month is a key, not a scroll ([54e784a](https://github.com/polandy/JIT-Pack/commit/54e784aa162aef4716471c5de6441ba5fbf4d09c))
* **e2e:** a write helper returns when the write is on the device ([03209e6](https://github.com/polandy/JIT-Pack/commit/03209e6d59992aa0c5ee68ea18aee93f5d4cd421))
* **e2e:** two helpers waited for hydrated and needed ready ([99285a3](https://github.com/polandy/JIT-Pack/commit/99285a3e7435979f54f8d8e332de6ccbd555d24e))
* **router:** the item over the packing list is a query, not a second page (ADR-046) ([869254b](https://github.com/polandy/JIT-Pack/commit/869254b153c6d8cad96d3873c1164f7371c415a1))

## [0.5.0](https://github.com/polandy/JIT-Pack/compare/v0.4.0...v0.5.0) (2026-09-02)


### Features

* **m17:** leave Local Mode on the same device through the backup file (FR-19.8, ADR-045) ([1af066c](https://github.com/polandy/JIT-Pack/commit/1af066cb59da8f6d7d3627640afa4b55f9fafc52))
* **m1:** the dashboard shows the trips that have not started yet (FR-6.1) ([2da8593](https://github.com/polandy/JIT-Pack/commit/2da8593135ee5f83adc06bcb768e54c6775afee5))
* **pwa:** a waiting version can be applied on a press (FR-19.7, ADR-044) ([bdf9bb9](https://github.com/polandy/JIT-Pack/commit/bdf9bb902945a31be21ef92e5db82892857d2d04))


### Bug Fixes

* **e2e-server:** a session's end is a state, and an administered account belongs to one file ([85d0d10](https://github.com/polandy/JIT-Pack/commit/85d0d10b80cec0673316b5000a226bdcaa78ff45))
* **portable:** the Local Mode backup carries where a row was bought from (FR-25.11j) ([3d60367](https://github.com/polandy/JIT-Pack/commit/3d60367fc8e72de5734fb7bbf6170ed0a3b72f2a))
* **sync:** a delete takes its children off the device, not just off the screen ([e9b2636](https://github.com/polandy/JIT-Pack/commit/e9b26369aefeb278c797c4d85030db16bfae7a24))

## [0.4.0](https://github.com/polandy/JIT-Pack/compare/v0.3.3...v0.4.0) (2026-09-01)


### Features

* **deploy:** one container serves the client and the API (ADR-043) ([fced346](https://github.com/polandy/JIT-Pack/commit/fced3468d9351ab37a2f11acc68aec9dc1b345ae))

## [0.3.3](https://github.com/polandy/JIT-Pack/compare/v0.3.2...v0.3.3) (2026-09-01)


### Bug Fixes

* **sync:** a socket that died is dialled again, and the gap is pulled over (Sync-API P-1, §9) ([3402656](https://github.com/polandy/JIT-Pack/commit/34026566b05bd5af079491e509ebe61da97304cf))

## [0.3.2](https://github.com/polandy/JIT-Pack/compare/v0.3.1...v0.3.2) (2026-09-01)


### Bug Fixes

* **m17:** the avatar crop stage never zoomed (FR-17.13) ([b15f794](https://github.com/polandy/JIT-Pack/commit/b15f794976a757120ace8e11e9f04a77ef39fa3c))

## [0.3.1](https://github.com/polandy/JIT-Pack/compare/v0.3.0...v0.3.1) (2026-09-01)


### Bug Fixes

* **cli:** a command calls the action, not the mutation (FR-18.8) ([d781bc9](https://github.com/polandy/JIT-Pack/commit/d781bc9c2edb00a40a92f574e4801a5ccd953427))

## [0.3.0](https://github.com/polandy/JIT-Pack/compare/v0.2.0...v0.3.0) (2026-09-01)


### Features

* **api,client:** the instance names the currency its amounts are in (FR-21.9) ([626e4eb](https://github.com/polandy/JIT-Pack/commit/626e4eb7f3b3b2c10c1263a921a956f871388370))
* **api:** a master row has a delete endpoint (FR-24.4, ADR-038) ([2a1d0e5](https://github.com/polandy/JIT-Pack/commit/2a1d0e5b5e40ecc026550ada999f8e75019046d5))
* **api:** API tokens, created in the app and on the CLI (FR-23.7, ADR-039) ([14fe2e1](https://github.com/polandy/JIT-Pack/commit/14fe2e1c39f1b1faeeabf091d92b718d12534721))
* **cli:** a trip's roster from the shell, and the CLI grows subcommands (FR-18.8, ADR-042) ([1ba43ca](https://github.com/polandy/JIT-Pack/commit/1ba43caa4cad82d6234bfb8aaca9db433b83d8c7))
* **client:** a per-person item is one buy row in M6 (FR-25.6) ([424dca0](https://github.com/polandy/JIT-Pack/commit/424dca0772095f82e88d16f21a3313dc5b2e58c3))
* **client:** a trip's year can be corrected, and an archived one says why not ([c4acb91](https://github.com/polandy/JIT-Pack/commit/c4acb917b7d1c662f00f0f869a7d36704c87a58c))
* **client:** an item can name several people, each with their own amount (FR-25.21) ([1059c9f](https://github.com/polandy/JIT-Pack/commit/1059c9fbfa208bc00fd232da97614a2ea6d899f6))
* **client:** M15 says what it read, what it flagged and where it lands ([f290f72](https://github.com/polandy/JIT-Pack/commit/f290f724a7cb4b9db18f2f12d98ee57005eca978))
* **client:** M2 opens where the trips are, and each segment states its count (FR-2.8) ([7fcbfde](https://github.com/polandy/JIT-Pack/commit/7fcbfded295f4e304624368225fb0853095bc441))
* **client:** the dashboard delegates, warns late and leads into a row ([669a626](https://github.com/polandy/JIT-Pack/commit/669a626f984dbf34b9453c9df336067210455294))
* **client:** the inventory sheet can put away what is already in (FR-25.13e) ([90ca358](https://github.com/polandy/JIT-Pack/commit/90ca3580ac8f3fa76ba0db1ce3c2ce87d9f1344d))
* **client:** the inventory sheet decides as well as adds (FR-25.13f) ([8ed3f61](https://github.com/polandy/JIT-Pack/commit/8ed3f615e2a4bc38ec0bc76e30ea5fc98cb36692))
* **client:** the item gets its rear-view (FR-27.8, FR-27.9) ([ebe9d07](https://github.com/polandy/JIT-Pack/commit/ebe9d073465162a8342edde4e2a9954bf024553a))
* **client:** the notification speaks the recipient's language (NFR-4.12, ADR-037) ([eaea850](https://github.com/polandy/JIT-Pack/commit/eaea8503d24aa778016b6b4cd9fb110abf81ba1d))
* **client:** the profile picture is the user's, in every mode with a server (FR-17.13) ([4a4b321](https://github.com/polandy/JIT-Pack/commit/4a4b321b307bea601cbeda2d98f98faefbb63dc5))
* **client:** the quick-add can add an item pro Person (FR-25.8) ([040d366](https://github.com/polandy/JIT-Pack/commit/040d366b8be4f3cf58b3ae527cbd41e1254651d4))
* **client:** the quick-add names its companions, and the card reads its own offer ([32e2339](https://github.com/polandy/JIT-Pack/commit/32e233955249c1ce4dfee8f8ca43d928dc2791af))
* **client:** the trip row says who it is for, and where it came from ([30cc758](https://github.com/polandy/JIT-Pack/commit/30cc7583e44c1fb009f0a930011a5aad58e549a5))


### Bug Fixes

* **client:** a rewritten row's state follows its numbers (FR-25.21/FR-5.5) ([4fb1401](https://github.com/polandy/JIT-Pack/commit/4fb14019c4364a6ccc40a6b7cd2841b01af81a8d))
* **client:** an anchor switch is a root navigation, not a push (ADR-012) ([7431340](https://github.com/polandy/JIT-Pack/commit/74313402c38e0ea433ae769db3d28b4c185bc5a5))
* **client:** the backup reminder is about the whole device (NFR-4.11) ([7a76501](https://github.com/polandy/JIT-Pack/commit/7a7650174c62cf8a309adc5a64ae6ff8609cf055))
* **client:** the membership lock covers the cluster, not one row (FR-25.21) ([42730de](https://github.com/polandy/JIT-Pack/commit/42730de09114e2512450f58d51835c7ee926e4d3))

## 0.2.0 (2026-08-28)


### ⚠ BREAKING CHANGES

* `items.category_id` is dropped and `UNIQUE (name, category_id)` becomes `UNIQUE (name)`, so an item's name is now its identity. Migration 022 renames colliding rows rather than deleting them — archived trips reach their master items through `trip_items.source_item_id` — which means an upgraded instance may show item names it did not write, of the form "Adapter (Technik)". The sync push also rejects `category_id` outright, so a client that has not been updated will have its item mutations refused rather than silently ignored.
* multi-user deployments now require JITPACK_SESSION_SECRET and the IdP client registered as confidential (client_secret_basic); externally minted HS256 tokens remain valid only without OIDC configured.
* clients may no longer push templates.is_published — the column is rejected as not syncable. Quantity formulas, the unit column, the consumable flag and the traveler profile type are removed from the schema and the wire format; legacy portable files still import, unknown fields being ignored.

### ci+docs

* publish both images on release, a deploy example, and the operator manual for a multi-user instance ([980ba1b](https://github.com/polandy/JIT-Pack/commit/980ba1b02d4f3bd1e1b7ed9f0c7bcbc5a33e3257))


### Features

* a packing claim ends by decision, not on a clock (FR-5.7, ADR-028) ([8c57a19](https://github.com/polandy/JIT-Pack/commit/8c57a193d442d11fc30ab89cca00dc5d3d576d2b))
* a purchase records the list it was bought from (FR-25.11j) ([d8ec0bc](https://github.com/polandy/JIT-Pack/commit/d8ec0bc4ec851ed29dd0d448ada203af6c885665))
* a retired master row has a way back (FR-24.3, ADR-033) ([e5785d9](https://github.com/polandy/JIT-Pack/commit/e5785d9b2ec969fdac5fc73765fc12bcaa0375ea))
* add cmd/jitpackd main wiring with env-based config ([a6fd726](https://github.com/polandy/JIT-Pack/commit/a6fd7266e4cb76bec158f8d60501f1e5aa7f687c))
* add Dockerfile and docker-compose.yml ([5ae0a7a](https://github.com/polandy/JIT-Pack/commit/5ae0a7a2771172987b04423248c3bde615bfd726))
* add global UI patterns (G-2, G-9) and M1/M2 screens ([952c01b](https://github.com/polandy/JIT-Pack/commit/952c01bd3117b52fabff67bc433088bffe95c691))
* add master store, M5/M7/M9 screens, inline quick-add and skip ([233c082](https://github.com/polandy/JIT-Pack/commit/233c082f8680d6a239a5a759813c7aa453d68306))
* add portable YAML export/import for templates and trips ([74521f5](https://github.com/polandy/JIT-Pack/commit/74521f56c737c94a6f839dbe36812fbeff039eb3))
* add preparation todos (FR-7.3), multi-table sync, and trip roles (FR-4.5/4.7) ([1a20c0a](https://github.com/polandy/JIT-Pack/commit/1a20c0ae784af92108f2aa89c7a544e86afac026))
* add RS256/JWKS authentication for multi-user mode ([001bf4d](https://github.com/polandy/JIT-Pack/commit/001bf4d44c817a0db5c2ab1a9980f87cba1e5843))
* add sync orchestrator, mutation helpers, M8/M10 editors ([57953a8](https://github.com/polandy/JIT-Pack/commit/57953a805c9e20289b1acf4b11d2e6b53f4b69fa))
* add trip store, quantity stepper, and M4 packing list ([39e5165](https://github.com/polandy/JIT-Pack/commit/39e51657b56a8962a9daedfecfc59062af838162))
* add WebSocket hub with presence and trip.changed notifications ([2648f1c](https://github.com/polandy/JIT-Pack/commit/2648f1cd4147c9dd1ce1b799567fe484d69ed229))
* align WS wire protocol with spec §7, add presence facepile (G-10) ([0bba7a0](https://github.com/polandy/JIT-Pack/commit/0bba7a0c86e2952e95d52b815a335af430b88797))
* an item and a template can carry one emoji as its mark (§3.28) ([54882e6](https://github.com/polandy/JIT-Pack/commit/54882e6bcda7bf07d0a7d9a295716427101f706a))
* **api:** a path is declared once, in the contract (NFR-4.14) ([efcb593](https://github.com/polandy/JIT-Pack/commit/efcb5936c632a2bfb863d16247751d67232f9c2a))
* **api:** every response body is a declared type (NFR-4.14) ([146b798](https://github.com/polandy/JIT-Pack/commit/146b7989b224f8c6dfb27e8f8a7c989e0c982f36))
* **api:** in-app notification system (FR-6.2) ([8b5e651](https://github.com/polandy/JIT-Pack/commit/8b5e651034539814bf00e76b3f41d57c77edf1ea))
* **api:** instance user management (Addendum 3.23, FR-23.1-23.4) ([3a9bb1e](https://github.com/polandy/JIT-Pack/commit/3a9bb1eee0e84e4ed131a14cae0e4643f7ce9a0d))
* **api:** master-partition sync endpoints + master.changed WS event ([773ded6](https://github.com/polandy/JIT-Pack/commit/773ded6425bb041fffa0203f5031a8983d66f81e))
* **api:** NFR-4.5 backup endpoints and GET /me ([1069916](https://github.com/polandy/JIT-Pack/commit/106991663fb88cd2d4d8bc12af574e4da198fd07))
* **api:** one checked contract between client and server (NFR-4.14, ADR-026) ([2939a32](https://github.com/polandy/JIT-Pack/commit/2939a32f132d4625f47b4822789da1b3516f6378))
* **api:** sync trip_members through the master partition (FR-4.5/4.7) ([8840eac](https://github.com/polandy/JIT-Pack/commit/8840eacefdfcaacc35ba0e998d2095451bcb7aa7))
* **api:** Web Push delivery with self-generated VAPID keys (NFR-4.6) ([73a42ce](https://github.com/polandy/JIT-Pack/commit/73a42ce2341c8fadb904de66aeceae04ca785874))
* brand logo + item reference photos (FR-22) ([#14](https://github.com/polandy/JIT-Pack/issues/14)) ([3629546](https://github.com/polandy/JIT-Pack/commit/36295461586c97bbd0f914e3d9c921bdbf6db87c))
* broker first-party sessions from the IdP (ADR-007) ([44b7e1e](https://github.com/polandy/JIT-Pack/commit/44b7e1e88bd3288096ae0d145cebb742080cd4ab))
* **client:** a group change is asked about, not applied to a trip (FR-27.4) ([ab00da7](https://github.com/polandy/JIT-Pack/commit/ab00da70d673c655360aad44ffd71670d49c6b90))
* **client:** a merged push says so, instead of passing for an applied one ([bb6d3f7](https://github.com/polandy/JIT-Pack/commit/bb6d3f7296fa8a33ce9e9e42ec6a5e6e1fdab299))
* **client:** a packing claim can be given back, and an expired one says so (G-3) ([2da785f](https://github.com/polandy/JIT-Pack/commit/2da785febea15340dba3fd647c8d9c5307973296))
* **client:** a planning trip follows the groups it was generated from (FR-27.4) ([8b3160c](https://github.com/polandy/JIT-Pack/commit/8b3160ca879fe1fd11023312099a385d9cc6e544))
* **client:** a row can be handed to somebody (FR-25.19, E2E-FLOW-02) ([2690ffd](https://github.com/polandy/JIT-Pack/commit/2690ffdc78324dd2cf0f507a25e0f88f2fbec1e3))
* **client:** a taken template or series name is caught before the push (FR-1.6, FR-13.1) ([1bc69e5](https://github.com/polandy/JIT-Pack/commit/1bc69e54d13ecf59dab2b23a0b6e7e347eb4a973))
* **client:** a trip can be edited after it is created (FR-2.7, M22) ([443327d](https://github.com/polandy/JIT-Pack/commit/443327dc45180f6c5c4ddc43c9f1955dfa647ef4))
* **client:** a trip is judged from the list, and once at the end (FR-9.3, FR-9.4) ([b2cf7c0](https://github.com/polandy/JIT-Pack/commit/b2cf7c044f958627ae870c33c75d32cf219c5b04))
* **client:** a Vorlage shows its resulting items, and the ＋ answers where it is (FR-27.14, FR-27.6) ([3a46f47](https://github.com/polandy/JIT-Pack/commit/3a46f47771493995b82feb12ebe22bbb7b582b10))
* **client:** add a whole group to a running trip (FR-27.10) ([33ee96c](https://github.com/polandy/JIT-Pack/commit/33ee96ce9454729f1879dda72e99ab8a076b0208))
* **client:** an installable PWA that starts without a network (NFR-4.13) ([56f15a3](https://github.com/polandy/JIT-Pack/commit/56f15a3f9f456a6d79faf494b3d9284bf11d6a0f))
* **client:** Catppuccin theming, dark default (FR-21.1-21.4) ([d5c91b6](https://github.com/polandy/JIT-Pack/commit/d5c91b658902094c684bce9613b1b0057039478b))
* **client:** comment thread with flag-as-task in M5 (FR-7.1/7.2) ([09ff1f0](https://github.com/polandy/JIT-Pack/commit/09ff1f0fcc6f5a4efe845fb55ebbf16bc91fc79e))
* **client:** companion-item UI in M10/M3/M5/M4 (FR-20.1-20.4) ([52db616](https://github.com/polandy/JIT-Pack/commit/52db6163be6230b982657da7dbf48e1937c1ab69))
* **client:** composed templates reach the packing list (§3.27) ([caec7d1](https://github.com/polandy/JIT-Pack/commit/caec7d193bc6d05d1a3a8633440d11dd278a055f))
* **client:** dependency resolution domain logic (FR-20.2-20.4) ([6b7a3ec](https://github.com/polandy/JIT-Pack/commit/6b7a3ecd164dd12199eabc9d128d9e97e7aac6b6))
* **client:** Enter fires a wizard step's default action (G-16) ([690ce7c](https://github.com/polandy/JIT-Pack/commit/690ce7c1a46e82befca069a493f356aa9f77974d))
* **client:** finish the i18n migration — every screen but M17 speaks German (NFR-4.12) ([5f46e2c](https://github.com/polandy/JIT-Pack/commit/5f46e2cfd8859012511d853edccae185b7102b54))
* **client:** formula engine + template instantiation domain layer ([f43a82f](https://github.com/polandy/JIT-Pack/commit/f43a82f95b70f46804d9b9eea97aa644cd16857e))
* **client:** give colour three roles instead of one palette (FR-21.7) ([c9137b9](https://github.com/polandy/JIT-Pack/commit/c9137b9456f441de32e594d786533a88a024ce51))
* **client:** give depth, radius and elevation one token table (FR-21.8) ([39ed8ba](https://github.com/polandy/JIT-Pack/commit/39ed8ba3ba964c7744bba731be9ae11e83510a0a))
* **client:** give the app its own two faces and one type scale (FR-21.5/21.6) ([3d6693f](https://github.com/polandy/JIT-Pack/commit/3d6693f69d9a1719ffeb5dda26ce350041bff88a))
* **client:** in-app notification toasts, M17 prefs, Web Push registration (FR-6.2/NFR-4.6) ([5be6e89](https://github.com/polandy/JIT-Pack/commit/5be6e89766550984cb854d4e0c66e556acb952de))
* **client:** item-dependency sync wiring and runtime cascades (FR-20.2-20.4) ([3c3f4b1](https://github.com/polandy/JIT-Pack/commit/3c3f4b194a4ee604842db41d56c97f3ea979f8f7))
* **client:** Local Mode — IndexedDB persistence, M19 mode selection ([af9db9a](https://github.com/polandy/JIT-Pack/commit/af9db9a911c68ac88c5da9288c71d07519d2cb7c))
* **client:** look inside a group before taking it (FR-27.12) ([c077a91](https://github.com/polandy/JIT-Pack/commit/c077a91d0b0fc928f768e2c0067b04cbf29e5dea))
* **client:** M11 Container Management (FR-10.1–10.3) ([34ebeeb](https://github.com/polandy/JIT-Pack/commit/34ebeeb53171b0712a6c4eb4887f7917e2fa8c58))
* **client:** M12 Analytics (FR-8.2/10.4/14.3) ([13704cf](https://github.com/polandy/JIT-Pack/commit/13704cffdc90cf6a8bcd66c4e217775f299892d6))
* **client:** M13 Repack Mode (FR-11.1–11.3) + outbox push chunking ([43d4508](https://github.com/polandy/JIT-Pack/commit/43d4508b5e72f31be526bc74346337b7b83bcd52))
* **client:** M14 Post-Trip Review Assistant (FR-9.1/9.2) ([215d739](https://github.com/polandy/JIT-Pack/commit/215d73909e73a184d868840f3617f276f37199e9))
* **client:** M15 spreadsheet import wizard (FR-16.1-16.3, NFR-4.7) ([b81b5d3](https://github.com/polandy/JIT-Pack/commit/b81b5d30e919687b515db2ad6c943a44d66be9bb))
* **client:** M16 Series & Destination Profiles (FR-13.1-13.3) ([87d29b7](https://github.com/polandy/JIT-Pack/commit/87d29b71cb499c1ee589b07daa9247fc33cac417))
* **client:** M17 Settings joins the catalogue, closing the i18n migration (NFR-4.12) ([d273575](https://github.com/polandy/JIT-Pack/commit/d2735752db3d97ca91d2ae91281c88c87ebe4c95))
* **client:** M17 Settings page (FR-17.13, NFR-4.5 data section) ([31ccc4a](https://github.com/polandy/JIT-Pack/commit/31ccc4a0d3b7c0e32c5605508ecbcc39c7833c3a))
* **client:** M18 portable import preview (FR-18.4/18.5) ([3cd9d92](https://github.com/polandy/JIT-Pack/commit/3cd9d92a61cfef842680e2d3d1eaa055393b2122))
* **client:** M2 Share menu + member management page (FR-4.5/4.7) ([bcd71ad](https://github.com/polandy/JIT-Pack/commit/bcd71ad0c04ef8d57aae80d025f5ff46342b384d))
* **client:** M20 user administration + M17 entry (Addendum 3.23) ([0ce6f0b](https://github.com/polandy/JIT-Pack/commit/0ce6f0b66bc38f2488379093c4d4dc1de3edd822))
* **client:** M21 folds a finished trip back into templates (FR-27.5) ([feabd61](https://github.com/polandy/JIT-Pack/commit/feabd6180a0c73ebb23eb4275cc79a9a84af3482))
* **client:** M3 takes single items beside templates (FR-27.3) ([6e91936](https://github.com/polandy/JIT-Pack/commit/6e9193696ffbe3cfb6c2395f4acbb44103b6cfc5))
* **client:** M3 Trip Creation Wizard ([2ad15fc](https://github.com/polandy/JIT-Pack/commit/2ad15fc83c68586509ea8b73b515823e89bc6d2f))
* **client:** M4 and M5 can say a thing is deliberately not coming (FR-5.5) ([d472830](https://github.com/polandy/JIT-Pack/commit/d472830ed001fe0a9e8a5eb41ac1171d49742f95))
* **client:** M4 names its trip once, and the width decides where ([80791a9](https://github.com/polandy/JIT-Pack/commit/80791a93b3fb960888f89a12e699e250eb9ed829))
* **client:** M5 can mark an item unused, and M14 is tested through the app (FR-9.1) ([ee79465](https://github.com/polandy/JIT-Pack/commit/ee79465db35bd8a2ca1d2d21f84930aeb84f7a0d))
* **client:** M6 Shopping Views with FR-3.3 purchase transition ([d3dcbfb](https://github.com/polandy/JIT-Pack/commit/d3dcbfb5abb2f317170b082888551feb60cd445e))
* **client:** M8 recognises a Gruppe hiding in the loose positions (FR-27.15) ([04d96fe](https://github.com/polandy/JIT-Pack/commit/04d96fef42bac18cc606705578aeaa87697a09f8))
* **client:** make "looks right" assertable (ADR-013) ([97bd7c4](https://github.com/polandy/JIT-Pack/commit/97bd7c4b9cd11f4bad8c6f17f033e5e646d5ccb7))
* **client:** make a pack register, and give it one undo (FR-25.2) ([d19d744](https://github.com/polandy/JIT-Pack/commit/d19d744d3bf2a706226e9bfb4dd8c66f60ddba74))
* **client:** move every screen onto the type scale (FR-21.5) ([d5a7ce9](https://github.com/polandy/JIT-Pack/commit/d5a7ce9abc7061f0ea401d43938d7b958cebc797))
* **client:** OIDC token auto-refresh on expiry and 401 ([2b0ec11](https://github.com/polandy/JIT-Pack/commit/2b0ec119b132a7643d7475960228e53fa9bafe37))
* **client:** one header bar with a working back target (ADR-011) ([1722f99](https://github.com/polandy/JIT-Pack/commit/1722f991102784ca9181fb57d32da2a6c04a8add))
* **client:** portable YAML export UI (FR-18.2/18.3), closing FR-19.5 ([554f1a3](https://github.com/polandy/JIT-Pack/commit/554f1a3c157bf1ee1410355e6e35dad1f2050769))
* **client:** pre-fill the M19 server URL with the page origin (FR-19.1) ([019a158](https://github.com/polandy/JIT-Pack/commit/019a1584f3e86583f973a420ca27485554926f1a))
* **client:** rebuild M11 container management (FR-10.1–10.3, FR-24.5, FR-25.5) ([eff7d88](https://github.com/polandy/JIT-Pack/commit/eff7d888d2567e33eba98f42cc54824411111726))
* **client:** rebuild M12 analytics — slice taps filter M4 (FR-8.2, FR-25.11) ([1df7cc7](https://github.com/polandy/JIT-Pack/commit/1df7cc77b60295a67244226ba5b0bb55650dc8c6))
* **client:** rebuild M14 as the group-aware review list (FR-9.2, FR-27.11) ([af76138](https://github.com/polandy/JIT-Pack/commit/af7613836d1f5cbfd8fbccb11fb3895e9195c9fe))
* **client:** rebuild M7 around the two template scopes (§3.27, FR-27.1/27.6) ([e091f98](https://github.com/polandy/JIT-Pack/commit/e091f98cf92796727326ec638001dcfd1e85001c))
* **client:** rebuild M8 as the scope-shaped template editor (§3.27, FR-27.2/27.6/27.7) ([8dc89d8](https://github.com/polandy/JIT-Pack/commit/8dc89d8ac4ff47c4cbea8f2542765c88ba2c4a3a))
* **client:** rebuild the packing list and item detail from the concept (§3.25) ([dd560d4](https://github.com/polandy/JIT-Pack/commit/dd560d44981ae4bb83591f41a2708e6993352a25))
* **client:** replace the Check-Latch brand mark with the Packed Backpack ([77ef416](https://github.com/polandy/JIT-Pack/commit/77ef416541331e9f5ad6083a95993a618db9faeb))
* **client:** the composer's second posture — the inventory browse-sheet (FR-25.13d) ([75e3e40](https://github.com/polandy/JIT-Pack/commit/75e3e40664979a73a06683bf87e729cd5ecb3298))
* **client:** the content stops at a column, and M4's rare actions move behind a menu (UX-17, UX-13) ([1c2ab06](https://github.com/polandy/JIT-Pack/commit/1c2ab06893f9d399cdc77e1a8ad9a5516d945494))
* **client:** the device backup carries how a trip follows its groups (FR-27.4) ([46c1690](https://github.com/polandy/JIT-Pack/commit/46c1690de3df6b135413945a69ad0ffde275b5c8))
* **client:** the M3 review step reviews, not only counts (FR-2.6) ([8a518fb](https://github.com/polandy/JIT-Pack/commit/8a518fb094c3666c775e42f9ea1ba63d0ed19929))
* **client:** the M8 group picker can be searched (FR-27.13) ([5365973](https://github.com/polandy/JIT-Pack/commit/5365973474d09f6bc8f276cc848a19d6e50d91be))
* **client:** the quick-add offers chips before it asks for typing (FR-25.13c) ([8d5e4a3](https://github.com/polandy/JIT-Pack/commit/8d5e4a36226076c44400eab0ff5b71520a1ca9ce))
* **client:** the sync glyph explains itself and backs the device up (G-2, FR-19.6) ([#101](https://github.com/polandy/JIT-Pack/issues/101)) ([dab4317](https://github.com/polandy/JIT-Pack/commit/dab4317d81d873aa2b111dcd02a00ce328b1725a))
* **client:** the sync outbox survives a reload (B2, NFR-4.1a) ([61a790b](https://github.com/polandy/JIT-Pack/commit/61a790b02b40c3323022d903722e40e15a0e6c95))
* **client:** trip cloning (FR-12.1/12.2) ([2e0abce](https://github.com/polandy/JIT-Pack/commit/2e0abce33e20af9210d74b555791cf0b55fc4958))
* **client:** trip presence says who is behind, and M20 gets its first tests ([7a385df](https://github.com/polandy/JIT-Pack/commit/7a385df2934b1f20100ea33f10e6aaffdfeda462))
* **client:** trip_members sync + M3 sharing step (FR-4.5/4.7) ([ab41ae0](https://github.com/polandy/JIT-Pack/commit/ab41ae0512be6ec68b76661db02dd5e7bfe0e759))
* **client:** what is already here is not imported twice (FR-18.4, ADR-030) ([ae55882](https://github.com/polandy/JIT-Pack/commit/ae558827db0e0bc4bb462f298bef51b893b26c1b))
* close the packing concept — groups, assignment vs. record, shared templates ([259fdac](https://github.com/polandy/JIT-Pack/commit/259fdaca4808e331c9ec9072e4786bb2a7d02199))
* deletion is lifecycle-aware, for master items and templates (FR-24.3, ADR-032) ([01d974a](https://github.com/polandy/JIT-Pack/commit/01d974ab422c365ef4bca070c7cdd6aeb88c278b))
* export reminder, avatar crop, history suggestions (NFR-4.11 / FR-17.13 / FR-14.2) ([#17](https://github.com/polandy/JIT-Pack/issues/17)) ([2c8d9b5](https://github.com/polandy/JIT-Pack/commit/2c8d9b5d4c4af0aed26ccc6abbf6e5f42e88d4a0))
* items carry a set of tags instead of one category (§3.24) ([6ea6577](https://github.com/polandy/JIT-Pack/commit/6ea65779eb1f845b14e843266fb56a180ed9c592))
* make trip start_date optional (FR-2.1a) ([b849ebd](https://github.com/polandy/JIT-Pack/commit/b849ebde4bc39e30fde932e37c79e913fdd4f012))
* OIDC code-exchange broker + client login flow (spec §2) ([f3278ae](https://github.com/polandy/JIT-Pack/commit/f3278aee01128af72eb9b3567f067bdf1b469dc8))
* Packing Now with collision locking (FR-5.2/5.3, G-3) ([d991df7](https://github.com/polandy/JIT-Pack/commit/d991df73e183d92227856eb3d2a71af7b21abbe7))
* per-trip conflict log endpoint + G-2 conflict view ([3f7efe0](https://github.com/polandy/JIT-Pack/commit/3f7efe0ec5930bdf1f4731359bde02fc7c0fa37e))
* portable YAML carries a Vorlage's groups and their tasks (FR-27.1/27.7) ([762cdbb](https://github.com/polandy/JIT-Pack/commit/762cdbb36d425cd39b5180da7ff39bd1c7c3fbb4))
* **portable:** a backup gives back what it saved — status, marks and tags (ADR-024) ([277c8bd](https://github.com/polandy/JIT-Pack/commit/277c8bd5c98aa32ad22f518198fbc9707a641e59))
* retire the traveler type and split the packing record (FR-25.9, FR-25.19) ([935e1f1](https://github.com/polandy/JIT-Pack/commit/935e1f177ab1d3faa463404c9cadfd42d601c3be))
* scaffold Vue 3 + Capacitor client with core sync composables ([b2873a2](https://github.com/polandy/JIT-Pack/commit/b2873a25372154fcc7d37bc66cc90f9109e5b78a))
* small client gaps — M2 delete, M7/M9 creation, G-4 highlight ([#16](https://github.com/polandy/JIT-Pack/issues/16)) ([30a59e9](https://github.com/polandy/JIT-Pack/commit/30a59e9137f358914bada026989ed22f76a353af))
* **store:** item_dependencies master-partition sync (FR-20.1) ([0ce3be0](https://github.com/polandy/JIT-Pack/commit/0ce3be067d3250f90e7551dab2fd496d182bba50))
* **store:** master-partition sync — ApplyMasterMutation, PullMaster, migration 005 ([7e9e84f](https://github.com/polandy/JIT-Pack/commit/7e9e84fffa7558e9b5bdcf52f2ff0ab5d1184e1f))
* **store:** one always-current schema.sql instead of a migration chain ([39b4534](https://github.com/polandy/JIT-Pack/commit/39b4534e86106b495fcf75c8118aa14ddaa95bc9))
* **store:** sync trip_series and destination_* via the master partition (FR-13.1/13.2) ([d0fc380](https://github.com/polandy/JIT-Pack/commit/d0fc3805e0a20dec8e8f3edd256ffb8bf072cd27))
* **sync:** a recorded conflict can be taken back (NFR-4.2a, ADR-023) ([afea2d3](https://github.com/polandy/JIT-Pack/commit/afea2d3e9ff9400b8e47fcfbd3a4cb34d565e218))


### Bug Fixes

* a refused mutation repairs the row it refused (Sync-API §5, ADR-031) ([0d6f9d7](https://github.com/polandy/JIT-Pack/commit/0d6f9d7c7afb8195568c349f565763744a44d85e))
* a rejected mutation says why, and G-2 shows it (Sync-API §5, FR-9.2) ([7e96106](https://github.com/polandy/JIT-Pack/commit/7e96106e225871b8f39d968e66c688573cdf2bd4))
* **api:** a failure that changes nothing for the caller still says so ([4fb4c6d](https://github.com/polandy/JIT-Pack/commit/4fb4c6d6b667552b2f0c6661cf943a20696dcc20))
* **api:** the server stamps every actor column, on every op (invariant 3) ([e6dc0fd](https://github.com/polandy/JIT-Pack/commit/e6dc0fdf1239754d8f935f63c60af667e982a04b))
* **client:** a backup can be read back, and lands where its trips are (NFR-4.11, FR-18.4) ([35f73ae](https://github.com/polandy/JIT-Pack/commit/35f73aec56d94457553c71939d3c3601a2ebda12))
* **client:** a bottom toast is presented above the tab bar, not onto it (FR-9.4) ([9acbfe3](https://github.com/polandy/JIT-Pack/commit/9acbfe3ebd7bf817f5645c6afa0252a2af22df73))
* **client:** a clone of an unopened trip carries its items, not an absence (FR-12.1, ADR-033) ([8fb9351](https://github.com/polandy/JIT-Pack/commit/8fb9351f3c6da9dfb13d84a0140a3dc629accb6b))
* **client:** a partition drains once at a time (Sync-API §4) ([0f2f12f](https://github.com/polandy/JIT-Pack/commit/0f2f12f5ba9327950ef14b6870e4f24eed8a60e8))
* **client:** a screen reachable from anywhere gives back the screen it came from ([968aaaf](https://github.com/polandy/JIT-Pack/commit/968aaafb2738b87b2e3f0aa2699f50a094855cbf))
* **client:** a trip's two dates bound each other (FR-2.1d) ([8cf09e6](https://github.com/polandy/JIT-Pack/commit/8cf09e63d1e8000a29f71b6a0b2226ae666a3ff0))
* **client:** an inventory is not a matrix — M15 imports one without a trip column (FR-16.1) ([ce3c037](https://github.com/polandy/JIT-Pack/commit/ce3c037463e791d6519a523146effb9be3481b16))
* **client:** an optimistic row is a whole row, not the fields the form changed ([b56331c](https://github.com/polandy/JIT-Pack/commit/b56331c18ecffc6d5864ecedf400e1b9834a2c3f))
* **client:** browser back with the M5 sheet open closes it, not the trip ([2e44956](https://github.com/polandy/JIT-Pack/commit/2e44956230be3134e9a8f6658881f654cbe9db0a))
* **client:** date and file controls wear the theme and the locale (UX-6, ADR-035) ([d054e4d](https://github.com/polandy/JIT-Pack/commit/d054e4df050858c46f89b4d10812c1c761f7bbd5))
* **client:** dates, value and the greeting learn the locale (UX-5, UX-11, UX-15) ([bd26ac0](https://github.com/polandy/JIT-Pack/commit/bd26ac00a62d6df143b17a80e65ba8dfd230482a))
* **client:** drop the pop action from back, and cover the list round trip ([6b95a6d](https://github.com/polandy/JIT-Pack/commit/6b95a6de42f1454a1837a3ab01eef7d18ab965f2))
* **client:** G-3's lock reaches the sheet, names its holder, and takes its window from the instance (§7) ([2a1225a](https://github.com/polandy/JIT-Pack/commit/2a1225a3634c1f2dd66c42875334f266835b12df))
* **client:** M10's saved-item sections speak the catalogue (NFR-4.12) ([638402f](https://github.com/polandy/JIT-Pack/commit/638402f1164ddf6d489dd7fca9e3c4b32b2188e0))
* **client:** M15 imports the spreadsheet people actually keep (FR-16.1/16.2) ([fd1d5f8](https://github.com/polandy/JIT-Pack/commit/fd1d5f8a2047c1c1d7e70b9bb243f64bafd3bd30))
* **client:** M22 drops the traveller remove control instead of disabling it (FR-2.7) ([be54072](https://github.com/polandy/JIT-Pack/commit/be54072de004220e9644ab6337159a2ad0c70038))
* **client:** M4 comes back where it was left, and M12's trend has its positive case ([2607317](https://github.com/polandy/JIT-Pack/commit/26073179d926ebe105f41e2d71cffc5c1f811909))
* **client:** M4's control column holds one width, so item names line up (UX-9) ([a94d440](https://github.com/polandy/JIT-Pack/commit/a94d4403f4753736ce939e8b1b213b1db1312212))
* **client:** make type-check pass so npm run build works ([faeb5e4](https://github.com/polandy/JIT-Pack/commit/faeb5e468beca8c614c073a28c4e01ea3975e945))
* **client:** persist editor mutations through the orchestrator ([df9d71e](https://github.com/polandy/JIT-Pack/commit/df9d71e028059db624a4528b3b7e819402d05a5b))
* **client:** plain-HTTP instances can write again (NFR-4.2a) ([87c3532](https://github.com/polandy/JIT-Pack/commit/87c353252446f64334160f8b941660eb636b111d))
* **client:** replace multi-statement inline handler broken by prettier ([249ec8e](https://github.com/polandy/JIT-Pack/commit/249ec8e1a91f3a25af75c875b6e18795cdfe2b61))
* **client:** settings accepts human names, and the gear stops pointing at itself (FR-17.13, G-9) ([cb6317b](https://github.com/polandy/JIT-Pack/commit/cb6317b3f5d72f6003c0d7ddade7c8620d546c06))
* **client:** stop a failed local write from silencing the session (FR-19.2) ([51ef807](https://github.com/polandy/JIT-Pack/commit/51ef8071921faf347785c0fc2e87b6a14f9c2159))
* **client:** the conflict log is read by a person, not by the wire (NFR-4.2a) ([f717ef2](https://github.com/polandy/JIT-Pack/commit/f717ef2f67c3bf934db8006f79b9e77aa57f144a))
* **client:** the import sends an item before the tag that points at it, and folds a name the sheet lists twice (FR-16.3/24.2) ([aba931b](https://github.com/polandy/JIT-Pack/commit/aba931b450d96f18dc06754684a90e46b0106cf5))
* **client:** the luggage empty state stops contradicting itself, and M5's pack box names itself (UX-8, UX-10) ([e8d3570](https://github.com/polandy/JIT-Pack/commit/e8d357083310cbb26d544dc68836f9104217b228))
* **client:** the M9 tag axis stands clear of the first group heading (UX-4) ([f0e9e63](https://github.com/polandy/JIT-Pack/commit/f0e9e63f8e141e08c69cc6d2ff5bfd9ffaa7943e))
* **client:** the pull takes every page, not only the first (Sync-API §4) ([abe88a5](https://github.com/polandy/JIT-Pack/commit/abe88a5e4e2459086f7b6319b8ae74d37cdf83cb))
* **client:** the sheet header's ✓ and ✕ are one cluster (G-14/FR-25.15) ([b3ae7bc](https://github.com/polandy/JIT-Pack/commit/b3ae7bc6e99f667d3340ecda6a097b18e7d2534d))
* **client:** the sync sheet's glyph sits on its title, and the empty log is inset ([2c53eb5](https://github.com/polandy/JIT-Pack/commit/2c53eb55e553f9c31d7757646965e6a0796577a6))
* **client:** the tag offers become a shelf, and icon-only buttons name themselves (UX-13, UX-14) ([cdb8eab](https://github.com/polandy/JIT-Pack/commit/cdb8eabe6c2d9157b91da1a6dfa1ae92f4a06902))
* **client:** the trip list stops reporting a packed trip as untouched (FR-2.3, ADR-033) ([8929e22](https://github.com/polandy/JIT-Pack/commit/8929e22e356ee129c27ee68686f7b3f7a89ddebb))
* harden the session broker and authorize the routes that only authenticated ([19d9826](https://github.com/polandy/JIT-Pack/commit/19d9826a3f8ca9b990c4cb46adc69f41cec42366))
* **ops:** forward the browser's Host with its port, or /ws is refused ([51f1f96](https://github.com/polandy/JIT-Pack/commit/51f1f96b1bd563c8cfb91b710bab607bcdf0a837))
* require email_verified before granting the instance-admin role ([517c340](https://github.com/polandy/JIT-Pack/commit/517c34090312bcd7a14cd71daad5253f645174c2))
* **store:** the schema enforces its own rules, and declines the ones that would cost a change (FR-27.1, FR-4.5, FR-1.6) ([e292153](https://github.com/polandy/JIT-Pack/commit/e2921537ad2ffe57877aa267b7bc494387f0a5e0))
* **sync:** a field carried along unchanged is not a conflict (NFR-4.2a) ([4d3f0ab](https://github.com/polandy/JIT-Pack/commit/4d3f0ab3e1ee9c5bc6394496eb838a5c677077de))
* **sync:** a field is compared against its own clock, and packed beats only packing_now (NFR-4.2a) ([918d68c](https://github.com/polandy/JIT-Pack/commit/918d68cdf9f2559a8c7360dcff2fca86943a3f87))
* **sync:** a refused mutation is answered as a refusal, and the client hears it ([4253692](https://github.com/polandy/JIT-Pack/commit/4253692a46881c4ab3c0ad8af0da3decf0a83eee))
* **sync:** a trip mutation is confined to the trip its endpoint names ([8143cea](https://github.com/polandy/JIT-Pack/commit/8143ceaa31042627633de0148bdeace989fbaa2f))
* **sync:** the master partition's conflict log is readable ([aa6cd75](https://github.com/polandy/JIT-Pack/commit/aa6cd756b850055b0290cf78d284423f39f1dc43))
* **sync:** the pull cursor comes from a pull, never from a push ([cc9a195](https://github.com/polandy/JIT-Pack/commit/cc9a195ba6ce3cd94ddaf4fd80667bb20dfc19f6))
* **sync:** the pull snapshot carries its clock, and every cascade is tombstoned (NFR-4.2a) ([bbdc736](https://github.com/polandy/JIT-Pack/commit/bbdc73667c3a0d65aecec7ae800781a5c08043af))


### Miscellaneous Chores

* restart versioning at 0.1.0 ([ff33ee1](https://github.com/polandy/JIT-Pack/commit/ff33ee1e8654a1b55aa47e3c562ce792fd4831f8))

## 0.1.0 (2026-07-10)


### Features

* add cmd/jitpackd main wiring with env-based config ([5ed5d03](https://github.com/polandy/JIT-Pack/commit/5ed5d03f998b9bbb756b59834d963b9eb6fe45d1))
* add Dockerfile and docker-compose.yml ([9dc4b88](https://github.com/polandy/JIT-Pack/commit/9dc4b886557d8e3ab40cf1ff82a92b9f42dc4635))
* add global UI patterns (G-2, G-9) and M1/M2 screens ([ffd278e](https://github.com/polandy/JIT-Pack/commit/ffd278e89ea4991a39229db546dbcea3b8d3e0fe))
* add master store, M5/M7/M9 screens, inline quick-add and skip ([c3f001b](https://github.com/polandy/JIT-Pack/commit/c3f001bb7a24e5463541f08086b9e6ed8261dc78))
* add portable YAML export/import for templates and trips ([b4b4aff](https://github.com/polandy/JIT-Pack/commit/b4b4aff375cfdc50e10c02ca99b7d8b72ba4b1f0))
* add preparation todos (FR-7.3), multi-table sync, and trip roles (FR-4.5/4.7) ([26b7fdd](https://github.com/polandy/JIT-Pack/commit/26b7fddcc315c953e2776e65a9925cf592b9d8ca))
* add RS256/JWKS authentication for multi-user mode ([f188151](https://github.com/polandy/JIT-Pack/commit/f188151a7f0fff8dda2d486f712324db755f506a))
* add sync orchestrator, mutation helpers, M8/M10 editors ([431dffc](https://github.com/polandy/JIT-Pack/commit/431dffcb9805b28ef9fc62335543070f50eb5f72))
* add trip store, quantity stepper, and M4 packing list ([08fb737](https://github.com/polandy/JIT-Pack/commit/08fb737ecd87e8db5cb2fe0cd334a71b9bac9429))
* add WebSocket hub with presence and trip.changed notifications ([ad62091](https://github.com/polandy/JIT-Pack/commit/ad62091bcbbeaa748b551f7ed159ec5a9d827820))
* align WS wire protocol with spec §7, add presence facepile (G-10) ([7c1b284](https://github.com/polandy/JIT-Pack/commit/7c1b28469d6bb43661298466f30cd857c0f8eb1b))
* **api:** in-app notification system (FR-6.2) ([cfd8ed2](https://github.com/polandy/JIT-Pack/commit/cfd8ed29afec28a67e3d5aaa397196cf20a3bae9))
* **api:** instance user management (Addendum 3.23, FR-23.1-23.4) ([456bc56](https://github.com/polandy/JIT-Pack/commit/456bc56daa0dd377bc1858ecb4aaffab2542152a))
* **api:** master-partition sync endpoints + master.changed WS event ([1cba79e](https://github.com/polandy/JIT-Pack/commit/1cba79e7f4e922566064017c16a87d67c37563d0))
* **api:** NFR-4.5 backup endpoints and GET /me ([1548dcf](https://github.com/polandy/JIT-Pack/commit/1548dcff2ee196a2bc69bcf6c8913ce805aa64ea))
* **api:** sync trip_members through the master partition (FR-4.5/4.7) ([3e873a1](https://github.com/polandy/JIT-Pack/commit/3e873a10c5e7382dc2feaa9dc254be614096f440))
* **api:** Web Push delivery with self-generated VAPID keys (NFR-4.6) ([58d4346](https://github.com/polandy/JIT-Pack/commit/58d434636e497e3b4ece7c7972255b5e6083a00a))
* **client:** Catppuccin theming, dark default (FR-21.1-21.4) ([531391a](https://github.com/polandy/JIT-Pack/commit/531391a2bfcd4c10a36e462e2f2cee351c427913))
* **client:** comment thread with flag-as-task in M5 (FR-7.1/7.2) ([105ee6e](https://github.com/polandy/JIT-Pack/commit/105ee6ef1406e0922752a370e85614f960dc1910))
* **client:** companion-item UI in M10/M3/M5/M4 (FR-20.1-20.4) ([c279689](https://github.com/polandy/JIT-Pack/commit/c279689c82933681124650b821079a66e70a5723))
* **client:** dependency resolution domain logic (FR-20.2-20.4) ([304b38f](https://github.com/polandy/JIT-Pack/commit/304b38f7aa1ca5e34a629e37c35aceea11c1732f))
* **client:** formula engine + template instantiation domain layer ([836fe8e](https://github.com/polandy/JIT-Pack/commit/836fe8ecfe5cadb89f1ccd79e50a60deae8f0640))
* **client:** in-app notification toasts, M17 prefs, Web Push registration (FR-6.2/NFR-4.6) ([5055df2](https://github.com/polandy/JIT-Pack/commit/5055df2bd373de8f6886597367187424042c182b))
* **client:** item-dependency sync wiring and runtime cascades (FR-20.2-20.4) ([c362389](https://github.com/polandy/JIT-Pack/commit/c36238976b22a50b98e2c5ded5eaed6b2446b25a))
* **client:** Local Mode — IndexedDB persistence, M19 mode selection ([bb8c0ce](https://github.com/polandy/JIT-Pack/commit/bb8c0ce12746edd94408b0f59a35b8d7bc1efa8f))
* **client:** M11 Container Management (FR-10.1–10.3) ([418a0c3](https://github.com/polandy/JIT-Pack/commit/418a0c31137fb99be5f577303301cd7ab6d9a020))
* **client:** M12 Analytics (FR-8.2/10.4/14.3) ([cdb84ae](https://github.com/polandy/JIT-Pack/commit/cdb84ae0d5db13c45224ddc1d17e3c133ab44189))
* **client:** M13 Repack Mode (FR-11.1–11.3) + outbox push chunking ([e2c11e1](https://github.com/polandy/JIT-Pack/commit/e2c11e184780a01962f9c2734dea8242319675fb))
* **client:** M14 Post-Trip Review Assistant (FR-9.1/9.2) ([4527403](https://github.com/polandy/JIT-Pack/commit/45274036072ae0ed73bf9ecdfdb078b5b8a402ce))
* **client:** M15 spreadsheet import wizard (FR-16.1-16.3, NFR-4.7) ([3282edd](https://github.com/polandy/JIT-Pack/commit/3282eddc6fb5207315c533e5adf45b8b4c4b30e5))
* **client:** M16 Series & Destination Profiles (FR-13.1-13.3) ([1a44a2c](https://github.com/polandy/JIT-Pack/commit/1a44a2cf9b9fdafd83c95f45800eaaa4d5aeb77b))
* **client:** M17 Settings page (FR-17.13, NFR-4.5 data section) ([a93e033](https://github.com/polandy/JIT-Pack/commit/a93e03342ce1279bd170d87cd6ce8ba7f8102b3f))
* **client:** M18 portable import preview (FR-18.4/18.5) ([065e388](https://github.com/polandy/JIT-Pack/commit/065e388467ab742bcf03f978b8319d7a73603020))
* **client:** M2 Share menu + member management page (FR-4.5/4.7) ([13949d4](https://github.com/polandy/JIT-Pack/commit/13949d444cf3e9017975308436a4b475f0908741))
* **client:** M20 user administration + M17 entry (Addendum 3.23) ([35d737b](https://github.com/polandy/JIT-Pack/commit/35d737bba601e8d48e2e8b74cf1cb5ee081f9ba4))
* **client:** M3 Trip Creation Wizard ([4de8071](https://github.com/polandy/JIT-Pack/commit/4de8071bfe44c3b012e839d5874956d9722b813e))
* **client:** M6 Shopping Views with FR-3.3 purchase transition ([39891d3](https://github.com/polandy/JIT-Pack/commit/39891d32b5a3238eeb1dafec860268692c64b061))
* **client:** OIDC token auto-refresh on expiry and 401 ([d91e4d4](https://github.com/polandy/JIT-Pack/commit/d91e4d413d51b12e674d6ea0177a8e7ff4f913f7))
* **client:** portable YAML export UI (FR-18.2/18.3), closing FR-19.5 ([1cb8e9e](https://github.com/polandy/JIT-Pack/commit/1cb8e9e9f7b780f12719e346279330d19e203ee2))
* **client:** trip cloning (FR-12.1/12.2) ([c26b8ce](https://github.com/polandy/JIT-Pack/commit/c26b8ceeef59373939611cb9ef30edfecfc8412a))
* **client:** trip_members sync + M3 sharing step (FR-4.5/4.7) ([4d01c4a](https://github.com/polandy/JIT-Pack/commit/4d01c4aa75bb52add33b70147ad5597f14a0f8bd))
* make trip start_date optional (FR-2.1a) ([cab8506](https://github.com/polandy/JIT-Pack/commit/cab850696fe296ef258adc78a27b3ba91f8784c4))
* OIDC code-exchange broker + client login flow (spec §2) ([7d22788](https://github.com/polandy/JIT-Pack/commit/7d227881f720a5cfb07066db72cabbac7598f354))
* Packing Now with collision locking (FR-5.2/5.3, G-3) ([d9d849d](https://github.com/polandy/JIT-Pack/commit/d9d849d24754358c10713b20cb0e2dea4d94c736))
* per-trip conflict log endpoint + G-2 conflict view ([deb09fd](https://github.com/polandy/JIT-Pack/commit/deb09fd40fa6217731bebeb558e497c4ce1cab6c))
* scaffold Vue 3 + Capacitor client with core sync composables ([cf0d558](https://github.com/polandy/JIT-Pack/commit/cf0d558497a3f9ce923bef3b949ff4c90cc70482))
* **store:** item_dependencies master-partition sync (FR-20.1) ([7866648](https://github.com/polandy/JIT-Pack/commit/7866648bb04e477bfd02940f4043fda7be8ef467))
* **store:** master-partition sync — ApplyMasterMutation, PullMaster, migration 005 ([c73c83b](https://github.com/polandy/JIT-Pack/commit/c73c83bc459ee7d37eba7b3ee1789997e56cfc69))
* **store:** sync trip_series and destination_* via the master partition (FR-13.1/13.2) ([4d3380e](https://github.com/polandy/JIT-Pack/commit/4d3380e4c52308d1ebebb882bbc92ecd595ee97b))


### Bug Fixes

* **client:** make type-check pass so npm run build works ([23ce745](https://github.com/polandy/JIT-Pack/commit/23ce745066a6746f5ae8cc7ed0de57e17fad6ce3))
* **client:** persist editor mutations through the orchestrator ([f1c4898](https://github.com/polandy/JIT-Pack/commit/f1c489833672642e21ceea386496f3a714213c6a))
* **client:** replace multi-statement inline handler broken by prettier ([9bf97a8](https://github.com/polandy/JIT-Pack/commit/9bf97a87e051295472129b762a03ae9900a3142f))


### Miscellaneous Chores

* restart versioning at 0.1.0 ([fea2ce8](https://github.com/polandy/JIT-Pack/commit/fea2ce84baf268f3081b70ab1d8e07ff1ccba19a))
