import { ReconciliationItem } from '../types';

function stripLinkOrigin(item: ReconciliationItem): Omit<ReconciliationItem, 'linkOrigin'> {
  const { linkOrigin: _ignored, ...rest } = item;
  return rest;
}

/**
 * Manually pairs an unbought shopping list item with an unplanned receipt item,
 * creating a matched item while keeping snapshots of both originals so it can be unlinked.
 */
export function linkListAndReceiptItems(
  items: ReconciliationItem[],
  unboughtItemId: string,
  unplannedItemId: string
): ReconciliationItem[] {
  const unbought = items.find((it) => it.id === unboughtItemId && it.status === 'unbought');
  const unplanned = items.find((it) => it.id === unplannedItemId && it.status === 'unplanned');

  if (!unbought || !unplanned) {
    return items;
  }

  const matchedItem: ReconciliationItem = {
    id: `rec-manual-link-${unbought.listItemId || unbought.id}-${unplanned.id}`,
    status: 'matched',
    name: unbought.name,
    receiptName: unplanned.receiptName || unplanned.name,
    barcode: unplanned.barcode || unbought.barcode,
    brand: unbought.brand || unplanned.brand,
    alternativeBrands: unbought.alternativeBrands || unplanned.alternativeBrands,
    category: unbought.category,
    imageUrl: unbought.imageUrl || unplanned.imageUrl,
    quantity: unplanned.quantity,
    unit: unplanned.unit || unbought.unit,
    unitPrice: unplanned.unitPrice,
    totalPrice: unplanned.totalPrice,
    lastPrice: unbought.lastPrice,
    averagePrice: unbought.averagePrice,
    listItemId: unbought.listItemId,
    productId: unbought.productId || unplanned.productId,
    manuallyLinked: true,
    linkOrigin: {
      unboughtSnapshot: stripLinkOrigin(unbought),
      unplannedSnapshot: stripLinkOrigin(unplanned)
    }
  };

  const remaining = items.filter((it) => it.id !== unboughtItemId && it.id !== unplannedItemId);
  return [matchedItem, ...remaining];
}

/**
 * Splits a matched reconciliation item back into its original unbought list item
 * and unplanned receipt item so the user can correct a match or undo a manual link.
 */
export function unlinkReconciliationItem(
  items: ReconciliationItem[],
  matchedItemId: string
): ReconciliationItem[] {
  const target = items.find((it) => it.id === matchedItemId && it.status === 'matched');
  if (!target) {
    return items;
  }

  const withoutMatched = items.filter((it) => it.id !== matchedItemId);

  if (target.linkOrigin) {
    const restoredUnbought: ReconciliationItem = {
      ...target.linkOrigin.unboughtSnapshot,
      status: 'unbought',
      selectedAction: target.linkOrigin.unboughtSnapshot.selectedAction || 'keep_in_list'
    };
    const restoredUnplanned: ReconciliationItem = {
      ...target.linkOrigin.unplannedSnapshot,
      status: 'unplanned',
      selectedAction:
        target.linkOrigin.unplannedSnapshot.selectedAction === 'ignore'
          ? 'add_to_catalog'
          : target.linkOrigin.unplannedSnapshot.selectedAction || 'add_to_catalog'
    };
    return [...withoutMatched, restoredUnbought, restoredUnplanned];
  }

  const restoredUnplanned: ReconciliationItem = {
    id: `rec-extra-unlinked-${Date.now()}`,
    status: 'unplanned',
    name: target.receiptName || target.name,
    barcode: target.barcode,
    brand: target.brand,
    category: target.category,
    imageUrl: target.imageUrl,
    quantity: target.quantity,
    unit: target.unit,
    unitPrice: target.unitPrice,
    totalPrice: target.totalPrice,
    lastPrice: target.lastPrice,
    averagePrice: target.averagePrice,
    productId: target.productId,
    selectedAction: 'add_to_catalog'
  };

  if (!target.listItemId) {
    return [...withoutMatched, restoredUnplanned];
  }

  const restoredUnbought: ReconciliationItem = {
    id: `rec-unbought-${target.listItemId}`,
    status: 'unbought',
    name: target.name,
    category: target.category,
    brand: target.brand,
    imageUrl: target.imageUrl,
    quantity: 1,
    unit: target.unit,
    lastPrice: target.lastPrice,
    averagePrice: target.averagePrice,
    listItemId: target.listItemId,
    productId: target.productId,
    selectedAction: 'keep_in_list'
  };

  return [...withoutMatched, restoredUnbought, restoredUnplanned];
}
