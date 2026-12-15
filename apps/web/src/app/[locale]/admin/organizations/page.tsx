import { AdminGuideApplications } from '@/features/guide-applications/AdminGuideApplications';
import { OrgsPage } from '@/features/admin-orgs/OrgsPage';

export default function Page() {
  return (
    <>
      <OrgsPage />
      <AdminGuideApplications />
    </>
  );
}
