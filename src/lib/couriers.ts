// Public tracking pages, so the tracking page can link to where the parcel is now.
// The Sheet books parcels with these couriers (KitBaaz > Book courier) and
// saves the ID that goes in these links in the "Courier tracking ID" column.
// Checked 2026-12: Pathao and RedX from their developer docs.

import type { Courier } from './track';

export function courierTrackingUrl(courier: Courier, id: string): string | null {
  const v = encodeURIComponent(id.trim());
  switch (courier) {
    case 'Steadfast':
      // Steadfast's direct links (/t/...) use a long code sent in its own SMS,
      // not the tracking code its API returns, so this opens its tracking page
      // with the code filled in.
      return `https://steadfast.com.bd/tracking?q=${v}`;
    case 'Pathao':
      return `https://merchant.pathao.com/tracking?consignment_id=${v}`;
    case 'RedX':
      return `https://redx.com.bd/track-global-parcel/?trackingId=${v}`;
    default:
      return null;
  }
}

// International leg: 17TRACK works out the carrier from the number itself.
export const shipmentTrackingUrl = (number: string) =>
  `https://www.17track.net/en/track?nums=${encodeURIComponent(number.trim())}`;
