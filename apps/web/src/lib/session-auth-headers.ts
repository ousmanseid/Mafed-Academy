export function sessionAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const stored = localStorage.getItem('mafed_user_session');
    if (!stored) return {};
    const session = JSON.parse(stored);
    return {
      'x-user-id': String(session.id || ''),
      'x-user-username': String(session.username || ''),
      'x-user-actor': String(session.actorCode || ''),
      'x-student-id': String(session.studentId || ''),
      'x-user-email': String(session.email || ''),
    };
  } catch {
    return {};
  }
}
