import React, { useState, useRef } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  PlusCircle,
  X,
  Store,
  Calendar,
  DollarSign,
  ArrowRight,
  Sparkles,
  Edit2,
  Trash2,
  Plus,
  Save,
  ExternalLink,
  KeyRound,
  Clipboard,
  Camera,
  Check,
  Loader2,
  Tag,
  Link2,
  Unlink2,
  Search
} from 'lucide-react';
import { ReconciliationItem, ProductCategory, ProductUnit, ShoppingListItem } from '../../types';
import { ParsedReceiptData, guessCategoryFromName, parseReceiptTextHeuristics } from '../../services/receiptParser';
import { extractReceiptFromMultipleImages } from '../../services/aiReceiptExtractor';
import { linkListAndReceiptItems, unlinkReconciliationItem } from '../../utils/reconciliationMatcher';
import { PostPurchaseAlertModal } from '../shopping/PostPurchaseAlertModal';
import { sendLocalNotification } from '../../services/notifications';
import { useReminders } from '../../hooks/useReminders';
import { useReceipts } from '../../hooks/useReceipts';

const CATEGORIES: ProductCategory[] = [
  'Hortifrúti',
  'Carnes e Aves',
  'Laticínios e Frios',
  'Padaria e Sobremesas',
  'Bebidas',
  'Mercearia',
  'Congelados',
  'Limpeza',
  'Higiene e Beleza',
  'Pet Shop',
  'Outros'
];

interface ReconciliationModalProps {
  isOpen: boolean;
  receiptData: ParsedReceiptData | null;
  items: ReconciliationItem[];
  listItems?: ShoppingListItem[];
  onClose: () => void;
  onConfirm: (
    receiptData: ParsedReceiptData,
    finalItems: ReconciliationItem[]
  ) => Promise<void>;
}

export const ReconciliationModal: React.FC<ReconciliationModalProps> = ({
  isOpen,
  receiptData,
  items: initialItems,
  listItems = [],
  onClose,
  onConfirm
}) => {
  const [items, setItems] = useState<ReconciliationItem[]>(initialItems);
  const [overrideTotalAmount, setOverrideTotalAmount] = useState<number | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [priceOnlyMode, setPriceOnlyMode] = useState(false);
  const [showPostAlert, setShowPostAlert] = useState(false);
  const [unboughtForAlert, setUnboughtForAlert] = useState<ReconciliationItem[]>([]);

  // Manual Link Modal (Connect unbought list item <-> receipt item)
  const [linkingTarget, setLinkingTarget] = useState<{
    mode: 'from_unbought' | 'from_unplanned';
    item: ReconciliationItem;
  } | null>(null);
  const [linkSearchQuery, setLinkSearchQuery] = useState('');

  // Item Add / Edit Modal state
  const [itemToEdit, setItemToEdit] = useState<ReconciliationItem | null>(null);
  const [isNewItemModalOpen, setIsNewItemModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editUnit, setEditUnit] = useState<string>('un');
  const [editPrice, setEditPrice] = useState('');
  const [editCategory, setEditCategory] = useState<ProductCategory>('Mercearia');

  // Paste SEFAZ Table Modal / Drawer state
  const [isPasteDrawerOpen, setIsPasteDrawerOpen] = useState(false);
  const [pastedSefazText, setPastedSefazText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [copiedKeySuccess, setCopiedKeySuccess] = useState(false);

  // Photo / AI Extraction in Reconciliation
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [photoStatus, setPhotoStatus] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const { addReminder } = useReminders();
  const { generateReconciliation } = useReceipts();

  // Reset items only when modal is opened with new receipt data
  React.useEffect(() => {
    if (isOpen) {
      setItems(initialItems);
      setOverrideTotalAmount(null);
      setPriceOnlyMode(Boolean(receiptData?.excludeFromStats));
      setLinkingTarget(null);
      setLinkSearchQuery('');
    }
  }, [isOpen, receiptData?.accessKey, receiptData?.purchaseDate]);

  if (!isOpen || !receiptData) return null;

  const matchedItems = items.filter((i) => i.status === 'matched');
  const unboughtItems = items.filter((i) => i.status === 'unbought');
  const unplannedItems = items.filter((i) => i.status === 'unplanned');

  const handleToggleIncludeExtra = (id: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              selectedAction: it.selectedAction === 'ignore' ? 'add_to_catalog' : 'ignore'
            }
          : it
      )
    );
  };

  // Remove Item
  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  // Open Edit Modal
  const handleOpenEdit = (item: ReconciliationItem) => {
    setItemToEdit(item);
    setEditName(item.name);
    setEditQty(String(item.quantity || 1));
    setEditUnit(item.unit || 'un');
    const price = item.unitPrice || item.lastPrice || 0;
    setEditPrice(price > 0 ? String(price) : '');
    setEditCategory((item.category as ProductCategory) || guessCategoryFromName(item.name));
  };

  // Open Add New Item Modal
  const handleOpenAdd = () => {
    setItemToEdit(null);
    setEditName('');
    setEditQty('1');
    setEditUnit('un');
    setEditPrice('');
    setEditCategory('Mercearia');
    setIsNewItemModalOpen(true);
  };

  // Save Edit / New Item
  const handleSaveItemForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;

    const unitPrice = parseFloat(editPrice.replace(',', '.')) || 0;
    const qty = parseFloat(editQty.replace(',', '.')) || 1;
    const totalPrice = Number((qty * unitPrice).toFixed(2));

    if (itemToEdit) {
      // Update existing item
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemToEdit.id
            ? {
                ...it,
                name: editName.trim().toUpperCase(),
                quantity: qty,
                unit: editUnit as ProductUnit,
                unitPrice,
                lastPrice: unitPrice,
                totalPrice,
                category: editCategory
              }
            : it
        )
      );
      setItemToEdit(null);
    } else {
      // Add new item to unplanned / compras extras
      const newItem: ReconciliationItem = {
        id: `rec-manual-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        status: 'unplanned',
        name: editName.trim().toUpperCase(),
        category: editCategory,
        quantity: qty,
        unit: editUnit as ProductUnit,
        unitPrice,
        lastPrice: unitPrice,
        totalPrice,
        selectedAction: 'add_to_catalog'
      };
      setItems((prev) => [newItem, ...prev]);
      setIsNewItemModalOpen(false);
    }
  };

  // Copy Key and Open Official SEFAZ Portal
  const handleCopyKeyAndOpenSefaz = () => {
    if (receiptData?.accessKey) {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(receiptData.accessKey).catch(() => {});
        setCopiedKeySuccess(true);
        setTimeout(() => setCopiedKeySuccess(false), 3000);
      }
    }
    if (receiptData?.sefazPortalUrl) {
      window.open(receiptData.sefazPortalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // Import parsed items from pasted text/table
  const handleImportPastedTable = async () => {
    if (!pastedSefazText.trim()) return;
    setPasteError(null);
    try {
      const parsed = parseReceiptTextHeuristics(pastedSefazText);
      if (parsed.items.length === 0) {
        setPasteError('Nenhum produto identificado no texto colado. Verifique se copiou as linhas com produtos da SEFAZ.');
        return;
      }

      if (parsed.totalAmount > 0) {
        setOverrideTotalAmount(parsed.totalAmount);
      }

      const generated = await generateReconciliation(parsed.items, listItems);
      setItems(generated);
      setIsPasteDrawerOpen(false);
      setPastedSefazText('');
    } catch (err: any) {
      setPasteError(err.message || 'Erro ao processar texto.');
    }
  };

  // Photo / Camera Recognition via AI
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsProcessingPhoto(true);
    setPhotoStatus('Analisando foto(s) do cupom com IA...');
    try {
      const parsed = await extractReceiptFromMultipleImages(Array.from(files), (_prog, status) => {
        setPhotoStatus(status);
      });

      if (parsed.items.length > 0) {
        if (parsed.totalAmount > 0) {
          setOverrideTotalAmount(parsed.totalAmount);
        }
        const generated = await generateReconciliation(parsed.items, listItems);
        setItems(generated);
      } else {
        alert('Não foi possível reconhecer os itens na foto. Verifique a iluminação ou cole a tabela da SEFAZ.');
      }
    } catch (err: any) {
      console.warn('Erro ao processar foto:', err);
      alert(err.message || 'Não foi possível ler os itens da foto.');
    } finally {
      setIsProcessingPhoto(false);
      setPhotoStatus('');
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const effectiveReceiptTotal = overrideTotalAmount ?? receiptData.totalAmount;

  const handleFinalConfirm = async () => {
    setIsApplying(true);
    try {
      const updatedReceiptData: ParsedReceiptData = {
        ...receiptData,
        excludeFromStats: priceOnlyMode,
        totalAmount: totalCalculated > 0 ? Number(totalCalculated.toFixed(2)) : effectiveReceiptTotal
      };
      await onConfirm(updatedReceiptData, items);

      if (!priceOnlyMode && unboughtItems.length > 0) {
        sendLocalNotification('OrganoCasa: Itens pendentes', {
          body: `Você deixou de comprar ${unboughtItems.length} itens planejados da sua lista.`
        });
        setUnboughtForAlert(unboughtItems);
        setShowPostAlert(true);
      } else {
        onClose();
      }
    } finally {
      setIsApplying(false);
    }
  };

  const handleCreateReminderFromUnbought = async (unbought: ReconciliationItem[]) => {
    await addReminder({
      title: 'Comprar itens esquecidos no mercado',
      description: 'Itens que ficaram faltando na última compra',
      checklist: unbought.map((it) => `${it.name} (${it.quantity} ${it.unit})`)
    });
    setShowPostAlert(false);
    onClose();
  };

  const formattedDate = new Date(receiptData.purchaseDate).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const totalCalculated = items
    .filter((it) => it.status === 'matched' || (it.status === 'unplanned' && it.selectedAction !== 'ignore'))
    .reduce((sum, it) => sum + (it.totalPrice || (it.unitPrice || 0) * (it.quantity || 1)), 0);

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom duration-200">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  Conciliação da Nota Fiscal
                </h3>
                <span className="text-xs text-slate-500">
                  Edite, adicione ou remova itens antes de salvar
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Receipt Info Card */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-850 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 bg-white dark:bg-slate-800 rounded-xl">
              <span className="text-slate-400 block text-[10px]">Supermercado</span>
              <strong className="text-slate-900 dark:text-slate-100 truncate block">
                {receiptData.storeName || 'Mercado'}
              </strong>
            </div>
            <div className="p-2 bg-white dark:bg-slate-800 rounded-xl">
              <span className="text-slate-400 block text-[10px]">Data</span>
              <strong className="text-slate-900 dark:text-slate-100 block">
                {formattedDate}
              </strong>
            </div>
            <div className="p-2 bg-white dark:bg-slate-800 rounded-xl">
              <span className="text-slate-400 block text-[10px]">Total Calculado</span>
              <strong className="text-emerald-600 dark:text-emerald-400 block">
                R$ {totalCalculated > 0 ? totalCalculated.toFixed(2) : effectiveReceiptTotal.toFixed(2)}
              </strong>
            </div>
          </div>

          {/* Price-Only Mode Toggle */}
          <div className="px-3.5 py-2.5 bg-amber-50/70 dark:bg-amber-950/25 border-b border-amber-200/70 dark:border-amber-900/50">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={priceOnlyMode}
                onChange={(e) => setPriceOnlyMode(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-amber-300"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <Tag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Apenas para cadastro de preços (fora do custo mensal)</span>
                </div>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 leading-snug mt-0.5">
                  {priceOnlyMode
                    ? 'Ativo: guarda os preços no catálogo sem somar nos gastos mensais e sem alterar sua lista de compras.'
                    : 'Ideal para compras em conjunto/viagem em que você só quer aproveitar os preços dos produtos.'}
                </p>
              </div>
            </label>
          </div>

          {/* Reconciliation Sections */}
          <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-6">
            {/* SEFAZ Portal / Chave de Acesso / AI Fallback Alert Banner */}
            {(receiptData.sefazPortalUrl ||
              receiptData.requiresManualItems ||
              matchedItems.length + unplannedItems.length === 0) && (
              <div className="p-4 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-2xl text-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5 text-xs">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Carregar Produtos da Nota Fiscal</span>
                    </span>
                    <p className="text-[11px] text-indigo-700 dark:text-indigo-400 leading-relaxed">
                      {receiptData.note ||
                        'O portal da SEFAZ exige validação de captcha ou está em manutenção. Tire 1 foto do cupom (ou envie o PDF) para extrair todos os produtos automaticamente com IA:'}
                    </p>
                  </div>
                  {(receiptData.sefazPortalUrl || receiptData.accessKey) && (
                    <button
                      type="button"
                      onClick={handleCopyKeyAndOpenSefaz}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[11px] font-bold shrink-0 inline-flex items-center gap-1.5 shadow-xs transition-colors"
                      title="Copia a chave e abre o portal da Fazenda"
                    >
                      {copiedKeySuccess ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span>Chave Copiada!</span>
                        </>
                      ) : (
                        <>
                          <span>Abrir SEFAZ</span>
                          <ExternalLink className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Direct Action Buttons for Item Import */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-indigo-100 dark:border-indigo-900/60">
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                  >
                    {isProcessingPhoto ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                        <span>{photoStatus || 'Lendo com IA...'}</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5" />
                        <span>📷 Foto ou PDF do Cupom (IA Automática)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPasteDrawerOpen((prev) => !prev)}
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 rounded-xl font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>{isPasteDrawerOpen ? 'Fechar Colagem' : '📋 Colar Tabela da SEFAZ'}</span>
                  </button>
                </div>

                {/* Collapsible / Inline Paste Box */}
                {isPasteDrawerOpen && (
                  <div className="space-y-2 pt-2 border-t border-indigo-200 dark:border-indigo-800 animate-in slide-in-from-top-2 duration-150">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Cole o texto ou tabela copiada da SEFAZ:</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (navigator.clipboard?.readText) {
                              const text = await navigator.clipboard.readText();
                              setPastedSefazText(text);
                            }
                          } catch {}
                        }}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5 font-medium"
                      >
                        <Clipboard className="w-3 h-3" />
                        <span>Colar da Área de Transferência</span>
                      </button>
                    </div>

                    <textarea
                      rows={4}
                      value={pastedSefazText}
                      onChange={(e) => setPastedSefazText(e.target.value)}
                      placeholder="Ex: SODA ANTARC LT (Código: 261688 ) Qtde.: 2 UN: un Vl. Unit.: 3,39 Vl. Total 6,78&#10;MANTA VELOUR CASAL T Qtde.: 1 UN: un Vl. Unit.: 59,99 Vl. Total 59,99..."
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-slate-200"
                    />

                    {pasteError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">{pasteError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsPasteDrawerOpen(false);
                          setPasteError(null);
                        }}
                        className="px-3 py-1.5 text-slate-500 hover:text-slate-700 text-xs font-semibold"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleImportPastedTable}
                        disabled={!pastedSefazText.trim()}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors shadow-xs flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Importar Produtos</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Add Button */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Acrescentar Item Manualmente</span>
              </button>
            </div>

            {/* 1. Matched Items (Comprados) */}
            <div className="space-y-2">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  1. Itens Comprados com Sucesso ({matchedItems.length})
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Estavam na sua lista e foram encontrados no cupom. Marcam a lista e atualizam os preços médios.
              </p>

              <div className="space-y-1.5 pt-1">
                {matchedItems.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">Nenhum item correspondente</p>
                ) : (
                  matchedItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 rounded-xl text-xs group"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <strong className="text-slate-800 dark:text-slate-200 block truncate">
                            {item.name}
                          </strong>
                          {item.manuallyLinked && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                              Vinculado
                            </span>
                          )}
                        </div>
                        {item.receiptName &&
                          item.receiptName.trim().toUpperCase() !== item.name.trim().toUpperCase() && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                              Na nota: {item.receiptName}
                            </span>
                          )}
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          {item.quantity} {item.unit} • Pago: R$ {(item.unitPrice || item.lastPrice || 0).toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white mr-0.5">
                          R$ {(item.totalPrice || (item.unitPrice || 0) * (item.quantity || 1)).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => unlinkReconciliationItem(prev, item.id))}
                          className="p-1 text-slate-400 hover:text-amber-600 rounded-lg transition-colors"
                          title="Desvincular item da nota e da lista"
                          aria-label="Desvincular item"
                        >
                          <Unlink2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1 text-slate-400 hover:text-emerald-600 rounded-lg transition-colors"
                          title="Editar Item"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                          title="Remover Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 2. Unbought Items (Deixou de Comprar) */}
            <div className="space-y-2">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wide">
                <AlertTriangle className="w-4 h-4" />
                <span>
                  2. Deixou de Comprar / Faltando ({unboughtItems.length})
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Você planejou comprar mas não constam automaticamente no cupom. Caso tenha comprado com outro nome, toque em <strong>Vincular à nota</strong>.
              </p>

              <div className="space-y-1.5 pt-1">
                {unboughtItems.length === 0 ? (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    ✨ Parabéns! Você comprou todos os itens planejados!
                  </p>
                ) : (
                  unboughtItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-2.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-xl text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                          {item.name} ({item.quantity} {item.unit})
                        </span>
                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                          Não vinculado
                        </span>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        {unplannedItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingTarget({ mode: 'from_unbought', item });
                              setLinkSearchQuery('');
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 transition-colors shadow-2xs"
                            title="Conectar este item da lista a um item da nota fiscal"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Vincular à nota</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                          title="Remover da Conciliação"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 3. Extra Purchases (Compras Extras) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
                  <PlusCircle className="w-4 h-4" />
                  <span>
                    3. Compras Extras / Fora da Lista ({unplannedItems.length})
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Itens na nota fiscal que não bateram com sua lista. Você pode vinculá-los a um item pendente da lista, editar ou incluir no catálogo:
              </p>

              <div className="space-y-1.5 pt-1">
                {unplannedItems.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">Nenhum item extra comprado</p>
                ) : (
                  unplannedItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 rounded-xl text-xs transition-colors"
                    >
                      <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
                        <input
                          type="checkbox"
                          checked={item.selectedAction !== 'ignore'}
                          onChange={() => handleToggleIncludeExtra(item.id)}
                          className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="truncate">
                          <strong className="text-slate-800 dark:text-slate-200 block truncate">
                            {item.name}
                          </strong>
                          <span className="text-[11px] text-indigo-700 dark:text-indigo-400">
                            {item.quantity} {item.unit} • Pago: R$ {(item.unitPrice || 0).toFixed(2)} • {item.category}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white mr-0.5">
                          R$ {(item.totalPrice || (item.unitPrice || 0) * (item.quantity || 1)).toFixed(2)}
                        </span>
                        {unboughtItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingTarget({ mode: 'from_unplanned', item });
                              setLinkSearchQuery('');
                            }}
                            className="px-2 py-1 bg-indigo-100 dark:bg-indigo-900/60 hover:bg-indigo-200 dark:hover:bg-indigo-800/70 text-indigo-700 dark:text-indigo-300 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-colors"
                            title="Conectar este item da nota a um item da sua lista"
                          >
                            <Link2 className="w-3 h-3" />
                            <span className="hidden sm:inline">Vincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1 text-slate-400 hover:text-indigo-600 rounded-lg transition-colors"
                          title="Editar Item"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                          title="Remover Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Footer Action */}
          <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancelar
            </button>

            <button
              onClick={handleFinalConfirm}
              disabled={isApplying}
              className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center space-x-2 transition-all"
            >
              <span>
                {isApplying
                  ? 'Atualizando Compras...'
                  : priceOnlyMode
                    ? 'Salvar Preços (Fora do Custo)'
                    : 'Confirmar & Atualizar Preços'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Item Edit / Add Modal Dialog */}
      {(itemToEdit || isNewItemModalOpen) && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {itemToEdit ? 'Editar Item da Nota' : 'Acrescentar Novo Item'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setItemToEdit(null);
                  setIsNewItemModalOpen(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItemForm} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Nome do Produto
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Ex: ARROZ TIO JOAO 5KG"
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs uppercase focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Quantidade
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    placeholder="1"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Unidade
                  </label>
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="un">un (Unidade)</option>
                    <option value="kg">kg (Quilo)</option>
                    <option value="g">g (Grama)</option>
                    <option value="l">l (Litro)</option>
                    <option value="pct">pct (Pacote)</option>
                    <option value="cx">cx (Caixa)</option>
                    <option value="dz">dz (Dúzia)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Preço Unitário (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Categoria
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as ProductCategory)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs flex justify-between items-center font-bold">
                <span className="text-slate-500">Valor Total do Item:</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  R$ {((parseFloat(editQty.replace(',', '.')) || 1) * (parseFloat(editPrice.replace(',', '.')) || 0)).toFixed(2)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setItemToEdit(null);
                    setIsNewItemModalOpen(false);
                  }}
                  className="px-3.5 py-2 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center space-x-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Item</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Item-to-Receipt Link Picker Modal */}
      {linkingTarget && (() => {
        const isFromUnbought = linkingTarget.mode === 'from_unbought';
        const candidates = isFromUnbought ? unplannedItems : unboughtItems;
        const normalizedQuery = linkSearchQuery
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();

        const filteredCandidates = candidates.filter((cand) => {
          if (!normalizedQuery) return true;
          const normalizedName = cand.name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
          return normalizedName.includes(normalizedQuery);
        });

        return (
          <div
            onClick={() => setLinkingTarget(null)}
            className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom duration-150"
            >
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {isFromUnbought
                        ? 'Conectar item da lista à nota'
                        : 'Conectar item da nota à lista'}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-1">
                    {linkingTarget.item.name}
                    {!isFromUnbought && linkingTarget.item.unitPrice
                      ? ` • R$ ${linkingTarget.item.unitPrice.toFixed(2)}`
                      : ` • ${linkingTarget.item.quantity} ${linkingTarget.item.unit}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setLinkingTarget(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 border-b border-slate-100 dark:border-slate-800">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={linkSearchQuery}
                    onChange={(e) => setLinkSearchQuery(e.target.value)}
                    placeholder={
                      isFromUnbought
                        ? 'Buscar item na nota fiscal...'
                        : 'Buscar item na sua lista...'
                    }
                    autoFocus
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="p-3 overflow-y-auto flex-1 space-y-1.5">
                {filteredCandidates.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">
                    {isFromUnbought
                      ? 'Nenhum item correspondente na nota fiscal.'
                      : 'Nenhum item pendente correspondente na lista.'}
                  </p>
                ) : (
                  filteredCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        setItems((prev) =>
                          linkListAndReceiptItems(
                            prev,
                            isFromUnbought ? linkingTarget.item.id : cand.id,
                            isFromUnbought ? cand.id : linkingTarget.item.id
                          )
                        );
                        setLinkingTarget(null);
                        setLinkSearchQuery('');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-slate-200/80 dark:border-slate-700/70 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <strong className="text-slate-900 dark:text-white block truncate">
                          {cand.name}
                        </strong>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {cand.quantity} {cand.unit}
                          {cand.unitPrice ? ` • R$ ${cand.unitPrice.toFixed(2)}` : ` • ${cand.category}`}
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold shrink-0">
                        Conectar
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Hidden File Input for Paper Receipt Photo or PDF */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Post-Purchase Alert Modal */}
      <PostPurchaseAlertModal
        isOpen={showPostAlert}
        unboughtItems={unboughtForAlert}
        onClose={() => {
          setShowPostAlert(false);
          onClose();
        }}
        onKeepForNextTrip={() => {
          setShowPostAlert(false);
          onClose();
        }}
        onCreateReminder={handleCreateReminderFromUnbought}
      />
    </>
  );
};
