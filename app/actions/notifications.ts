'use server';

import { requireStoreOwner } from '@/app/actions/auth';
import { fetchStoreNotificationsData } from '@/lib/notifications-server';

export async function getStoreNotificationsAction(storeId: string) {
  try {
    await requireStoreOwner(storeId);
    const data = await fetchStoreNotificationsData(storeId);
    return {
      success: true,
      data,
    };
  } catch (error) {
    console.error('Error fetching notifications:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
