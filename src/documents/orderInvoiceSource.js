// Order invoice data, loaded the same way as the app on feature/meta-app:
// GET order/{id}/ when the snapshot is incomplete, then customers/address/ and customers/profile/.
import { Utils } from '../common/utils';
import { extractOrderDetail, getOrderById } from '../services/orderService';
import { getAddresses, listAddresses, user_profile } from '../services/profileService';
import { resolveOrderItems } from '../utils/orderDetailUtils';
import { readOrderSummary } from './orderSummary';

export const orderDeliveryAddressId = (order) => {
  const candidates = [
    order?.delivery_address_id,
    order?.shipping_address_id,
    order?.address_id,
    typeof order?.delivery_address === 'number' ||
    (typeof order?.delivery_address === 'string' && /^\d+$/.test(order.delivery_address.trim()))
      ? order.delivery_address
      : null,
    order?.delivery_address?.id,
    order?.shipping_address?.id,
  ];
  for (const candidate of candidates) {
    const id = String(candidate ?? '').trim();
    if (id) return id;
  }
  return '';
};

export const invoiceProfileName = (info) => {
  if (!info || typeof info !== 'object') return '';
  const joined = [info?.first_name, info?.last_name]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ');
  const name = joined || String(info?.full_name || info?.name || info?.customer_name || info?.user_name || '').trim();
  if (name) return name;
  for (const nested of [info.data, info.profile, info.customer, info.user]) {
    const found = invoiceProfileName(nested);
    if (found) return found;
  }
  return '';
};

const orderNeedsDetail = (order) => !resolveOrderItems(order).length || !readOrderSummary(order);

/** Full order used to build the client invoice PDF. */
export const loadOrderForInvoice = async (order) => {
  let invoiceOrder = order && typeof order === 'object' ? order : {};
  if (orderNeedsDetail(invoiceOrder) && invoiceOrder?.id) {
    try {
      const detail = extractOrderDetail(await getOrderById(invoiceOrder.id));
      if (detail) invoiceOrder = { ...invoiceOrder, ...detail };
    } catch {
      // Keep the order snapshot when the full order cannot be loaded.
    }
  }

  const addressId = orderDeliveryAddressId(invoiceOrder);
  if (addressId) {
    try {
      const match = listAddresses(await getAddresses()).find((item) => String(item?.id) === String(addressId));
      if (match) {
        invoiceOrder = {
          ...invoiceOrder,
          delivery_address: {
            ...(typeof invoiceOrder?.delivery_address === 'object' ? invoiceOrder.delivery_address : {}),
            ...match,
          },
        };
      }
    } catch {
      // Keep the order snapshot when saved addresses cannot be loaded.
    }
  }

  try {
    const cached = await Utils.getData('_USER_INFO');
    let profile = cached;
    try {
      const profileRes = await user_profile();
      profile = profileRes?.data || cached;
    } catch {
      // Keep the cached profile when the live profile cannot be loaded.
    }
    const profileName = invoiceProfileName(profile) || invoiceProfileName(cached);
    if (profileName || profile) {
      const orderUser = invoiceOrder?.user && typeof invoiceOrder.user === 'object' ? invoiceOrder.user : {};
      invoiceOrder = {
        ...invoiceOrder,
        customer_name: profileName || invoiceOrder?.customer_name,
        user: profile ? { ...cached, ...profile, ...orderUser } : invoiceOrder?.user,
      };
    }
  } catch {
    // Keep the order snapshot when the profile name cannot be loaded.
  }

  return invoiceOrder;
};
