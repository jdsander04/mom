import { useEffect } from 'react';
import { send } from './send';
import type { PantryItem, ShoppingList } from '../types/cart';

export interface WalmartResult { item_id: string; name: string; price: number | null; image: string }

export const shoppingApi = {
  getList: () => send<ShoppingList>('/shopping-list/'),
  setChecked: (itemIds: number[], checked: boolean) =>
    send('/shopping-list/', 'PATCH', { item_ids: itemIds, checked }),
  setWalmartProduct: (name: string, product: string, details?: { title: string; price: number | null; image: string; count?: number }) =>
    send('/shopping-list/walmart/', 'PUT', { name, product, ...details }),
  searchWalmart: (name: string) =>
    send<WalmartResult[]>(`/shopping-list/walmart/search/?name=${encodeURIComponent(name)}`),
  getPantry: () => send<PantryItem[]>('/pantry/'),
  addPantryItem: (name: string) => send<PantryItem>('/pantry/', 'POST', { name }),
  removePantryItem: (id: number) => send(`/pantry/${id}/`, 'DELETE'),
};

export const formatAmount = (quantity: number, unit: string) =>
  [quantity ? Number(Number(quantity).toFixed(2)) : '', unit].filter(Boolean).join(' ');

/** Calls `load` on mount and whenever the tab or app comes back to the foreground. */
export function useLoadOnFocus(load: () => void) {
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') load();
    };
    load();
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [load]);
}
