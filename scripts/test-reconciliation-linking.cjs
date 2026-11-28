const assert = require('assert');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const outDir = '/tmp/organocasa-test-reconciliation';
fs.mkdirSync(outDir, { recursive: true });

esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/utils/reconciliationMatcher.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: path.join(outDir, 'reconciliationMatcher.cjs')
});

const {
  linkListAndReceiptItems,
  unlinkReconciliationItem
} = require(path.join(outDir, 'reconciliationMatcher.cjs'));

console.log('=== TESTES DE VÍNCULO MANUAL NA CONCILIAÇÃO DE NFs ===\n');

const baseItems = [
  {
    id: 'rec-unbought-list-1',
    status: 'unbought',
    name: 'Desinfetante gruda no vaso/caixa',
    category: 'Limpeza',
    quantity: 2,
    unit: 'un',
    lastPrice: 0,
    averagePrice: 0,
    listItemId: 'list-1',
    selectedAction: 'keep_in_list'
  },
  {
    id: 'rec-extra-0',
    status: 'unplanned',
    name: 'PATO GEL ADESIVO MARINHO 38G',
    barcode: '7891035800123',
    category: 'Limpeza',
    quantity: 1,
    unit: 'un',
    unitPrice: 14.9,
    totalPrice: 14.9,
    selectedAction: 'add_to_catalog'
  },
  {
    id: 'rec-extra-1',
    status: 'unplanned',
    name: 'LEITE INTEGRAL PIRACANJUBA 1L',
    category: 'Laticínios e Frios',
    quantity: 3,
    unit: 'l',
    unitPrice: 5.49,
    totalPrice: 16.47,
    selectedAction: 'add_to_catalog'
  }
];

// 1. Link unbought list item with unplanned receipt item
const linked = linkListAndReceiptItems(baseItems, 'rec-unbought-list-1', 'rec-extra-0');
assert.strictEqual(linked.filter((i) => i.status === 'matched').length, 1);
assert.strictEqual(linked.filter((i) => i.status === 'unbought').length, 0);
assert.strictEqual(linked.filter((i) => i.status === 'unplanned').length, 1);

const matchedItem = linked.find((i) => i.status === 'matched');
assert.strictEqual(matchedItem.name, 'Desinfetante gruda no vaso/caixa');
assert.strictEqual(matchedItem.receiptName, 'PATO GEL ADESIVO MARINHO 38G');
assert.strictEqual(matchedItem.barcode, '7891035800123');
assert.strictEqual(matchedItem.listItemId, 'list-1');
assert.strictEqual(matchedItem.unitPrice, 14.9);
assert.strictEqual(matchedItem.totalPrice, 14.9);
assert.strictEqual(matchedItem.manuallyLinked, true);
console.log('✓ Vínculo manual conecta item da lista e item da nota preservando nome amigável + preço/NF');

// 2. Unlink restores original unbought and unplanned items cleanly
const unlinked = unlinkReconciliationItem(linked, matchedItem.id);
assert.strictEqual(unlinked.filter((i) => i.status === 'matched').length, 0);
assert.strictEqual(unlinked.filter((i) => i.status === 'unbought').length, 1);
assert.strictEqual(unlinked.filter((i) => i.status === 'unplanned').length, 2);
const restoredUnbought = unlinked.find((i) => i.status === 'unbought');
const restoredUnplanned = unlinked.find((i) => i.id === 'rec-extra-0');
assert.strictEqual(restoredUnbought.name, 'Desinfetante gruda no vaso/caixa');
assert.strictEqual(restoredUnbought.quantity, 2);
assert.strictEqual(restoredUnplanned.name, 'PATO GEL ADESIVO MARINHO 38G');
assert.strictEqual(restoredUnplanned.totalPrice, 14.9);
console.log('✓ Desvincular restaura exatamente o item da lista e o item da nota originais');

// 3. Invalid IDs return input untouched
const unchanged = linkListAndReceiptItems(baseItems, 'non-existent', 'rec-extra-0');
assert.strictEqual(unchanged, baseItems);
console.log('✓ Proteção contra IDs inválidos validada');

console.log('\n=== TODOS OS TESTES DE VÍNCULO MANUAL PASSARAM! ===');
