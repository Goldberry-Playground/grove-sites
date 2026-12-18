"use client";

import { trackViewItem } from "@grove/analytics";
import { useEffect, useRef } from "react";

/**
 * Fires `view_item` once when a product page is shown (GOL-4080). A client child
 * of the server-rendered PDP, like PurchaseTracker. `variantId` is the default
 * variant (what Add to cart would add before any picking), so the ID joins the
 * `add_to_cart` that follows. Renders nothing.
 */
export function ViewItemTracker({
  variantId,
  name,
  price,
}: {
  variantId: number | string;
  name: string;
  price: number;
}): null {
  const fired = useRef<string | null>(null);

  useEffect(() => {
    const key = String(variantId);
    if (fired.current === key) return;
    fired.current = key;
    trackViewItem({ variantId, name, price });
  }, [variantId, name, price]);

  return null;
}
