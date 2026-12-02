import LandingClient from '@/components/landing/LandingClient';
import { getSiteContentAction } from '@/app/actions/content';
import { getPlansAction } from '@/app/actions/store';
import { INITIAL_PLANS } from '@/lib/initial-data';
import {
  PINNED_SHOWCASE_SERVICE_SLUG_KEY,
  PINNED_SHOWCASE_STORE_SLUG_KEY,
} from '@/lib/platform-mode';
import { getPinnedShowcaseProfilesServer } from '@/lib/showcase-loader';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [contentRes, dbPlans] = await Promise.all([
    getSiteContentAction(),
    getPlansAction(),
  ]);

  const initialContent: Record<string, string> =
    contentRes && contentRes.success && contentRes.dictionary
      ? contentRes.dictionary
      : {};

  const initialPlans =
    Array.isArray(dbPlans) && dbPlans.length > 0 ? dbPlans : INITIAL_PLANS;

  const { pinnedStore, pinnedService } = await getPinnedShowcaseProfilesServer(
    initialContent[PINNED_SHOWCASE_STORE_SLUG_KEY],
    initialContent[PINNED_SHOWCASE_SERVICE_SLUG_KEY]
  );

  return (
    <LandingClient
      initialContent={initialContent}
      initialPlans={initialPlans}
      pinnedStore={pinnedStore}
      pinnedService={pinnedService}
    />
  );
}
