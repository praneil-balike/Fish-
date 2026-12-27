---
name: Fish — The Reef Club
description: A physical card table for six people playing together from separate browsers.
colors:
  felt: "#123f3f"
  felt-deep: "#0a3032"
  paper: "#f2e8cf"
  paper-light: "#fff9e9"
  ink: "#193b3b"
  brass: "#dfb969"
  reef: "#78c4aa"
  reef-ink: "#236e5d"
  current: "#ef9b83"
  current-ink: "#a64b3e"
typography:
  display:
    fontFamily: "Bricolage Grotesque Variable, Trebuchet MS, sans-serif"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Bricolage Grotesque Variable, Trebuchet MS, sans-serif"
    fontWeight: 500
    lineHeight: 1.48
  card:
    fontFamily: "Georgia, serif"
    fontWeight: 700
rounded:
  paper: "3px"
  card: "4px"
  table: "100px"
spacing:
  tight: "7px"
  standard: "16px"
  section: "32px"
components:
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    padding: "10px 19px"
  button-declaration:
    backgroundColor: "{colors.current-ink}"
    textColor: "{colors.paper-light}"
    rounded: "{rounded.paper}"
    padding: "10px 19px"
  card-face:
    backgroundColor: "{colors.paper-light}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
---

# Design System: Fish — The Reef Club

## Overview

**Creative North Star: “The game box opens onto a real table.”** The landing screen is the illustrated lid, the lobby is a row of place cards and an invitation ticket, and the game screen is a shared felt table with a private hand and paper move sheet. A player should recognize what matters from the physical scene: who holds the turn, what is in their hand, what move they can make, and which sets have been claimed.

The design uses original SVG art as game material: a fish carrying a card on the box lid, a distinct wave-pattern card back, a small fish stamp for the table, and a quiet woven felt tile. The artwork identifies the game and its cards. It does not compete with card ranks or the six-second counter clock.

**Key Characteristics:** solid felt and card stock; stamped team colors; readable standard card faces; brass for scoring and focus; paper controls with clear action labels; restrained movement that never delays a game transition.

## Colors

The palette comes from a worn tabletop under warm room light. Large regions use solid colors; the felt tile adds only a subtle woven pattern.

- **Felt** (`#123f3f`) is the shared ground. **Deep felt** (`#0a3032`) supports timer and stamp areas.
- **Card stock** (`#f2e8cf`) is for forms, seat cards, and move sheets. **Face stock** (`#fff9e9`) keeps ranks legible.
- **Ink** (`#193b3b`) is the primary type and line color on paper.
- **Brass** (`#dfb969`) marks score rules, focus, the active turn outline, and primary host actions.
- **Reef** (`#78c4aa`, dark ink `#236e5d`) and **Current** (`#ef9b83`, dark ink `#a64b3e`) identify teams. Team names and A/B seals always accompany these colors.

**The Table Rule.** Felt carries shared information; paper carries private choices and named seats. A panel must earn its material by performing one of those jobs.

## Typography

**Bricolage Grotesque Variable** is self-hosted through `@fontsource-variable/bricolage-grotesque`. Its broad forms suit the illustrated box and remain readable on phone controls. Standard card ranks and suits use **Georgia** so playing cards remain familiar. System sans is a fallback.

- **Display:** 800 weight, compact line height (`0.98`), used for the landing promise and lobby title.
- **Headline:** 700–800 weight, about `1.4–2.6rem`, used for turn, declaration, and result states.
- **Body:** 500–650 weight, about `0.88–1.05rem`, for rules and instructions.
- **Labels and counts:** 750–900 weight. Scores use tabular numerals; compact board labels remain paired with visible set names.

## Layout

The site sits in a `1460px` maximum shell with fluid side gutters. At desktop widths the game uses a wide table and a `320–350px` move sheet rail. The score, six seats, turn, sets, and hand stay in one vertical table column. The move sheet owns asks and declarations.

At phone widths (`680px` and below), the current decision appears directly below the score. During hand review, the ready sheet and private hand lead the table. On an active turn the private hand follows the ask, then the six-seat table, declaration sheet, and claimed sets. On another player's turn the table leads, followed by the hand and declaration sheet. A six-second counter is visible above the fold with its button and clock together. There is no fixed footer covering controls. The lobby presents the title and invitation first, then host/seat setup and the two team rosters. At `320px` and `390px`, the page has no horizontal overflow.

The spacing rhythm is tight within a card or decision (`7–16px`) and generous between distinct game areas (`20–32px`). Headings sit closer to their contents than to the section above them.

## Elevation & Depth

Depth describes physical layers: the table edge has a lower shadow, playing cards lift slightly from felt, and paper place cards rest on the table. The primary button has a small pressed edge. There are no translucent glass panels or zero-offset colored glows.

**Shadow Vocabulary:** table `0 17px 27px #041f2273`; paper `0 8px 18px #061f1d38`; playing card `1px 3px 0 #988a72, 2px 8px 10px #071f2160`.

## Shapes

Paper and controls use nearly square corners (`2–4px`). Playing cards keep a small traditional corner radius. Only the physical table edge and round team seals use strong curves. The large table outline is brass and ink, like trim on a game board. Borders and spacing do most grouping work; a new rounded rectangle is not the default answer.

## Components

- **Primary button:** brass fill, dark ink label, pressed edge, `48px` minimum height. Disabled state is visibly muted; focus uses a brass outline.
- **Declaration button:** Current ink fill on paper. The separate Fish / No Fish choices use a clear selected border and explanatory text.
- **Form field:** light face stock with dark ink, solid border, persistent text label, and visible focus outline.
- **Place card:** player name, team, hand count, and independent turn/connection labels. The active card gets a brass outline. Other hands are counts only.
- **Ask target:** during your turn, each opponent with cards has a clickable place card. Its TARGET stamp and seafoam outline match the ask sheet selector. Keyboard users can focus and choose the same banners; teammates and empty hands remain ordinary place cards.
- **Face-down stack:** each occupied place card has one miniature card back for each card in that player's public count. The fan sits behind the paper name banner, and the numeric count remains readable for large stacks.
- **Fish player portrait:** original inline SVG in a round card medallion, with six seat-specific body/fin color pairs. It accompanies a visible BOT label and preset name, so color or illustration alone never identifies an automated player. The portraits appear on lobby place cards and on the game table.
- **Bot setup:** host controls live beside the deal action. One difficulty choice applies when filling open seats; an explicit control applies it to existing fish players. Each bot also has its own preset selector. Custom exposes seven labeled 0–100 sliders and a separate Save action so dragging does not send a burst of game commands.
- **Hand review sheet:** a compact card-stock panel explains the temporary quiet table, shows the shared 2½-minute countdown and ready count, and offers one small brass ready button. That button disappears after use. Seats show READY or Studying cards; bots mark ready at the deal. The private hand moves above the table while reviewing, with no ask or declaration controls shown.
- **Playing card:** face stock, Georgia rank/suit, small set label, visible grouping gap between half-suits. Red and black jokers have distinct labels and center initials. During your turn, a card can select its set for the ask; the whole hand scrolls with keyboard or touch.
- **Set token:** one of nine compact scoreboard pieces. Unclaimed is paper; claimed pieces use team color and A/B seals as redundant identification.
- **Move sheet:** paper action area for the current ask, open declaration, exact assignment, forced endgame, or result. A counter clock is dark felt with tabular numerals. Exact assignments use a six-card review before final submission.
- **Live move notice:** a short paper announcement above the score tells all connected players which card was just requested and whether it moved. It stays in document flow so it cannot cover the score or controls when the page scrolls. It disappears after five seconds and is not replayed on reconnect. Resolved-card owners are shown briefly when the set scores, then disappear. The interface has no move history; players remember earlier requests themselves.
- **Ask path:** an accepted request highlights the asker in brass and the target in seafoam. A curved brass arrow carries the named card through the open felt. A miss ends with a visible X for five seconds, even if another request starts. A hit adds a seafoam return arrow; the publicly named card lifts from the target's stack, flips face up, travels to the asker, and flips face down. The announcement banner repeats the outcome in words. These marks are transient, never a replayable history.

## Motion

The transfer is the authored moment. Arrow direction explains the request and outcome; the card flip identifies the exact public card while it changes hands. A printed ticket labels the request without appearing to be another card. Neighboring banners route from their inward edges through the felt, so narrow gaps cannot reverse the arrow. Motion uses only a few bounded transforms, SVG strokes, and opacity changes, with no continuous loop. Reduced-motion mode keeps the arrows, outcome label, X, and a static face-up card on a successful transfer while removing travel and flipping.

## Do's and Don'ts

### Do:

- **Do** let the active game state and private hand lead the play screen.
- **Do** label every team color with a team name or A/B seal.
- **Do** keep the six-second counter and exact owner assignments plainly legible.
- **Do** draw new illustrations in the same limited ink, card-stock, felt, and brass vocabulary.
- **Do** preserve keyboard focus and reduced-motion behavior when adding interactions.

### Don't:

- **Don't** add dashboard cards, glowing status pills, or decorative gradients to fill empty space.
- **Don't** hide another player's card in the DOM; the server sends only the viewer's hand.
- **Don't** use color alone for turn, connection, team, or scoring state.
- **Don't** put a fixed mobile bar over cards or controls.
