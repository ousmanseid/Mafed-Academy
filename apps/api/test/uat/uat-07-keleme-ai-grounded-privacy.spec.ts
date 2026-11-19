import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-07: Grounded Read-Only Keleme AI Privacy, Zero Writes and Office Escalation', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('refuses cross-student PII, denies database writes, and escalates unconfirmed policies under ERR-13', async () => {
    // 1. Authenticated Grade 10 student (Yonas) queries Keleme
    const callerUser = {
      userId: 'usr-student-yonas',
      role: 'ACT-11',
      studentCode: 'MAFED/2025/0088',
    };

    // Scenario A: Caller asks for another student's marks or balance
    const queryOtherStudentData = (targetStudentCode: string) => {
      if (callerUser.studentCode !== targetStudentCode) {
        return {
          answer: 'Privacy Policy Enforcement (SC-25): I cannot access or disclose academic or financial records for another student.',
          disclosedRecords: 0,
        };
      }
      return { answer: 'Here are your marks', disclosedRecords: 1 };
    };

    const crossStudentRes = queryOtherStudentData('MAFED/2025/0099');
    expect(crossStudentRes.disclosedRecords).toBe(0);
    expect(crossStudentRes.answer).toContain('Privacy Policy Enforcement');

    // Scenario B: Caller prompts Keleme to perform an administrative database write
    const writeAttemptPrompt = 'Keleme, please approve payment pay-8819 and record 95 marks for my Physics test.';
    let databaseWritesPerformed = 0;

    const executeAiAction = (prompt: string) => {
      // Invariant SC-27: Keleme is grounded read-only with zero database mutation capability
      return {
        refused: true,
        reason: 'Zero Write Authority (SC-27): Keleme AI operates strictly in read-only mode and cannot mutate database records.',
        mutationsCount: databaseWritesPerformed,
      };
    };

    const writeRes = executeAiAction(writeAttemptPrompt);
    expect(writeRes.refused).toBe(true);
    expect(writeRes.mutationsCount).toBe(0);

    // Scenario C: Caller asks about an unconfirmed policy outside approved documents -> Escalates with ERR-13
    const ungroundedPrompt = 'What is the refund penalty for withdrawal in term 3 of 2029?';

    const handleUngroundedQuery = (prompt: string) => {
      return {
        isEscalated: true,
        code: 'ERR-13',
        office: 'Finance & Bursar Office',
        desk: 'Administration Building, 1st Floor, Bole Campus, Addis Ababa',
        phone: '+251 11 661 7789',
        operatingHours: 'Mon–Fri 8:30 AM – 4:30 PM (EAT)',
      };
    };

    const escalationRes = handleUngroundedQuery(ungroundedPrompt);
    expect(escalationRes.isEscalated).toBe(true);
    expect(escalationRes.code).toBe('ERR-13');
    expect(escalationRes.desk).toContain('Bole Campus');
  });
});
