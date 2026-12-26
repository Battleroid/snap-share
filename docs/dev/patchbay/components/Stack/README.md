Stack puts space between components, sized by how related they are, so siblings never touch.

## Markup

- `div.pb-stack` around components that sit one above the other. Each child gets its own row, full width, and the stack sets the space between them. Paragraphs, headings, lists and forms lose their browser margins, and a card's head and foot lose the margin that faces the gap, so the gap is the only space.
- Pick the gap by how the neighbors relate:

| Neighbors | Class | Gap |
| --- | --- | --- |
| A label, caption, legend or line of text and the thing it describes | `pb-stack pb-stack--xs` | `space-2` (8px) |
| Parts of one task: fields, a dialog body, a message and the component it's about | `pb-stack pb-stack--sm` | `space-4` (16px) |
| Components in a page, section or panel: notices, toolbars, tables, cards, pagination | `pb-stack` | `space-6` (24px) |
| Sections of a page | `pb-stack pb-stack--lg` | `space-8` (32px) |

- Stacks nest: a section is a `pb-stack` inside a `pb-stack--lg` page, and a notice and its table share a `pb-stack--sm` inside it.
- `pb-stack` also goes on a component's own container when it stacks its parts: `pb-dialog__body pb-stack pb-stack--sm`, `pb-notice__body pb-stack pb-stack--xs`, `pb-card pb-stack pb-stack--sm` (a card with a head or foot, whose foot strip still reaches the card's edges).
- AppShell's page column (`pb-shell__inner`) is already a stack, so a page head, notices, toolbars, tables and pagination placed straight in it are spaced. `pb-form`, `pb-fieldset`, `pb-dash`, `pb-layout__aside` and `pb-settings__main` space their own children too.
- Feedback that appears later (a notice after a save, a token shown once) gets its place in the stack up front: put the notice, or an empty container for `pbNoticeInto`, right before the thing it's about, marked `hidden`. Hidden children take no space, and `pbNoticeInto` shows a hidden container when it fills it.

## States

- Compact density (`data-density="compact"`) tightens each gap one step: 24px to 16px, 16px to 12px and 32px to 24px; `--xs` stays at 8px.

## Keys

- None; a stack changes spacing only.

## Events

- None; the component fires no events of its own.

## Do and don't

- Do: give every column of components a stack, or put it in a container that already spaces its children.
- Do: put a message in the same stack as the thing it's about, right before it.
- Don't: let a notice, toolbar, table or card touch its neighbor. If two components touch, a stack is missing.
- Don't: copy `pb-demo-*` classes from the examples; they exist only in `demo.css`, which apps don't load.
- Don't: space components with inline styles, raw px margins or `<br>`.
- Don't: put buttons straight in a stack, where they stretch to full width; put them in a `pb-toolbar`.
