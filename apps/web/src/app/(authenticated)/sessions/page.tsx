import { redirect } from 'next/navigation';

/** An old address. */
export default function OldPage() {
  redirect('/admin/super/sessions');
}
