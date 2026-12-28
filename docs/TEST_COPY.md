# Mafed test copy

A second Mafed on this computer for trying things out. It has its own database, its own files and made-up people.
It cannot open the real database. SMS, email, online payment (Chapa) and Keleme are off in it.

| | Address | Data |
|---|---|---|
| Real Mafed | http://localhost:3000 | Real students. Do not test here. |
| **Test copy** | **http://127.0.0.1:3100** | Made-up people, with a yellow "TEST COPY" bar on every page |

Always open the test copy with `127.0.0.1`. That keeps its sign-ins apart from the real Mafed's.

## Start, stop, begin again

Docker Desktop must be open. In the project folder:

- Start: `node scripts/test-copy.mjs`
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

Attendance cannot be saved for a future date, in the test copy too.
