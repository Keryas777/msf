# ISO-8 orange artwork audit

## Sources and provenance

- The universal reference `public/msf-reference/v1/items-31.json` in losp-roster-service contains `ISO8-TIER-3-A-CURRENCY`, T4 Level 1 Ions. Its image is `https://assets.marvelstrikeforce.com/imgs/ICON_ISO8-TIER-3-A-CURRENCY_d5b046b6.png`.
- The event planner displays the supplied `item.icon` in `public/event-planner/app.js` (`rewardListRows`). It uses the resource catalog for French names. This does not establish the exact URL supplied to the milestone 65 view.
- The game record indexed at [Acolytes Bonus](https://msf-datamines.magneticzero.dev/view/api_nodes/eventCampaign/ECM_ACOLYTES_BONUS.json/667c8e93dc551e00567a09d6135faaa16d9496e5e042e65348a0dc948208f9f1) identifies Basic T4 Iso-8 Orb Fragments as `GACHA_CRATE_ISO8_T4_BASIC_TOKEN_2c51c796`. That record contains no icon URL. The milestone 65 record has not been verified against this ID.
- The shared `public/msf-reference/v1/iso8-abilities.json` in losp-roster-service records the class artwork returned by `/game/v1/iso8Abilities`. It contains base, green, blue and purple URLs, with no fifth entry in the checked archive.
- [Service PR 21](https://github.com/Keryas777/losp-roster-service/pull/21) and [PR 105](https://github.com/Keryas777/losp-roster-service/pull/105) document the bounded investigation. [MSF PR 451](https://github.com/Keryas777/msf/pull/451) used CSS recoloring of the official purple artwork for orange. Those recolorings are provisional and are not original orange assets.

## Remaining verification

Obtain the five original orange class artwork URLs from a verified source and add them to the shared catalog. The resolver prefers a cataloged orange URL when available. The provisional recoloring in this draft is explicitly marked in the DOM and must not be presented as original artwork. No new Scopely collection or Worker deployment is required for this draft.
