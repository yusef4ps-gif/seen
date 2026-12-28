import { requireStoreOwner } from '@/app/actions/auth';
import { getCurrentCustomerAction } from '@/app/actions/customer-auth';

export interface OrderOwnershipTarget {
  storeId: string;
  customerId?: string | null;
  customerPhone?: string | null;
}

export interface CustomerSessionIdentity {
  customerId: string;
  storeId?: string | null;
  phone?: string | null;
}

export function normalizeOrderPhone(phone: string | null | undefined): string {
  return String(phone || '').replace(/[^0-9]/g, '');
}

export function isSequentialOrderNumberLookup(rawOrderId: string): boolean {
  const clean = String(rawOrderId || '').trim();
  if (!clean) return false;
  return clean.startsWith('#') || /^\d{1,10}$/.test(clean);
}

export function isOrderOwnedByCustomer(
  order: OrderOwnershipTarget,
  customer: CustomerSessionIdentity | null | undefined
): boolean {
  if (!customer || !order) return false;
  if (!customer.storeId || customer.storeId !== order.storeId) return false;
  if (order.customerId && customer.customerId && order.customerId === customer.customerId) {
    return true;
  }
  const cleanOrderPhone = normalizeOrderPhone(order.customerPhone);
  const cleanCustPhone = normalizeOrderPhone(customer.phone);
  if (cleanOrderPhone.length >= 8 && cleanCustPhone.length >= 8) {
    if (cleanOrderPhone === cleanCustPhone) return true;
    // Allow country code prefix variation (e.g. 967771234567 vs 771234567) when full 9 digits match
    if (cleanOrderPhone.slice(-9) === cleanCustPhone.slice(-9)) return true;
  }
  return false;
}

export function doesGuestPhoneMatchOrder(
  orderPhone: string | null | undefined,
  providedPhone: string | null | undefined
): boolean {
  const cleanOrder = normalizeOrderPhone(orderPhone);
  const cleanProvided = normalizeOrderPhone(providedPhone);
  if (cleanOrder.length < 8 || cleanProvided.length < 8) return false;
  if (cleanOrder === cleanProvided) return true;
  return cleanOrder.length >= 9 && cleanProvided.length >= 9 && cleanOrder.slice(-9) === cleanProvided.slice(-9);
}

export async function authorizeOrderAccess(
  order: OrderOwnershipTarget,
  options?: { guestPhone?: string | null; allowGuestPhoneMatch?: boolean }
): Promise<{
  authorized: boolean;
  actor: 'owner' | 'customer' | 'guest_phone' | 'none';
}> {
  try {
    await requireStoreOwner(order.storeId);
    return { authorized: true, actor: 'owner' };
  } catch {
    // Caller is not store owner or super admin; continue checking customer identity
  }

  try {
    const customer = await getCurrentCustomerAction();
    if (isOrderOwnedByCustomer(order, customer)) {
      return { authorized: true, actor: 'customer' };
    }
  } catch {
    // No active customer session cookie
  }

  if (options?.allowGuestPhoneMatch && options.guestPhone) {
    if (doesGuestPhoneMatchOrder(order.customerPhone, options.guestPhone)) {
      return { authorized: true, actor: 'guest_phone' };
    }
  }

  return { authorized: false, actor: 'none' };
}
