# Design

The tool board: each check is a tool hanging on a blue pegboard. The board appears on the home page, while free checks run, and on the first visit. Everywhere else the design stays plain so problems stand out. Match `design/images/`; `design/README.md` maps screens to addresses.

## Tokens
In `packages/ui/src/styles.css`. Never use raw values in components.

| Name | Use |
|---|---|
| blue, blue-dark, blue-light | Headers, side menu, board, links; dark for the current menu item; light for pegs and unfinished tools |
| orange | The one main action on a screen. Its text is ink, never white |
| ink | Text, and dark buttons inside a problem box |
| muted, quiet | Secondary text |
| alert, alert-text, alert-bg | Problems only. Never decoration |
| good | The check mark for "passed" and "fine" |
| tint, panel, line, field | Calm boxes, table lines, input borders |

Type: Schibsted Grotesk 400, 500, 700, 800. JetBrains Mono 400, 600 for records, addresses and code. Body 17 px, never under 15. Headings are tight (negative letter spacing); page titles 800 weight.

Corners 8 to 12 px. No shadows, no gradients, no dark mode in this release.

## Patterns
- **Status is never color alone.** Always an icon plus a word: passed, to fix, couldn't check, not checked.
- **Record strip.** A DNS record split into its parts, each with a plain explanation under it. The part that matters is orange. Used on results, site pages and guides.
- **Fix box.** alert-bg, urgency line, title, why it matters, before and now where there is one, numbered steps, actions.
- **Destructive actions** open in place and say what is lost before the button that does it.
- One `h1` per page. Sentence case everywhere.

## Phones
One column at 390 px and no sideways scrolling down to 320. The side menu becomes a "Menu" button. Table rows stack with their labels. The fix list comes first. Touch targets are 44 px or more.

## Behavior
- Works by keyboard with a visible focus ring. Respects reduced motion. Nothing moves by itself except progress on the checking page.
- Pages render on the server and read without JavaScript. Forms submit without it where practical; the free check form always does.
- Loading shows a line of text such as "Loading your sites", not a spinner alone.
- WCAG 2.2 AA is the bar.
