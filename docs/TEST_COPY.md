# Mafed test copy

A second Mafed on this computer for trying things out. It has its own database, its own files and made-up people.
It cannot open the real database. SMS, email and Keleme are off in it. Online payment is off too, unless you start it with
`chapa` (below).

| | Address | Data |
|---|---|---|
| Real Mafed | https://20.219.8.171 | Real students. Do not test here. |
| **Test copy** | **http://127.0.0.1:3100** | Made-up people, with a yellow "TEST COPY" bar on every page |

Always open the test copy with `127.0.0.1`. That keeps its sign-ins apart from the real Mafed's.

## Start, stop, begin again

Docker Desktop must be open. In the project folder:

- Start: `node scripts/test-copy.mjs`
- Start with online payment in Chapa's test mode: `node scripts/test-copy.mjs chapa`
- Stop: press Ctrl+C in its terminal
- Begin again (stop it first): `node scripts/test-copy.mjs reset`. This throws away only the test copy's data.
- After the program code changed (stop it first): `node scripts/test-copy.mjs build`

## Sign-ins

Everyone has the password `MafedTest2026!`. It works only in the test copy.

| Person | Username |
|---|---|
| Super Admin | `test.admin` |
| School Director | `test.director` |
| Registrar | `test.registrar` |
| Accountant | `test.accountant` |
| Administrator | `test.office` |
| Admission Officer | `test.admission` |
| HR Officer | `test.hr` |
| IT Support | `test.it` |
| School Board | `test.board` |
| Mathematics teacher | `test.teacher.math` |
| Physics teacher | `test.teacher.physics` |
| Head of Mathematics | `test.head.math` |
| Head of Natural Sciences | `test.head.science` |
| Head of Grade 9 | `test.head.grade9` |
| Head of Grade 10 | `test.head.grade10` |
| Grade 9 students, no marks yet | `test.grade9.1`, `test.grade9.2`, `test.grade9.3` |
| Grade 10 students who passed | `test.grade10.pass1`, `test.grade10.pass2`, `test.grade10.pass3` |
| Grade 10 students who failed | `test.grade10.fail1` (Mathematics), `test.grade10.fail2` (overall average) |
| Parent of `test.grade10.pass1` | `test.parent` |

## What is ready

- 2026/2027 is the current year, with both semesters. No other year exists.
- Grade 10 has finished: both semesters are published, so you can try promotion at once.
- Grade 9 has two courses, Mathematics and Physics, and is open for marks, so entering a whole year stays short.

## Test A: move Grade 10 to the next year

1. Registrar: Dashboard, **School Academic Structure**, create the academic year 2027/2028. First try a past year and a distant one; both are refused.
2. Registrar: add the Grade 10 and Grade 11 sections and the courses for 2027/2028. Grade 11 needs one section for each stream.
3. Students `test.grade10.pass1`, `pass2` and `pass3`: sign in and choose a stream.
4. Registrar: **Promotion and Re-registration**, promote the students who passed, and register the others to repeat Grade 10.
5. Registrar: press **Set Current** on 2027/2028.
6. Student: sign in again. The new grade shows, and the old results are still there.

## Test B: marks from the teacher to the results

1. Teachers: enter and submit the Grade 9 marks for both semesters.
2. Heads of Mathematics and Natural Sciences: approve them.
3. Head of Grade 9: approve them.
4. Registrar: **Mark Submission**, publish the results. A few seconds later Mafed shows who passed and who failed.

## Test C: online payment with Chapa's test mode

Start it with `node scripts/test-copy.mjs chapa`. It needs the internet and the Chapa **test** key in `apps/api/.env`; any
other key is refused. No real money moves. The first time, every student gets a bill: enrollment 500 ETB and ten school
fees of 1,000 ETB.

1. Sign in as `test.parent` or a student and open the payments page.
2. Press **Pay now**, choose what to pay, and press **Pay with Chapa**. Chapa's page opens and says **Test Mode**.
3. Enter Chapa's test number `0900123456` and press **Pay using Test Mode**. Never use a real number or card. Chapa shows a
   test receipt.
4. Go back to the Mafed tab yourself: Chapa can return people only to an https address. The payment shows as paid with a
   Mafed receipt, at the latest after a few minutes.
5. Sign in as `test.accountant` to see the same payment on the Finance pages.

"The merchant must rotate the secret API key" or "Invalid secret key": make new keys in the Chapa dashboard (Test mode,
Settings, API) and put the new private key into `CHAPA_SECRET_KEY` in `apps/api/.env`. Then start the test copy again.

Do not put these keys on the real server: a pretend payment there would mark a real fee as paid.

Attendance cannot be saved for a future date, in the test copy too.
