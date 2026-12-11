import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import ConfirmModal from '../components/ConfirmModal';

const CART_KEY = 'ofd_cart_state';
const CartContext = createContext(null);

function loadInitialCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return { restaurant: null, items: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return { restaurant: null, items: [] };
    return parsed;
  } catch {
    return { restaurant: null, items: [] };
  }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadInitialCart);
  const [pendingSwitch, setPendingSwitch] = useState(null);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  const applyAddItem = useCallback((restaurant, menuItem) => {
    setCart((prev) => {
      const sameRestaurant = prev.restaurant && prev.restaurant.id === restaurant.id;
      const baseItems = sameRestaurant ? prev.items : [];
      const existing = baseItems.find((i) => i.menuItem.id === menuItem.id);
      const nextItems = existing
        ? baseItems.map((i) =>
            i.menuItem.id === menuItem.id ? { ...i, quantity: Math.min(50, i.quantity + 1) } : i
          )
        : [...baseItems, { menuItem, quantity: 1 }];
      return { restaurant, items: nextItems };
    });
  }, []);

  const addItem = useCallback(
    (restaurant, menuItem) => {
      if (cart.restaurant && cart.items.length > 0 && cart.restaurant.id !== restaurant.id) {
        setPendingSwitch({
          restaurant,
          items: [{ menuItem, quantity: 1 }],
          label: `"${menuItem.name}" from "${restaurant.name}"`,
        });
        return;
      }
      applyAddItem(restaurant, menuItem);
    },
    [cart.restaurant, cart.items.length, applyAddItem]
  );

  // Replace or populate cart from a past order's live menu items
  const replaceWithItems = useCallback(
    (restaurant, itemEntries, onComplete) => {
      if (cart.restaurant && cart.items.length > 0 && cart.restaurant.id !== restaurant.id) {
        setPendingSwitch({
          restaurant,
          items: itemEntries,
          label: `${itemEntries.length} dish(es) from "${restaurant.name}"`,
          onComplete,
        });
        return false;
      }
      setCart({ restaurant, items: itemEntries });
      if (onComplete) onComplete();
      return true;
    },
    [cart.restaurant, cart.items.length]
  );

  const confirmRestaurantSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    setCart({
      restaurant: pendingSwitch.restaurant,
      items: pendingSwitch.items,
    });
    const cb = pendingSwitch.onComplete;
    setPendingSwitch(null);
    if (cb) cb();
  }, [pendingSwitch]);

  const cancelRestaurantSwitch = useCallback(() => {
    setPendingSwitch(null);
  }, []);

  const updateQuantity = useCallback((menuItemId, nextQty) => {
    setCart((prev) => {
      const updated = prev.items
        .map((i) => (i.menuItem.id === menuItemId ? { ...i, quantity: nextQty } : i))
        .filter((i) => i.quantity > 0);
      return updated.length === 0
        ? { restaurant: null, items: [] }
        : { ...prev, items: updated };
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart({ restaurant: null, items: [] });
  }, []);

  const totals = useMemo(() => {
    const foodSubtotalPaise = cart.items.reduce(
      (sum, item) => sum + item.menuItem.pricePaise * item.quantity,
      0
    );
    const deliveryFeePaise = cart.restaurant ? cart.restaurant.deliveryFeePaise : 0;
    const totalPaise = foodSubtotalPaise > 0 ? foodSubtotalPaise + deliveryFeePaise : 0;
    const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    return { foodSubtotalPaise, deliveryFeePaise, totalPaise, itemCount };
  }, [cart]);

  return (
    <CartContext.Provider
      value={{
        cart,
        totals,
        addItem,
        replaceWithItems,
        updateQuantity,
        clearCart,
      }}
    >
      {children}
      <ConfirmModal
        open={Boolean(pendingSwitch)}
        title="Replace items in your cart?"
        message={
          pendingSwitch
            ? `Your cart currently has dishes from "${cart.restaurant?.name}". Clear your existing cart and add ${pendingSwitch.label} instead?`
            : ''
        }
        confirmLabel="Clear Cart & Add"
        cancelLabel="Keep Existing Cart"
        onConfirm={confirmRestaurantSwitch}
        onCancel={cancelRestaurantSwitch}
      />
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
