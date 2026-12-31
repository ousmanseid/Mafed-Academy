# Speed and phone layout: before and after (30 December 2026)

**The newest results are in section 9.** Sections 1 to 8 describe the first pass, which is online.

Nothing here is committed, pushed or online. The real Mafed was not touched. All measurements were made on this
computer with production builds and the test copy (made-up people). No database migration and no new package was needed.

## 1. Speed before the work

Lighthouse 13, cache emptied before each run, middle result of 3 runs on phone. The original version was built again and
measured on the evening of 30 December, about half an hour after the new one, so both had the same quiet computer.

| Page | Phone | Desktop (measured earlier) | Largest content, phone | Downloaded, phone |
|---|---:|---:|---:|---:|
| Home | 67 | 92 | 5.7 s | 1363 KB |
| Apply | 58 | 91 | 5.7 s | 704 KB |
| Login | 85 | 100 | 4.3 s | 666 KB |
| Super Admin | 76 | 98 | 4.5 s | 671 KB |
| Director | 76 | 98 | 4.4 s | 676 KB |
| Registrar | 80 | 99 | 5.0 s | 743 KB |
| Finance | 79 | 97 | 5.3 s | 703 KB |
| Teacher | 82 | 99 | 4.8 s | 648 KB |
| Student | 63 | 82 | 4.8 s | 686 KB |
| Parent | 83 | 90 | 4.5 s | 673 KB |

Accessibility was 92-100, best practices 96-100, search engines (SEO) 100.

## 2. Layout problems before the work

180 pages were opened as every role, at 15 sizes: 320, 360, 375, 390, 414, 430, 600, 768, 820, 1024, 1280, 1440 and
1920 wide, plus two phones held sideways (740x360 and 844x390).

- 23 pages scrolled sideways, among them all 18 public pages at 320.
- At 320 the public menu button was partly outside the screen.
- Wide tables were cut off with no way to scroll to the rest.
- Filters and selects were squeezed until unreadable (down to 42 pixels).
- Many buttons were too small for a finger.
- 232 form fields had no name for screen readers; grey text was too pale in 173 files.
- Pop-up windows were not announced as windows and Escape did not close them.
- On tablets the arrows of the home picture covered the text.

## 3. Causes

1. **Pictures.** The server does not resize pictures, so phones received desktop-size files.
2. **Public pages were built in the browser** although most of their content never changes.
3. **Dashboards waited in a line:** code, then the sign-in check, then the figures.
4. **Every link downloaded its page at once,** while the open dashboard was still loading.
5. **Content jumped,** because boxes appeared one by one and pushed the rest down.
6. **Hidden parts were loaded for everyone:** Keleme's chat, all application steps, the graduates' portal.
7. **Fixed widths** in the header, tables and toolbars.

## 4. What was changed

| Area | Change | Main files in `apps/web` |
|---|---|---|
| Pictures | 23 pictures in ready-made WebP sizes, chosen by screen | `scripts/optimize-images.mjs`, `src/lib/image-loader.ts`, `public/images/opt/` |
| Fonts | Served by Mafed itself, only the needed weights | `src/app/fonts.ts` |
| Public pages | Built on the server; sections far below are laid out when needed | `src/app/(public)/`, `src/components/landing/` |
| Sign-in check | Starts with the page, together with the first figures. Nothing protected shows before the server has answered | `src/lib/early-read.ts`, `src/lib/auth-me.ts`, `src/app/(authenticated)/layout.tsx` |
| Links | Background downloads wait until the page is ready, and stay off in data-saving mode | `src/components/ui/link.tsx` |
| Dashboards | One steady placeholder instead of many jumps; double requests removed | `src/components/dashboards/parts.tsx` and the desks beside it |
| Code | Keleme's chat, application steps and graduates' portal load only when used | `keleme-launcher.tsx`, `admissions/apply/page.tsx`, `student/layout.tsx` |
| Background | Drawings appear when the browser is idle and respect "reduce motion" | `academic-background.tsx` |
| Lower part of heavy dashboards | Drawn a moment after the top | `src/components/dashboards/parts.tsx` (`SoonAfter`) |
| Pop-ups | Announced as windows; Escape closes, Tab stays inside | `src/lib/use-dialog-keys.ts` |
| Shared rules | Windows scroll on small screens, finger-size buttons, selects never wider than the screen | `src/app/globals.css` |

No slow database query was found behind these pages, so no query or rule was changed.

## 5. Layout by part

- **Public site:** header, menu, home picture, footer, newsletter, campus map, application form, sign-in.
- **Every role:** menu as a drawer on phones and tablets with working open, close and Escape; toolbars and tabs wrap or
  scroll; wide tables scroll inside their own box; filters keep a readable width.
- **Registrar:** results, transcripts, transfers, schools, sections, progression, former students.
- **Finance:** tariffs, invoices, ledgers, refunds, reports.
- **Super Admin and office:** SMS, e-mails, timetables, audit log.
- **Teachers and heads:** attendance, department filters, submissions.
- **Students and parents:** notifications, fees, results, the parents' Keleme page.

## 6. Speed after the work

| Page | Phone before | Phone after | Largest content, phone after | Blocking time before / after | Desktop before | Desktop after |
|---|---:|---:|---:|---|---:|---:|
| Home | 67 | **90** | 2.4 s | 474 / 333 ms | 92 | **100** |
| Apply | 58 | **92** | 3.4 s | 16 / 73 ms | 91 | **99** |
| Login | 85 | **100** | 0.9 s | 93 / 37 ms | 100 | **100** |
| Contact | 100 | **99** | 0.9 s | 83 / 119 ms | | **100** |
| Gallery | 95 | **98** | 2.3 s | 127 / 24 ms | | **100** |
| News | 100 | **100** | 0.9 s | 51 / 27 ms | | **100** |
| Super Admin | 76 | **86** | 3.5 s | 360 / 257 ms | 98 | **100** |
| Director | 76 | **89** | 3.5 s | 365 / 158 ms | 98 | **100** |
| Registrar | 80 | **88** | 3.8 s | 154 / 127 ms | 99 | **100** |
| Finance | 79 | **90** | 3.4 s | 120 / 140 ms | 97 | **100** |
| Teacher | 82 | **92** | 3.3 s | 91 / 73 ms | 99 | **100** |
| Student | 63 | **88** | 3.5 s | 460 / 184 ms | 82 | **100** |
| Parent | 83 | **91** | 3.4 s | 127 / 77 ms | 90 | **99-100** |

Accessibility, best practices and SEO: **100 on all 13 pages, phone and desktop.** Downloads on phone fell from 1363 to
452 KB (home) and from 640-750 to 270-370 KB (dashboards). Content jumps: at most 0.05 (limit 0.1); before, Apply had
0.51 and Student 0.17.

**How to read these numbers**

- A single run can differ by a few points. 89 and 90 are practically the same result.
- Phone scores depend on how busy the measuring computer is. On the same day, while it was busy, the new version scored
  71-89 and the original 42-92.
- Desktop after is one run per page; earlier desktop runs of the new version gave 99-100 as well.
- The test copy shows a yellow "TEST COPY" bar that the real site does not have. Lighthouse took that bar for the main
  content and gave false scores of up to 100. Those results were thrown away; all numbers here are without the bar.
- After these runs only keyboard access to some tables and one heading were changed.
- A last change (drawing the lower part of heavy dashboards a moment later) made no clear difference: Student 83 to 88,
  Super Admin 88 to 86, Finance 89 to 90, Director 90 to 89.

## 7. Checks

- 549 automatic web tests pass; no type errors. New tests cover early reading, pop-up keys and the placeholders.
- 180 pages at 15 sizes: none scrolls sideways. The 90 pages of the most changed parts were checked once more on the
  final build.
- 180 pages checked for accessibility on the final build: nothing found except the test bar itself. Headings no longer
  skip levels, and about 95 scrolling tables can be scrolled with the keyboard.
- 15 pop-ups opened on a 360-pixel phone: all fit and all close with Escape. The others need special data to open; they
  use the same shared rules but were not opened one by one.

## 8. What is not reached, and why

- **Phone 90 is reached on 9 of 13 pages.** Super Admin (86), Registrar (88), Student (88) and Director (89) are just below.
- **Largest content on phone is still 3.3-3.8 s on dashboards and on Apply (goal 2.5 s).** A dashboard can show nothing
  personal until its code has arrived and the server has confirmed the sign-in. The next real step is building the
  dashboards on the server after checking the sign-in there. That changes how every dashboard gets its data, so it should
  be its own task.
- **Blocking time** is under 200 ms on 11 of 13 pages; Home (333 ms) and Super Admin (257 ms) are above.
- **INP** (reaction to a touch) needs real visitors or a scripted session. It was not measured.
- **The live site was not measured again,** because nothing is online yet. Its distance and network also count.
- ESLint is not set up in this project, so there is no code-style result.

## 9. Second pass for phones (late evening, 30 December, not online yet)

**Faster start**

- The server now sends the 14 role home pages already filled in: greeting, menu, and for the Super Admin, Director,
  Registrar, Finance, Teacher, Student and Parent also the first figures. The server reads them with the visitor's own
  sign-in, so nobody can receive more than before. If a reading is slow or refused, the page loads as it did before.
- The lower six parts of the public home page start working only when a visitor comes near them.
- Super Admin asks for 50 accounts first instead of 200; "Show more" brings the rest.
- Inter and Plus Jakarta Sans no longer replace the first letters after the page is shown. On a slow first visit the page
  keeps a look-alike system letter; later pages show the school's letters.

**Easier on a phone**

- Tables with 4 to 14 columns become one card per row below 640 pixels, with the column name beside every value and all
  buttons kept. Timetables and wide registers stay tables that scroll sideways.
- Finance, Director fee and attendance pages no longer lose space to a double margin.

**Phone speed** (Lighthouse, laptop on the charger; two values = two runs)

| Page | First pass | Now | Main content | Blocking time |
|---|---|---|---|---|
| Home | 90 | 98 / 93 | 2.4-2.5 s | 49-255 ms |
| Apply | 92 | 92 / 91 | 3.3-3.4 s | 66-114 ms |
| Login | 100 | 100 / 100 | 0.9 s | 35-38 ms |
| Super Admin | 86 | 96 / 97 | 0.9-1.0 s | 205-230 ms |
| Director | 89 | 98 / 96 | 0.9 s | 152-220 ms |
| Registrar | 88 | 99 | 1.1 s | 99 ms |
| Finance | 90 | 99 | 0.9 s | 113 ms |
| Teacher | 92 | 99 | 1.0 s | 119 ms |
| Student | 88 | 99 | 0.9 s | 133 ms |
| Parent | 91 | 98 / 99 | 0.9 s | 132-181 ms |

Desktop: 100 on all seven pages measured (Home, Apply, Login, Super Admin, Registrar, Finance, Student).
On battery the same pages scored only 77-84, because Windows slows the processor. Always measure on the charger.

**Checks:** 559 web tests passed (two ran out of time while the laptop was overloaded and passed when run again); no type
errors; 180 pages at 15 sizes, none scrolls sideways; 180 pages checked for accessibility at phone width, nothing found.
The layout check ran on the build just before the last change (attendance buttons aligned left on phones).

**Not reached**

- Apply shows its main content after 3.3 s (goal 2.5 s).
- Super Admin is slightly above 200 ms blocking time; Home and Director were in one of two runs.
- Login has 96 in best practices: on a very first visit one speed report is refused and then repeated successfully.
- Reaction to a touch (INP) is not measured. The live site's distance and network are not part of these numbers.

## 10. Lighter home page (2026-12-31, not online yet)

- **Cause of rare low phone scores on the live home page (82 to 84):** two different things. Files that stalled on the way from India, and one long text layout (about 0.3 s, up to 0.6 s) on the phone.
- **Server:** the network method BBR is on since 2026-12-31. Eight live phone runs each: 92 to 99 before, 97 to 99 with one 83 after.
- **Text styles:** the home page used 48 combinations of typeface, size, thickness and spacing; now 27. Each new size or thickness makes the browser prepare the letters again. 10, 11 and 13 px became 12 px, near-identical thicknesses and two serif sizes were merged.
- **Measured, 26 runs each in turns, processor at quarter speed, page without scripts:** blocking work 741 and 770 ms before, 598 and 608 ms after. A normal Lighthouse run on this PC gives 97 for both.
- **Tried and not used:** styles inside the page (appears earlier, but scores 87 to 97), drawing lower sections in steps, shorter font lists.
- **Repaired:** since the speed pass of 2026-12-30 the headline of the home page switched without being typed. It is typed again; test/hero-headline.spec.tsx watches this.
- **Checks:** types clean, 560 website tests passed, 4 public pages at 13 widths without sideways scrolling.
