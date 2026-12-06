import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/layout/Header';
import { BottomNav, NavTab } from './components/layout/BottomNav';
import { ShoppingList } from './components/shopping/ShoppingList';
import { RemindersView } from './components/reminders/RemindersView';
import { ChoresView } from './components/chores/ChoresView';
import { ProductCatalogView } from './components/products/ProductCatalogView';
import { ReceiptHistoryView } from './components/receipts/ReceiptHistoryView';
import { ReceiptUploadModal } from './components/receipts/ReceiptUploadModal';
import { ReconciliationModal } from './components/receipts/ReconciliationModal';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useShoppingList, ShoppingListProvider } from './hooks/useShoppingList';
import { useReminders } from './hooks/useReminders';
import { useReceipts } from './hooks/useReceipts';
import { seedDatabase } from './db/seed';
import { ParsedReceiptData } from './services/receiptParser';
import { ReconciliationItem } from './types';
import { triggerFullSync, setupRealtimeSubscriptions } from './services/supabaseSync';

const AppContent: React.FC = () => {
  const isOnline = useOnlineStatus();

  const {
    activeList,
    lists,
    items,
    setActiveListId,
    createList,
    totalItemsCount,
    checkedItemsCount,
    pendingItemsCount
  } = useShoppingList();

  const { reminders } = useReminders();
  const { generateReconciliation, applyReconciliation } = useReceipts();

  const [activeTab, setActiveTab] = useState<NavTab>('shopping');
  const [isReceiptUploadOpen, setIsReceiptUploadOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement>(null);

  // Ao trocar de aba, volta o conteúdo para o topo (o scroll agora é interno ao <main>)
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  // Reconciliation state
  const [reconciliationReceipt, setReconciliationReceipt] = useState<ParsedReceiptData | null>(null);
  const [reconciliationItems, setReconciliationItems] = useState<ReconciliationItem[]>([]);
  const [isReconciliationOpen, setIsReconciliationOpen] = useState(false);

  // Initialize cloud sync if logged in, or clean local DB if not logged in
  useEffect(() => {
    const session = typeof localStorage !== 'undefined' && localStorage.getItem('organocasa_user_session');
    if (session) {
      triggerFullSync().catch(console.warn);
      setupRealtimeSubscriptions();
    } else {
      // Not logged in: wipe demo items so the app is completely empty
      seedDatabase().catch(console.warn);
    }

    // Handle PWA shortcut query parameters (?action=scan, ?tab=reminders)
    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      const tab = params.get('tab');

      if (action === 'scan') {
        setIsReceiptUploadOpen(true);
      }

      if (
        tab === 'shopping' ||
        tab === 'reminders' ||
        tab === 'chores' ||
        tab === 'products' ||
        tab === 'receipts'
      ) {
        setActiveTab(tab);
      }

      if (action || tab) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, []);

  const handleReceiptParsed = async (data: ParsedReceiptData) => {
    console.log('[App] handleReceiptParsed recebido com itens:', data.items?.length);
    setReconciliationReceipt(data);
    const generated = await generateReconciliation(data.items, items);
    console.log('[App] Reconciliação gerada:', {
      total: generated.length,
      matched: generated.filter((i) => i.status === 'matched').length,
      unplanned: generated.filter((i) => i.status === 'unplanned').length,
      unbought: generated.filter((i) => i.status === 'unbought').length
    });
    setReconciliationItems(generated);
    setIsReconciliationOpen(true);
  };

  const handleApplyReconciliation = async (
    receiptData: ParsedReceiptData,
    finalItems: ReconciliationItem[]
  ) => {
    await applyReconciliation(receiptData, finalItems, activeList?.id);
  };

  const pendingRemindersCount = reminders.filter((r) => !r.isCompleted).length;

  return (
    // App Shell (v1.4.11): o documento NUNCA rola. Apenas o <main> rola internamente.
    // Isso impede que o iOS 26 aplique o efeito de desfoque (scroll-edge blur) sobre o
    // cabeçalho, já que nenhum conteúdo passa por baixo da barra de status.
    <div className="app-shell bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden">
      {/* Top Header */}
      <Header
        activeList={activeList}
        lists={lists}
        onSelectList={setActiveListId}
        onCreateList={createList}
        isOnline={isOnline}
        itemsCount={totalItemsCount}
        completedCount={checkedItemsCount}
      />

      {/* Main Content Area */}
      <main
        ref={mainScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-container-ios"
      >
        <div className="max-w-2xl w-full mx-auto px-4 pt-3 pb-4 sm:p-5">
        {activeTab === 'shopping' && (
          <ShoppingList onOpenReceiptUpload={() => setIsReceiptUploadOpen(true)} />
        )}

        {activeTab === 'reminders' && <RemindersView />}

        {activeTab === 'chores' && <ChoresView />}

        {activeTab === 'products' && <ProductCatalogView />}

        {activeTab === 'receipts' && (
          <ReceiptHistoryView onOpenUpload={() => setIsReceiptUploadOpen(true)} />
        )}
        </div>
      </main>

      {/* Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingRemindersCount={pendingRemindersCount}
        shoppingItemsCount={pendingItemsCount}
      />

      {/* Receipt Upload Modal */}
      <ReceiptUploadModal
        isOpen={isReceiptUploadOpen}
        onClose={() => setIsReceiptUploadOpen(false)}
        onReceiptParsed={handleReceiptParsed}
      />

      {/* Smart Reconciliation Modal */}
      <ReconciliationModal
        isOpen={isReconciliationOpen}
        receiptData={reconciliationReceipt}
        items={reconciliationItems}
        listItems={items}
        onClose={() => setIsReconciliationOpen(false)}
        onConfirm={handleApplyReconciliation}
      />
    </div>
  );
};

export const App: React.FC = () => (
  <ShoppingListProvider>
    <AppContent />
  </ShoppingListProvider>
);

export default App;
