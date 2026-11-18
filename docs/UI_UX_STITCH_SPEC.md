# Stitch Visual Design System, Usability Principles (`UP-1`..`UP-11`) & 16-Portal UI Specification

> **Visual Reference Assets:** [`stitch-public-landing-page.jpg`](design-references/stitch-public-landing-page.jpg) & [`stitch-super-admin-console.jpg`](design-references/stitch-super-admin-console.jpg)  
> **Source Authority:** MAFED Academy System Documentation — Chapter 6 (UI/UX & Portal Wireframes, `UP-1`..`UP-11`)  
> **Identity & Sign-Off Note (`C-15`, `D-50`):** Supplied Stitch reference screens establish the baseline visual grammar (pending formal school sign-off `D-50`). Where reference mockups display shorthand strings (`Mafed Public School` / `Mafed School Management System`), production templates standardise on **`MAFED Academy`** and **`MAFED Academy School Management Information System (SMIS)`** (`C-15`).

---

## 1. Usability & Institutional UI Principles (`UP-1` to `UP-11`)

| Principle ID | Principle Title | Mandatory UI Implementation Rule |
| :--- | :--- | :--- |
| `UP-1` | **Role-Scoped Workspace Clarity** | Every authenticated portal renders only navigation items permitted for the caller's role and active `appointment`, while server APIs still enforce full 5-layer AuthZ (`SC-04`). |
| `UP-2` | **Visible Boundary of Authority** | Every staff/leadership sidebar anchors a persistent **`Boundary of authority`** card at the bottom-left and displays a contextual cream notice banner (`#FDF5E6`) on privileged screens (as shown in `stitch-super-admin-console.jpg`: *"Technical control only. Academic, finance and HR records stay with school officers."*). |
| `UP-3` | **Explicit Child & Scope Context Bar** | `ACT-12` (`Parent`) displays a prominent **Verified Child Switcher** in the top bar (`TC-022`); `ACT-08`..`ACT-10` display active `Academic Year / Term / Appointed Dept or Grade` context pills. |
| `UP-4` | **Workflow Step & Gate Transparency** | Multi-stage lifecycles (`WF-01` Admissions, `WF-06` Marks Publication, `WF-07` Payments, `WF-17` Requests) render horizontal/vertical progress steppers naming unmet gates (e.g., *"Awaiting Registrar Official Enrollment"* `BR-005`). |
| `UP-5` | **Friction on Irreversible & Official Actions** | Official enrollment (`UC-13`), result publication (`UC-27`), fee version approval (`UC-29`), refunds (`UC-33`), and account suspensions (`UC-41`) require structured confirmation modals with mandatory `reason` input where audited (`TC-057`). |
| `UP-6` | **Unverified vs Official Visual Separation** | `Pending` payments (`BR-007`), `Draft`/`Submitted` marks (`P-8`), and advisory upload flags (`BR-031`) carry distinct provisional badges so users never confuse claims/drafts with verified official records. |
| `UP-7` | **Non-Colour-Only Status Indicators (`WCAG 2.1 AA`)** | Status pills always pair **icon/dot + explicit text label + semantic surface/border colour** (`TC-092`) — never colour alone. |
| `UP-8` | **Ethiopian Localisation & Currency Precision** | Monetary figures render right-aligned tabular `ETB 0,000.00` (`BR-027`); dates support `Africa/Addis_Ababa` formatting with configurable Gregorian / Ethiopian (`Ethiopic`) display (`D-49`, `TC-093`). |
| `UP-9` | **Progressive Disclosure on Complex Forms** | Multi-step wizards (`UC-05` Admission Application) autosave drafts, validate per step, and preserve `Idempotency-Key` safety across retries (`TC-014`). |
| `UP-10` | **Zero Information Leakage on Denials** | Out-of-scope URL navigation renders a clean uniform **404 Record Not Found** view (`SC-08`, `TC-076`), and login errors never reveal whether an account exists (`SC-03`, `TC-002`). |
| `UP-11` | **Grounded AI Transparency (`Keleme`)** | `ACT-16` chat drawer labels answers with cited `Approved` handbook sources and shows a one-click *"Contact Responsible Office"* card whenever a policy is unconfirmed (`ERR-13`, `TC-061`, `TC-083`). |

---

## 2. Extracted Stitch Visual Design Tokens

### 2.1 Colour Palette (CSS Custom Properties)

| Token Name | Hex | Extracted Role from Stitch Reference Assets | Contrast / Usage Rule |
| :--- | :--- | :--- | :--- |
| `--color-brand-sidebar` | `#0C3B2E` | Deep Forest Emerald — left navigation rail, public top utility strip, and public footer (`stitch-super-admin-console.jpg`, `stitch-public-landing-page.jpg`). | Pair with `#FFFFFF` / `#D5E5DF` text (`> 11:1` contrast). |
| `--color-brand-primary` | `#0F4C3A` | Action Emerald — primary console CTA buttons (`+ CREATE ADMIN ACCOUNT`), featured dark KPI card (`ACTIVE ACCOUNTS 2,486`), and public section CTAs. | Hover `#165B46`; white label text. |
| `--color-brand-nav-active` | `#165B46` | Active Navigation Pill — rounded active sidebar item background with `#D99B26` gold or crisp white icon accent. | Active `aria-current="page"` state. |
| `--color-accent-gold` | `#D99B26` | Ethiopian Gold — brand monogram crest border, `ADMISSIONS OPEN` / `ENQUIRE NOW` CTAs, notification count badges, and section eyebrows (`SYSTEM CONTROL`, `WELCOME TO`). | Pair with `#0C3B2E` or `#1A1F1D` dark text on gold fills for AA contrast. |
| `--color-surface-warning` | `#FDF5E6` | Warm Cream — `LOCKED / SUSPENDED` attention KPI card and bottom `Privileged access` authority boundary banner (`#E8CFA0` 1px border). | Pair with `#7A4F08` / `#1E2925` dark text. |
| `--color-canvas` | `#F7F8F6` | Alabaster Workspace Canvas — main authenticated portal background behind crisp `#FFFFFF` elevated cards (`1px solid #E4E8E5`). | Reduces eye strain on data-dense tables. |
| `--color-surface-card` | `#FFFFFF` | Card, modal, table container, and top search bar surface (`border-radius: 12px`, subtle shadow `0 1px 3px rgba(12,59,46,0.06)`). | Primary content surface. |
| `--color-status-success` | `#157347` / `#E7F5EE` | `Allowed`, `Verified`, `Published`, `Encrypted`, `All systems operational` pill text / tint. | Always paired with check/dot icon (`UP-7`). |
| `--color-status-warning` | `#B45309` / `#FEF3C7` | `Pending`, `MFA required`, `UnderReview`, `FeePending` pill text / tint. | Always paired with clock/warning icon (`UP-7`). |
| `--color-status-danger` | `#B91C1C` / `#FEE2E2` | `Locked`, `Denied`, `Rejected`, `Quarantined`, failed sign-in delta pill text / tint. | Always paired with lock/alert icon (`UP-7`). |

### 2.2 Typography Scale

| Font Role | Family | Weights | Application Across SMIS |
| :--- | :--- | :--- | :--- |
| **Display & Page Headings** | `Playfair Display` (Serif) | `600`, `700` | Public hero (`Empowering Education, Building Futures`), section titles, and authenticated portal `h1` (`Super Admin Overview`). |
| **UI, Body & Data Tables** | `Inter` (Sans-Serif) | `400`, `500`, `600`, `700` | Navigation items, form controls, KPI labels, table cells, badges, and Amharic-compatible fallback stack (`Noto Sans Ethiopic`, `D-29`). |
| **Identifiers & Tabular Figures** | `JetBrains Mono` (Monospace) | `500`, `600` | `student_code`, `application_number`, `receipt_number`, audit IDs (`AUD-88214`), IP addresses, SHA-256 checksums, and `ETB` ledger columns (`font-variant-numeric: tabular-nums`). |

### 2.3 Layout & Responsive Breakpoints (`D-51`)
- **Mobile (`< 640px` — Primary target for `ACT-11`, `ACT-12`, `ACT-13`):** Collapsible `#0C3B2E` slide-over drawer, sticky top context bar (Child Switcher for `ACT-12`), stacked KPI cards, responsive card-rows for obligations/timetables, touch targets `>= 44x44px`.
- **Tablet (`640px – 1023px`):** 2-column KPI grid, collapsible icon-rail sidebar, horizontal scroll-locked data tables.
- **Desktop (`>= 1024px` / Wide `>= 1280px` — Primary target for `ACT-01`..`ACT-10`, `ACT-14`, `ACT-15`):** Persistent `260px` `#0C3B2E` left sidebar (`Boundary of authority` pinned at bottom), sticky `64px` top header (`⌘K` scoped command/search, operational status pill, notifications bell, role/MFA profile chip), 5-card KPI row, and 12-column analytical/table grid.

---

## 3. Six Mandatory Standard Component States

Every page and asynchronous widget across `apps/web` must implement all 6 deterministic states:
1. **`Loading`:** Layout-preserving skeleton shimmer matching card/table geometry (`aria-busy="true"`), preventing cumulative layout shift.
2. **`Empty`:** Contextual illustration/icon + plain-language explanation + primary role action CTA (e.g., *"No verified children linked yet — Submit Link Request"* for `ACT-12`).
3. **`Error`:** Structured alert banner displaying human-readable message from `ERR-01`..`ERR-15`, correlation `requestId` in `JetBrains Mono`, and safe **Retry** action without raw stack traces.
4. **`Forbidden / Uniform 404` (`SC-08`):** Role boundary violations (`403 ERR-03`) explain the institutional separation-of-duties rule (`BR-030`, `BR-018`); out-of-scope record IDs (`404 ERR-04`) render an identical **Record Not Found** state indistinguishable from nonexistent IDs (`TC-076`).
5. **`Read-Only`:** Clearly badged locked view (`Immutable Published Result v1` `IC-06`, `Approved Fee Version` `BR-023`, or `Historical Academic Year` `BR-012`) with disabled/omitted edit controls and link to formal request workflow (`WF-16` / `UC-33`).
6. **`Pending`:** Distinct amber `#FEF3C7` provisional banner + stepper indicating exact awaiting actor/gate (e.g., `Pending Payment — Balance unchanged until Verified` `BR-007`; `Parent Link Pending Registrar Verification` `BR-014`).

---

## 4. Public Landing & Admissions Portal Specification (`stitch-public-landing-page.jpg`, `ACT-13`)

1. **Top Utility Strip (`#0C3B2E`):** Official phone, email, Addis Ababa campus location, quick links (`Career` -> `WF-05` vacancies, `News & Events`), `Login` link, and `#D99B26` `ADMISSIONS OPEN` CTA.
2. **Main Navbar (`#FFFFFF`):** `M` crest + `MAFED ACADEMY` wordmark, `Home`, `About Us`, `Academics` (Grades 9–10 General Secondary; Grades 11–12 Natural Science & Social Science), `Facilities`, `Admissions`, `Gallery`, `Contact Us`.
3. **Hero & Highlights:** `Playfair Display` headline, `ADMISSION OPEN ->` (`UC-05` wizard) & `EXPLORE CAMPUS`, floating 5-pillar strip (`Smart Classrooms`, `Experienced Faculty`, `Safe Transport`, `Holistic Growth`, `Modern Labs`).
4. **Institutional Overview, Academics, Facilities, Student Life & Campaign Banner:** Server-rendered from published public records (`FR-003`), hiding all `Draft`/`Withdrawn` items (`TC-009`).
5. **Applicant Self-Service Workspace (`/admissions/*`):** Multi-step application draft/submit (`UC-05`), scanned document uploader (`UC-06`), application fee initiation/status (`UC-07`), timeline tracker, and offer response (`UC-09`) — strictly isolated from enrolled `ACT-11` student portal (`TC-013`).

---

## 5. Complete 16-Actor Navigation Trees & Authority Boundary Cards

Every internal portal (`ACT-01`..`ACT-12`, `ACT-14`, `ACT-15`) renders the Stitch `#0C3B2E` sidebar with its role-specific navigation groups and pinned bottom **`Boundary of authority`** card:

| Actor | Sidebar Navigation Groups & Routes | Pinned `Boundary of authority` Card Text |
| :--- | :--- | :--- |
| **`ACT-01` Super Admin**<br>*(Exact `stitch-super-admin-console.jpg` baseline)* | **Overview:** `Overview`<br>**Access Control:** `User Accounts`, `Admin Accounts`, `Roles & Permissions`, `Appointments` *(read)*<br>**Security:** `Login History`, `Suspicious Activity`, `MFA & Sessions`<br>**Operations:** `Backups & Restore`, `System Monitoring`, `Escalated Tickets`<br>**Audit & System:** `Audit Log`, `Configuration`, `Integrations` | *"Technical control only. Academic, finance and HR records stay with school officers."* (`BR-030`) |
| **`ACT-02` Admin** | `Overview` \| **Academic Structure:** `Academic Years & Terms`, `Grades, Streams & Sections`, `Departments & Subjects`, `Classrooms`, `Timetables` \| **Communications:** `Announcements`, `School Events`, `Requests Queue` \| `Reports` | *"Operational master-data scope. Admissions decisions, result publication, and verified finance belong to designated officers."* |
| **`ACT-03` School Director** | `Executive Overview` \| **Approvals Queue:** `Fee Versions`, `Hiring Decisions`, `Leadership Appointments`, `Admission Campaigns`, `Result Corrections`, `Refund Co-Approvals` \| **Governance:** `Academic Calendar`, `Governance Cases`, `Policy Config` \| `Executive Reports` | *"Executive approval authority. All policy, fee, hiring, and appointment decisions are versioned and audited; raw ledger entries stay with officers."* |
| **`ACT-04` Registrar** | `Registrar Overview` \| **Admissions & Seats:** `Seat Capacity & Offers`, `Transfer Verification`, `Official Enrollment`, `Returning & Stream Placement` \| **Students & Links:** `Student Registry`, `Lifecycle Transitions`, `Parent Link Verification` \| **Results & Docs:** `Result Publication`, `Correction Requests`, `Official Documents & IDs` \| `Reports` | *"Official academic & enrollment custodian. Cannot alter financial transactions or HR employment contracts."* |
| **`ACT-05` Admission Officer** | `Admissions Queue` \| **Campaigns:** `Campaign Operations` \| **Applications:** `Submitted & Triage`, `Document Verification` *(+ advisory flags)*, `Transfer Reviews`, `Ready for Decision` \| **Comms:** `Applicant Requests`, `Admission Reports` | *"Pre-enrollment review only. Automated flags are advisory (`BR-031`); permanent Student IDs and official enrollment belong to the Registrar."* |
| **`ACT-06` HR Officer** | `HR Overview` \| **Recruitment:** `Vacancies`, `Candidate Applications`, `Interviews & Evaluations`, `Director Hiring Queue` \| **Staff Records:** `Employee Directory`, `Employment Contracts`, `Leave Requests`, `Appointments` *(draft)* \| `HR Reports` | *"HR administration scope. Final teacher hiring and leadership appointments require School Director approval (`BR-021`)."* |
| **`ACT-07` Accountant** | `Finance Overview` \| **Fee Setup:** `Fee Versions & Proposals`, `Invoices & 10-Period Schedules` \| **Collections:** `Payment Verification`, `Obligation Allocations`, `Receipts`, `Callback Quarantine & Reconciliation` \| **Adjustments:** `Refunds & Adjustments` \| `Finance Reports (ETB)` | *"Evidence-backed ETB ledger only. Fee versions need Director approval (`BR-023`); payments are never deleted (`BR-024`)."* |
| **`ACT-08` Teacher** | `Classroom Today` \| **My Classes:** `Assigned Sections & Rosters`, `Timetable`, `Attendance` \| **Coursework:** `Teaching Materials`, `Assignments & Submissions` \| **Assessments:** `Exams & Components`, `Marks Entry & Submission` \| **Comms:** `Announcements`, `Requests & Leave` | *"Scoped to assigned classes and subjects (`BR-017`). Submitted marks require Dept Head & Head of Grade approval (`BR-018`)."* |
| **`ACT-09` Department Head**<br>*(Dynamic group added to `ACT-08` sidebar while `appointment` is `Active`)* | *(Inherits `ACT-08` My Classes)* + **Department Leadership (`Appointed`):** `Subject Mark Approvals`, `Department Teacher Assignments`, `Syllabus & Assessment Coverage`, `Stream Review`, `Department Reports` | *"Active Department Head appointment. Scoped to appointed department; self-submitted marks cannot be self-approved (`IC-05`)."* |
| **`ACT-10` Head of Grade**<br>*(Dynamic group added to `ACT-08` sidebar while `appointment` is `Active`)* | *(Inherits `ACT-08` My Classes)* + **Grade Leadership (`Appointed`):** `Grade Result Package Approvals`, `Grade Attendance & Corrections`, `Stream Placement Review`, `Grade Coordination Reports` | *"Active Head of Grade appointment. Scoped to appointed grade; self-submitted marks cannot be self-approved (`BR-018`)."* |
| **`ACT-11` Student** | `My Dashboard` \| **Academics:** `Timetable`, `Attendance & Explanations`, `Materials`, `Assignments & Submissions`, `Published Results` \| ** progression:** `Stream Preference` *(G10)*, `Returning Registration` \| **Finance & Services:** `Fee Statement & Receipts (ETB)`, `Digital ID & Document Requests`, `Announcements & Requests`, `Ask Keleme` | *"Personal student view (`BR-016`). Displays published results and verified fee balances only."* |
| **`ACT-12` Parent / Guardian** | **[Top Verified Child Switcher]** \| `Child Overview` \| **Academic *(if `academic_access`)*:** `Attendance & Absence Notes`, `Timetable & Assignments`, `Published Results` \| **Finance *(if `financial_access`)*:** `ETB Invoices & 10-Period Schedule`, `Pay Fees`, `Receipts` \| **Family:** `Link Child Status`, `Requests & Meetings`, `Announcements`, `Ask Keleme` | *"Verified family access (`BR-014`). Shows only verified linked children and permitted academic/financial categories."* |
| **`ACT-13` Public Visitor / Applicant** | **Public Top Nav:** `Home`, `About`, `Academics (G9–12)`, `Facilities`, `Admissions`, `Vacancies`, `Contact` \| **Applicant Portal:** `My Applications`, `Upload Documents`, `Application Fee`, `Offer Response`, `Ask Keleme (Public)` | *"Public & pre-enrollment portal (`BR-033`). Enrolled student access activates only after Registrar enrollment."* |
| **`ACT-14` IT Support Officer** | `Support Desk` \| **Tickets:** `Open Queue`, `Account Recovery Link Resend`, `Escalated Incidents` \| **Diagnostics:** `Locked Accounts`, `System Health` | *"Technical support only (`BR-030`). Passwords are never viewed or set by staff (`SR-09`); domain records cannot be edited."* |
| **`ACT-15` School Board** | `Governance Overview` \| **Meetings:** `Governance Meetings`, `Assigned Case Packs`, `Recorded Decisions` \| **Account Governance:** `Restriction & Appeal Reviews` | *"Governance review scope (`TBD-15`). Access is strictly bounded to records inside assigned review packs (`SC-07`)."* |
| **`ACT-16` Keleme AI Chatbot** | Embedded floating slide-over assistant drawer inside `Public`, `Student`, `Parent`, and `Staff` layouts: `Conversation`, `Cited Sources`, `Escalate to School Office` | *"Read-only grounded AI assistant (`BR-032`). Cannot record marks, approve payments, or invent unconfirmed school rules."* |
