# Changelog

## [0.8.1](https://github.com/Battleroid/snap-share/compare/v0.8.0...v0.8.1) (2026-12-26)


### Fixes

* **embeds:** serve link preview copies from the raw domain instead of redirecting in a loop ([#43](https://github.com/Battleroid/snap-share/issues/43)) ([8374521](https://github.com/Battleroid/snap-share/commit/8374521298587865b0215b789172706df8bbbeee))

## [0.8.0](https://github.com/Battleroid/snap-share/compare/v0.7.0...v0.8.0) (2026-12-26)


### Features

* **admin:** filter and sort every admin list, and delete several items at once ([#37](https://github.com/Battleroid/snap-share/issues/37)) ([4623737](https://github.com/Battleroid/snap-share/commit/46237377fd667a5c0b71257ef45fceb1b5374bd8))
* **albums:** drop files on an album page to add them, and add an item to an album from its own page ([#31](https://github.com/Battleroid/snap-share/issues/31)) ([7e67f64](https://github.com/Battleroid/snap-share/commit/7e67f64938339493d05f86c58f0890e00a78b1c1))
* **albums:** keep uploading into an album, sort it, and rearrange it only on request ([#33](https://github.com/Battleroid/snap-share/issues/33)) ([84d3f77](https://github.com/Battleroid/snap-share/commit/84d3f77212e6a74724e1654f47dcae0a50793c61))
* **api:** edit pastes and gists in place, one-time upload links, and sp album ([#39](https://github.com/Battleroid/snap-share/issues/39)) ([9dae4cc](https://github.com/Battleroid/snap-share/commit/9dae4ccbaec8dbf7c0b331d5bfe8b48ef404375f))
* **embeds:** make link preview copies so large and new videos show in Discord and Slack ([#34](https://github.com/Battleroid/snap-share/issues/34)) ([634ed58](https://github.com/Battleroid/snap-share/commit/634ed582fccbc38ec545c34ace0ec2a06c3be03f))
* **mcp:** let Claude and other agents use snap over MCP, with OAuth sign-in ([#40](https://github.com/Battleroid/snap-share/issues/40)) ([a2788de](https://github.com/Battleroid/snap-share/commit/a2788debc95b9ec549f5cf22065805b3c8be61ed))
* **ui:** update Patchbay to f370060 and correct how pages use it ([#36](https://github.com/Battleroid/snap-share/issues/36)) ([1f29c10](https://github.com/Battleroid/snap-share/commit/1f29c102c0ed90f1a11b260311e29c02d6377dac))


### Fixes

* **admin:** show admin lists as compact rows on phones ([#38](https://github.com/Battleroid/snap-share/issues/38)) ([7240136](https://github.com/Battleroid/snap-share/commit/7240136d75222143ca3f9893690175d7bc5c8351))
* **dashboard:** the bulk Actions menu opens beside its button after a search or bulk delete ([#29](https://github.com/Battleroid/snap-share/issues/29)) ([ef47e16](https://github.com/Battleroid/snap-share/commit/ef47e16147e01afcf0e78f7401ba1fdc9cbfd0f3))
* **deploy:** keep upload links and secret ids out of Caddy's logs ([#42](https://github.com/Battleroid/snap-share/issues/42)) ([c964fc9](https://github.com/Battleroid/snap-share/commit/c964fc9014c3c57d0224aa9773e87d3a98113b9b))

## [0.7.0](https://github.com/Battleroid/snap-share/compare/v0.6.0...v0.7.0) (2026-11-28)


### Features

* **admin:** create an API key from the command line with snap-server admin create-key ([#25](https://github.com/Battleroid/snap-share/issues/25)) ([c0a4a04](https://github.com/Battleroid/snap-share/commit/c0a4a0449fcbbb9559b38eea64beea000fb0cf7d))
* **albums:** show an album as tiles or as a list, with a default view for visitors ([#24](https://github.com/Battleroid/snap-share/issues/24)) ([29fe00c](https://github.com/Battleroid/snap-share/commit/29fe00cdf02b870555224255cea679193b524322))

## Changelog

release-please keeps this file from v0.6.0 on (`.github/workflows/release.yml`). Notes for v0.6.0 and earlier are on the [GitHub releases](https://github.com/Battleroid/snap-share/releases) page.
