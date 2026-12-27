# Frontend design review

Reviewed the landing, invitation, lobby, active and waiting turns, Fish declaration, No Fish counter, result, and rules dialog using the project-local Impeccable design skill's critique rubric. Two independent passes examined the desktop and mobile renders. The skill's context and detector binaries could not initialize in this environment, so the rubric and screenshots were reviewed directly.

## Visual verdict

The revised interface reads as a physical card game: an illustrated box lid leads to a ticket-like invitation, six named place cards, a felt table, a private hand, paper move sheets, and stamped set counters. Team colors always have names or A/B marks. Game controls and card faces carry the visual weight; the woven background and fish stamp stay behind gameplay.

## Findings and revisions

| Priority | Finding in first render | Revision and verification |
| --- | --- | --- |
| P1 | The six-second No Fish counter sat below the mobile table and hand. | Moved the claim sheet below the score. The clock and counter button now fit in the initial `390 × 844` viewport; the browser test checks the button's lower edge. |
| P1 | The active ask sat below the table, slowing the next move. | Put the ask below the score, then the hand directly below the ask on an active turn. |
| P1 | Compact seat and set text became too small on phones. | Raised mobile seat, score, set, and card-label text sizes; checked both `390px` and `320px` renders. |
| P1 | The rules dialog lacked keyboard focus management. | Focuses its close button, traps Tab, handles Escape, and returns focus to Rules. Automated browser assertions cover entry and exit. |
| P2 | The hand's horizontal overflow was easy to miss. | Added a visible scroll cue, a keyboard-scrollable hand region, and tappable cards that select a set for the active ask. |
| P2 | Fish and No Fish choices did not say whose owners were being assigned. | Added direct team-owner descriptions and pressed state semantics. |
| P2 | Final card ownership was only confirmed through a browser prompt. | Added an in-page six-card ownership review and edit step before submission. |
| P2 | Turn, claim, and result changes lacked live announcements. | Added a live status region, including assertive priority for the No Fish window, and focus on the counter action. |
| P1 | A replayable table history let players inspect old asks. | Removed the feed and the server snapshot history. Current asks and scored-card reveals appear briefly, then disappear; reconnect does not replay them. |

## Render and functional evidence

`npm run test:e2e` generates screenshots in `test-results/`: `desktop-landing.png`, `mobile-landing.png`, `desktop-join.png`, `mobile-join.png`, `desktop-lobby.png`, `mobile-lobby.png`, `desktop-game.png`, `mobile-game.png`, `mobile-320-game.png`, `mobile-active-ask.png`, `mobile-counter.png`, `desktop-declaration.png`, `mobile-declaration.png`, `desktop-result.png`, and `mobile-result.png`.

The production-build browser run uses six independent Chrome contexts, checks direct invitation joining, keyboard actions, an exact-owner review, a simultaneous No Fish/Fish counter, reconnection, immediate victory at five points, rematch, dialog focus, and phone overflow. Rule and Socket.IO integration tests remain in `npm test`.

The layout intentionally keeps all nine set counters and the full hand available on phones, so the page scrolls vertically. The hand itself scrolls horizontally because nine physical card faces cannot fit legibly in a narrow viewport.
