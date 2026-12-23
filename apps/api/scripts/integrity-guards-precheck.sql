-- Rows that already break a guard restored by migration 20261223000052_restore_integrity_guards. Reads only.
-- blocks_migration = true: fix these rows first, or the migration stops without changing anything.
-- blocks_migration = false: the migration succeeds, but later changes to these rows can be refused.
SELECT 'IC-04 access on an unverified guardian link' AS rule, TRUE AS blocks_migration, COUNT(*)::int AS rows
  FROM parent_student_link WHERE verification_status <> 'Verified' AND (academic_access OR financial_access OR notification_access)
UNION ALL SELECT 'IC-11 appointment ends before it starts', TRUE, COUNT(*)::int FROM appointment WHERE end_date < start_date
UNION ALL SELECT 'IC-12 fee period number not positive', TRUE, COUNT(*)::int FROM monthly_obligation WHERE period_no <= 0
UNION ALL SELECT 'IC-05 marks approved by their submitter', FALSE, COUNT(*)::int
  FROM mark_approval a JOIN mark_submission s ON s.id = a.mark_submission_id WHERE s.submitted_by_user_id = a.approver_user_id
UNION ALL SELECT 'IC-08 payments allocated beyond their amount', FALSE, COUNT(*)::int
  FROM payment p JOIN (SELECT payment_id, SUM(amount) s FROM payment_allocation GROUP BY 1) a ON a.payment_id = p.id WHERE a.s > p.amount
UNION ALL SELECT 'IC-09 fees allocated beyond what is due', FALSE, COUNT(*)::int
  FROM monthly_obligation mo JOIN (SELECT obligation_id, SUM(amount) s FROM payment_allocation GROUP BY 1) a ON a.obligation_id = mo.id WHERE a.s > mo.amount_due
UNION ALL SELECT 'IC-10 seat pools over capacity', FALSE, COUNT(*)::int
  FROM seat_capacity c WHERE c.enrolled_seats + (SELECT COUNT(*) FROM seat_reservation r WHERE r.seat_capacity_id = c.id AND r.status = 'Active') > c.approved_seats
UNION ALL SELECT 'IC-13 receipts for payments not verified', FALSE, COUNT(*)::int
  FROM receipt r JOIN payment p ON p.id = r.payment_id WHERE p.status NOT IN ('Verified', 'Allocated', 'Receipted', 'Refunded', 'Reversed');
