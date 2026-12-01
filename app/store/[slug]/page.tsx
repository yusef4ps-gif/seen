import StorefrontClient from './StorefrontClient';
import { getStoreBySlugAction, getProductsByStoreAction, getPlansAction } from '@/app/actions/store';
import { getPublishedReviewsAction } from '@/app/actions/review';
import { getCurrentCustomerAction } from '@/app/actions/customer-auth';
import { getActiveStoreCouponsAction } from '@/app/actions/coupon';
import { getCustomerOrdersAction } from '@/app/actions/order';

export const dynamic = 'force-dynamic';

function serializeForClient<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export default async function CustomerStorefrontPage({
  params,
}: {
  params: { slug: string };
}) {
  const slug = params.slug;
  const store = await getStoreBySlugAction(slug, true);

  if (!store) {
    return <StorefrontClient initialStore={null} serverFetched={true} />;
  }

  const [products, reviewsRes, coupons, rawCustomer, plans] = await Promise.all([
    getProductsByStoreAction(store.id),
    getPublishedReviewsAction(store.id),
    getActiveStoreCouponsAction(store.id, true).catch(() => []),
    getCurrentCustomerAction().catch(() => null),
    getPlansAction().catch(() => []),
  ]);

  const initialCustomer =
    rawCustomer && rawCustomer.storeId === store.id ? rawCustomer : null;

  const initialCustomerOrders = initialCustomer
    ? await getCustomerOrdersAction(
        store.id,
        initialCustomer.customerId,
        'id',
        initialCustomer.phone || undefined
      ).catch(() => [])
    : [];

  return (
    <StorefrontClient
      initialStore={serializeForClient(store) as any}
      initialProducts={serializeForClient(products) as any}
      initialReviews={serializeForClient(
        reviewsRes?.success && Array.isArray(reviewsRes.data) ? reviewsRes.data : []
      )}
      initialCoupons={serializeForClient(Array.isArray(coupons) ? coupons : [])}
      initialCustomer={initialCustomer ? serializeForClient(initialCustomer) : null}
      initialCustomerOrders={serializeForClient(Array.isArray(initialCustomerOrders) ? initialCustomerOrders : [])}
      initialPlans={serializeForClient(Array.isArray(plans) ? plans : [])}
      serverFetched={true}
    />
  );
}
