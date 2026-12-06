import Dexie, { Table } from 'dexie';
import {
  Product,
  PriceRecord,
  ShoppingList,
  ShoppingListItem,
  HouseholdMember,
  Reminder,
  Receipt,
  ChoreTask,
  ChoreLog
} from '../types';

export class OrganoCasaDatabase extends Dexie {
  products!: Table<Product, string>;
  priceRecords!: Table<PriceRecord, string>;
  shoppingLists!: Table<ShoppingList, string>;
  shoppingListItems!: Table<ShoppingListItem, string>;
  householdMembers!: Table<HouseholdMember, string>;
  reminders!: Table<Reminder, string>;
  receipts!: Table<Receipt, string>;
  choreTasks!: Table<ChoreTask, string>;
  choreLogs!: Table<ChoreLog, string>;

  constructor() {
    super('OrganoCasaDB');
    this.version(2).stores({
      products: 'id, name, category, barcode, lastPrice, averagePrice, createdAt, updatedAt',
      priceRecords: 'id, productId, receiptId, storeName, date',
      shoppingLists: 'id, title, isDefault, status, createdAt, updatedAt',
      shoppingListItems: 'id, listId, productId, name, category, isChecked, createdAt, updatedAt',
      householdMembers: 'id, name',
      reminders: 'id, assignedMemberId, isCompleted, dueDate, createdAt, updatedAt',
      receipts: 'id, storeName, purchaseDate, createdAt'
    });
    this.version(3).stores({
      receipts: 'id, storeName, accessKey, purchaseDate, createdAt'
    });
    this.version(4).stores({
      choreTasks: 'id, sortOrder, createdAt, updatedAt',
      choreLogs: 'id, taskId, date, memberId, updatedAt'
    });
  }
}

export const db = new OrganoCasaDatabase();

