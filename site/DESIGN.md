---
name: Game Studio (public site)
description: The landing page as one arcade cabinet in attract mode.
colors:
  room: "#0e1233"
  laminate: "#2546b8"
  laminate-deep: "#1c3793"
  laminate-shade: "#16296f"
  deck: "#141f5c"
  tmold: "#f5c518"
  marquee: "#ffd84d"
  marquee-hot: "#fff2b0"
  ink: "#15123a"
  ink-soft: "#3b3770"
  bezel: "#0a0b12"
  paper: "#eef1f8"
  paper-line: "#c9d0e4"
  on-blue: "#ffffff"
  on-blue-soft: "#cdd7ff"
  phosphor: "#fff4d6"
  phosphor-dim: "#b9b39f"
  btn-red: "#ff5a4a"
  btn-green: "#3cc46a"
  btn-blue: "#5c9dff"
  btn-white: "#f2f2f2"
typography:
  display:
    fontFamily: "Bungee, Barlow Condensed, sans-serif"
    fontSize: "clamp(2.2rem, 1rem + 5vw, 4.6rem)"
    fontWeight: 400
    lineHeight: 0.95
    letterSpacing: "0.01em"
  headline:
    fontFamily: "Bungee, Barlow Condensed, sans-serif"
    fontSize: "clamp(2rem, 1.1rem + 3.6vw, 4rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0em"
  title:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(1.5rem, 1.2rem + 1.1vw, 2.1rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.03em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  lede:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "clamp(1.05rem, 0.98rem + 0.3vw, 1.2rem)"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
rounded:
  sheet: "6px"
  shot: "12px"
  bezel: "clamp(10px, 1.4vw, 22px)"
  screen: "clamp(6px, 0.8vw, 12px)"
  pill: "999px"
  round: "50%"
spacing:
  gutter: "clamp(1rem, 0.6rem + 1.6vw, 1.75rem)"
  edge: "clamp(4px, 0.5vw, 7px)"
  band: "clamp(3rem, 7vw, 6rem)"
  sheet: "clamp(1.4rem, 4vw, 3.4rem)"
components:
  arcade-start:
    backgroundColor: "{colors.btn-red}"
    textColor: "{colors.ink}"
    rounded: "{rounded.round}"
    size: "6.4rem"
  arcade-secondary:
    backgroundColor: "{colors.btn-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.round}"
    size: "4.6rem"
  button-play:
    backgroundColor: "{colors.marquee}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0.85rem 1.3rem 0.8rem"
  marquee:
    backgroundColor: "{colors.marquee}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
  bezel:
    backgroundColor: "{colors.bezel}"
    rounded: "{rounded.bezel}"
    padding: "clamp(10px, 1.6vw, 22px)"
  instruction-sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "{spacing.sheet}"
  step-dot:
    textColor: "{colors.ink}"
    rounded: "{rounded.round}"
    size: "2.6rem"
---

# Design System: Game Studio (public site)

Scope: this file describes the public landing page in `site/` only. The studio app UI in `apps/studio` has its own, unrelated look and is not governed by these tokens or rules.

## Overview

**Creative North Star: "The Cabinet in Attract Mode"**

The whole page is one arcade cabinet seen from the front. A backlit yellow marquee carries the name and the nav. Under it sits a black glossy bezel with the screen, then the control panel with real-looking arcade buttons, then the cabinet's printed sheets and its high-score screen. The cabinet floats in a dark room (navy page ground) with a max width of 1280px; everything inside is cobalt laminate edged by yellow T-molding.

Density is moderate and physical: each section is a band of laminate separated by a T-molding stripe, and reading content lives either directly on the laminate (white text) or on a material that the cabinet would really carry: a paper instruction sheet, a bezel-framed screen, a CRT showing phosphor text. Depth is real and tactile, built from soft shadows, inner shading and domed button caps. Motion is short and mechanical: a stepped power-on flicker on the marquee and a 90ms press on buttons.

**Key Characteristics:**
- Cobalt laminate cabinet on a dark navy room, edged by yellow T-molding stripes.
- Backlit yellow marquee with ink-dark Bungee lettering.
- Black bezel frames every screen and screenshot; nothing else is black.
- Five arcade button colors (red, yellow, green, blue, white) mark ordered steps and ranks, always in that order.
- Paper instruction sheets for explanatory content; CRT phosphor for the credits.
- Bungee for marquee and headings, Barlow Condensed uppercase for labels, Barlow for reading.

## Colors

A cabinet palette: saturated cobalt and warm arcade yellow, with black glass, paper and phosphor as the materials that hold content.

### Primary
- **Cobalt Laminate** (laminate): the cabinet side and the default band background. White text sits on it directly. A faint horizontal sheen gradient (light left, shaded right) is part of the material.
- **Deep Laminate** (laminate-deep): alternating bands, so neighboring sections read as separate panels.
- **Shaded Laminate** (laminate-shade): the footer, the lowest panel of the cabinet.
- **Control Deck Navy** (deck): the control panel under the screen, with a top-lit gradient and an inset shadow under its edge.

### Secondary
- **T-Molding Yellow** (tmold): the edge stripe on both sides of the cabinet and on top of every band, the deck and the footer. Also the focus ring, the selection highlight, the scrollbar thumb, the selected-thumbnail ring, game meta lines and the yellow button cap.
- **Marquee Yellow** (marquee) with **Marquee Hot Spot** (marquee-hot): the backlit marquee, as a radial glow from hot center to marquee yellow; also the pill Play buttons and the skip link.

### Tertiary: the arcade button set
- **Button Red** (btn-red), **T-Molding Yellow** (tmold, serving as the yellow cap), **Button Green** (btn-green), **Button Blue** (btn-blue), **Button White** (btn-white). Red is the primary action cap (Start). White is the secondary cap. In ordered lists the five appear in sequence: red, yellow, green, blue, white.

### Neutral
- **Room Navy** (room): the page ground outside the cabinet, theme color, scrollbar track.
- **Bezel Black** (bezel): bezels, screenshot frames, button housings, thumbnail backs, the marquee's bottom edge (10px).
- **Ink** (ink): text on yellow, paper and button caps. **Soft Ink** (ink-soft): asides on paper.
- **Instruction Paper** (paper) and **Paper Rule** (paper-line): sheet background and its dashed placeholder border.
- **White** (on-blue) and **Pale Cobalt** (on-blue-soft): text and secondary text on laminate.
- **Phosphor** (phosphor) and **Dim Phosphor** (phosphor-dim): text on the CRT credits screen.

### Named Rules
**The Black Glass Rule.** Bezel black appears only as a frame around a screen, a screenshot or a button housing. It is never a section background.

**The Five Caps Rule.** When items are numbered or ranked, they take the button colors in the fixed order red, yellow, green, blue, white, and the sequence repeats after five.

**The Edge Rule.** Every cabinet panel boundary is a T-molding stripe of the edge width. Panels are separated by molding, not by gaps or hairlines.

## Typography

**Display Font:** Bungee (with Barlow Condensed, sans-serif)
**Body Font:** Barlow (with system-ui, sans-serif)
**Label Font:** Barlow Condensed 600

**Character:** Bungee is the marquee lettering, loud and blocky, used only where a cabinet would print a title. Barlow Condensed in uppercase with wide tracking is the panel label stamped next to controls. Barlow is plain and readable for everything else. All three are self-hosted WOFF2.

### Hierarchy
- **Display** (Bungee 400, clamp 2.2rem to 4.6rem, 0.95): the marquee name only.
- **Headline** (Bungee 400, clamp 2rem to 4rem, 1): section headings on laminate. The control-panel offer uses Bungee at clamp 1.45rem to 2.45rem, 1.04, balanced wrap. Game names use Bungee at clamp 2rem to 3.3rem.
- **Title** (Barlow Condensed 600 uppercase, clamp 1.5rem to 2.1rem, 1.1, 0.03em): step headings on the sheet and credit names on the CRT.
- **Body** (Barlow 400, 1.0625rem, 1.55): reading text, 40 to 62ch measures.
- **Lede** (Barlow 400, clamp 1.05rem to 1.2rem, max 60ch, pale cobalt): the sentence under a section heading.
- **Label** (Barlow Condensed 600 uppercase, 1rem to 1.15rem, 0.06 to 0.1em tracking): nav, button captions, sheet heads, part names, game meta.

### Named Rules
**The Marquee Lettering Rule.** Bungee is for titles printed on the cabinet: the marquee, section headings, game names, button cap text, CRT headings and ranks. Never for running text.

**The Stamped Label Rule.** Every small label is Barlow Condensed 600, uppercase, tracked 0.06em or more.

## Layout

A single centered cabinet, max 1280px, with T-molding on both sides. Content inside bands is wrapped at 1120px. Horizontal gutter is the fluid gutter token; bands use generous vertical padding (band token). The first viewport stacks marquee, bezel screen (16:9, sized to fit the viewport height, capped at 1040px) and the control panel (text left, buttons right). Instruction-sheet steps alternate text and screenshot sides (0.85fr / 1.4fr); game rows alternate screen and text (1.55fr / 1fr). The credits are a two-column rank / credit table.

Breakpoints: at 860px every two-column grid collapses to one column, alternation stops, and the credit table narrows its rank column to 3.2rem with role names visually hidden. At 520px arcade buttons shrink (5.4rem and 4.2rem) and the models list goes to one column.

## Elevation & Depth

Depth is physical and soft. The cabinet casts a large ambient shadow into the room; bezels, sheets and screenshots lift off the laminate with soft drop shadows; the control deck is recessed with an inset top shadow. Button caps are domed: a radial gradient lighter at the top, inner shadow at the bottom, inner highlight at the top, sitting 4px proud of the black housing and pressing down on hover and active.

### Shadow Vocabulary
- **Cabinet** (`box-shadow: 0 0 0 1px #000, 0 30px 80px rgba(0,0,0,0.5)`): the cabinet in the room.
- **Bezel** (`box-shadow: inset 0 0 0 2px #23263a, 0 18px 40px rgba(0,0,0,0.55)`): every screen frame.
- **Sheet** (`box-shadow: 0 2px 0 rgba(255,255,255,0.3) inset, 0 20px 50px rgba(0,0,0,0.45)`): paper instruction and wiring sheets.
- **Shot** (`box-shadow: 0 14px 30px rgba(0,0,0,0.28)`): screenshots on paper.
- **Deck recess** (`box-shadow: inset 0 14px 22px -10px rgba(0,0,0,0.55)`): the control panel under the screen.
- **Cap dome** (`box-shadow: inset 0 -7px 10px rgba(0,0,0,0.38), inset 0 5px 8px rgba(255,255,255,0.45), 0 6px 7px rgba(0,0,0,0.55)`): arcade button caps at rest.

### Named Rules
**The Real Object Rule.** A shadow is allowed when the thing casting it would cast one on a real cabinet: a sheet, a screen, a button. Gradients are allowed as material: laminate sheen, marquee backlight, domed caps.

## Shapes

Mostly soft rectangles with circles for controls. Bezels and screens use fluid radii (10 to 22px outer, 6 to 12px inner). Paper sheets are 6px, screenshot frames 12px with 6px images. Arcade buttons, step dots and housings are perfect circles; the Play link is a full pill. Panel boundaries are straight T-molding stripes. Credits rows use dashed and dotted phosphor rules, as on a printed score table.

## Components

### Buttons
- **Arcade Start (primary):** a round red cap (6.4rem) in a black circular housing, Bungee cap text in ink, with a Barlow Condensed uppercase caption and a Barlow sub-caption below. Hover lowers the cap 2px; active presses it 1px below rest; 90ms `cubic-bezier(0.16, 1, 0.3, 1)`. Focus draws the T-molding ring around the housing.
- **Arcade secondary:** the same object at 4.6rem with a white cap and an inline SVG line icon.
- **Play pill:** marquee yellow, ink label text with a filled SVG play triangle, a soft bottom lip and drop shadow; lifts 1px on hover, presses 2px on active.

### Cards / Containers
- **Bezel screen:** black frame with the bezel shadow around a 16:9 (or source-ratio) screen; used for the explainer, game screenshots and the credits CRT.
- **Instruction sheet:** paper, ink text, 6px corners, sheet shadow, a head row ruled by a 3px ink line with a Bungee title and a label caption.
- **CRT:** near-black screen inside a bezel, phosphor text, Bungee yellow title, rank and credit grid with dashed row rules.

### Navigation
Centered in the marquee under the name: Barlow Condensed 600 uppercase links in ink, tracked 0.08em, with a 2px ink underline on hover. Wraps on small screens; there is no hamburger.

### Step dot (signature)
A 2.6rem domed button cap in the step's color with a 4px black ring and a Bungee numeral, placed before each step title.

### Screenshot thumbnails
Black-backed 16:9 buttons under a game screen at 70% opacity; the pressed one is full opacity with a 3px T-molding ring.

## Do's and Don'ts

### Do:
- **Do** separate every cabinet panel with a T-molding stripe at the edge width.
- **Do** put screens and screenshots inside a black bezel frame.
- **Do** color ordered items with the five caps in order: red, yellow, green, blue, white.
- **Do** use Bungee only for printed titles and Barlow for reading text.
- **Do** use the T-molding yellow 3px ring for every focus state.
- **Do** keep motion short and mechanical (90ms presses, a stepped power-on), and drop it under reduced motion.

### Don't:
- **Don't** use bezel black as a section background.
- **Don't** set running text in Bungee or in uppercase.
- **Don't** introduce colors outside the cabinet materials and the five caps.
- **Don't** apply these tokens to the studio app in `apps/studio`; it has its own look.
