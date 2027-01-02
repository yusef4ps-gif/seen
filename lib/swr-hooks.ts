import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { getStoreBySlugAction, getOrdersByStoreAction, getProductsByStoreAction } from '@/app/actions/store';
import {
  AdaptivePollingConfig,
  getAdaptivePollingConfig,
  LITE_MODE_EVENT,
  readMerchantSwrFallback,
  writeMerchantSwrFallback,
} from '@/lib/network-lite';

function useAdaptivePolling(): AdaptivePollingConfig {
  const [config, setConfig] = useState<AdaptivePollingConfig>(() => getAdaptivePollingConfig());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refreshConfig = () => setConfig(getAdaptivePollingConfig());
    refreshConfig();

    window.addEventListener(LITE_MODE_EVENT, refreshConfig);
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    conn?.addEventListener?.('change', refreshConfig);

    return () => {
      window.removeEventListener(LITE_MODE_EVENT, refreshConfig);
      conn?.removeEventListener?.('change', refreshConfig);
    };
  }, []);

  return config;
}

export function useStoreData(slug: string) {
  const polling = useAdaptivePolling();
  const cacheKey = slug ? `store-${slug}` : null;

  const { data: store, error, isLoading, isValidating, mutate } = useSWR(
    cacheKey,
    () => getStoreBySlugAction(slug),
    {
      fallbackData: readMerchantSwrFallback<any>(cacheKey),
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: polling.dedupingIntervalMs,
      onSuccess: (data) => {
        if (data) writeMerchantSwrFallback(cacheKey, data);
      },
    }
  );
  return { store, error, isLoading, isValidating, mutate };
}

export function useStoreOrders(storeId?: string) {
  const polling = useAdaptivePolling();
  const cacheKey = storeId ? `orders-${storeId}` : null;

  const { data: orders, error, isLoading, isValidating, mutate } = useSWR(
    cacheKey,
    () => getOrdersByStoreAction(storeId!),
    {
      fallbackData: readMerchantSwrFallback<any[]>(cacheKey),
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: polling.dedupingIntervalMs,
      refreshInterval: polling.ordersRefreshMs,
      errorRetryCount: 3,
      errorRetryInterval: 3000,
      onSuccess: (data) => {
        if (Array.isArray(data)) writeMerchantSwrFallback(cacheKey, data);
      },
    }
  );
  return { orders, error, isLoading, isValidating, mutate };
}

export function useStoreProducts(storeId?: string) {
  const polling = useAdaptivePolling();
  const cacheKey = storeId ? `products-${storeId}` : null;

  const { data: products, error, isLoading, isValidating, mutate } = useSWR(
    cacheKey,
    () => getProductsByStoreAction(storeId!),
    {
      fallbackData: readMerchantSwrFallback<any[]>(cacheKey),
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: polling.dedupingIntervalMs,
      onSuccess: (data) => {
        if (Array.isArray(data)) writeMerchantSwrFallback(cacheKey, data);
      },
    }
  );
  return { products, error, isLoading, isValidating, mutate };
}
