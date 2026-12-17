import React, { useState, useEffect, useCallback } from 'react';
import {
  Warehouse,
  AlertTriangle,
  PlusCircle,
  X,
  Plus,
  Trash2,
  RotateCw,
  ArrowDownRight,
  ArrowUpRight,
  History,
  Scale,
  Calculator,
  CheckCircle2,
  Save,
  Search,
  Sparkles,
  TrendingUp,
  ClipboardCheck,
  Flame,
  Settings,
  Truck,
  ArrowLeftRight,
  Building2,
  Pencil,
} from 'lucide-react';
import { io } from 'socket.io-client';
import api from '../lib/axios';
import { cn, formatCurrency, formatDateTimeFull } from '../lib/utils';
import { mockProducts } from '../data/mockData';
import { SuccessModal, ErrorModal, WarningModal, ConfirmModal } from './ui/Modals';
import { StocktakeTab, WastageTab, InventorySettingsTab } from './StocktakeWastagePanel';
import { SuppliersTab, PurchaseOrdersTab, StockTransfersTab } from './ProcurementTransferPanel';

interface RecipeItemRow {
  ingredientId: string;
  quantity: number;
}

type MainInventoryTab =
  | 'STOCKS_BOM'
  | 'PROCUREMENT'
  | 'TRANSFERS'
  | 'AUDIT'
  | 'LEDGER_SETTINGS'
  | 'FORECAST';

export const InventoryManagement: React.FC<{
  branchId: string;
  user?: any;
  branches?: Array<{ id: string; code?: string; name: string }>;
}> = ({ branchId, user, branches = [] }) => {
  const [activeMainTab, setActiveMainTab] = useState<MainInventoryTab>('STOCKS_BOM');
  const [activeSubTab, setActiveSubTab] = useState<
    | 'STOCKS'
    | 'RECIPES'
    | 'PO'
    | 'SUPPLIERS'
    | 'TRANSFERS'
    | 'STOCKTAKE'
    | 'WASTAGE'
    | 'TRANSACTIONS'
    | 'SETTINGS'
    | 'FORECAST'
  >('STOCKS');
  const [ingredients, setIngredients] = useState<any[]>([]);
  const [stocks, setStocks] = useState<any[]>([]);
  const [lowStocks, setLowStocks] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [recipes, setRecipes] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>(mockProducts);
  const [toppings, setToppings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Tab AI Dự báo Nhập kho State
  const [forecastData, setForecastData] = useState<any | null>(null);
  const [isLoadingForecast, setIsLoadingForecast] = useState(false);
  const [isCreatingPoFromForecast, setIsCreatingPoFromForecast] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);

  // Bộ lọc Sổ cái Xuất - Nhập kho
  const [ledgerFilterType, setLedgerFilterType] = useState<
    'ALL' | 'ORDER' | 'PO_RECEIPT' | 'STOCKTAKE' | 'TRANSFER' | 'WASTAGE' | 'MANUAL'
  >('ALL');
  const [ledgerSearch, setLedgerSearch] = useState('');

  const handleSelectMainTab = (main: MainInventoryTab) => {
    setActiveMainTab(main);
    if (main === 'STOCKS_BOM') setActiveSubTab('STOCKS');
    else if (main === 'PROCUREMENT') setActiveSubTab('PO');
    else if (main === 'TRANSFERS') setActiveSubTab('TRANSFERS');
    else if (main === 'AUDIT') setActiveSubTab('STOCKTAKE');
    else if (main === 'LEDGER_SETTINGS') setActiveSubTab('TRANSACTIONS');
    else if (main === 'FORECAST') setActiveSubTab('FORECAST');
  };

  // Tab 2 (Thiết lập Công thức / BOM) State
  const [bomTargetType, setBomTargetType] = useState<'PRODUCT' | 'TOPPING'>('PRODUCT');
  const [selectedProductId, setSelectedProductId] = useState<string>('P1');
  const [selectedToppingId, setSelectedToppingId] = useState<string>('T1');
  const [productSearch, setProductSearch] = useState<string>('');
  const [bomRows, setBomRows] = useState<RecipeItemRow[]>([]);
  const [isSavingBom, setIsSavingBom] = useState<boolean>(false);

  const [showStockInModal, setShowStockInModal] = useState(false);
  const [showAddIngredientModal, setShowAddIngredientModal] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<any | null>(null);
  const [editIngredientForm, setEditIngredientForm] = useState({
    name: '',
    unit: 'g',
    minStockThreshold: '500',
    costPerUnit: '100',
    purchaseUnit: '',
    conversionFactor: '1',
    allowedVariancePercent: '',
    defaultSupplierId: '',
  });
  const [isUpdatingIngredient, setIsUpdatingIngredient] = useState(false);

  // Notification Modals
  const [successModal, setSuccessModal] = useState<{ title?: string; message: string; subMessage?: string } | null>(null);
  const [errorModal, setErrorModal] = useState<{ title?: string; error: string } | null>(null);
  const [warningModal, setWarningModal] = useState<{ title?: string; message: string } | null>(null);
  const [ingredientToDelete, setIngredientToDelete] = useState<{ id: string; name: string } | null>(null);

  const [stockInForm, setStockInForm] = useState({
    ingredientId: '',
    quantity: '',
    note: '',
  });

  const [addIngredientForm, setAddIngredientForm] = useState({
    name: '',
    unit: 'g',
    currentStock: '5000',
    minStockThreshold: '500',
    costPerUnit: '100',
    purchaseUnit: '',
    conversionFactor: '1',
    allowedVariancePercent: '',
    defaultSupplierId: '',
  });

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ingRes, stockRes, lowStockRes, txRes, recRes, prodRes, topRes, supRes] =
        await Promise.allSettled([
          api.get(`/inventory/ingredients?branchId=${branchId}`),
          api.get(`/inventory/stocks/${branchId}`),
          api.get(`/inventory/stocks/${branchId}/low`),
          api.get(`/inventory/logs?branchId=${branchId}&limit=100`),
          api.get('/inventory/recipes'),
          api.get('/products'),
          api.get('/toppings?includeInactive=true'),
          api.get('/inventory/suppliers'),
        ]);

      if (ingRes.status === 'fulfilled') {
        setIngredients(Array.isArray(ingRes.value.data) ? ingRes.value.data : []);
      }
      if (stockRes.status === 'fulfilled') {
        setStocks(Array.isArray(stockRes.value.data) ? stockRes.value.data : []);
      }
      if (lowStockRes.status === 'fulfilled') {
        setLowStocks(Array.isArray(lowStockRes.value.data) ? lowStockRes.value.data : []);
      }
      if (txRes.status === 'fulfilled') {
        setTransactions(Array.isArray(txRes.value.data) ? txRes.value.data : []);
      }
      if (recRes.status === 'fulfilled') {
        setRecipes(Array.isArray(recRes.value.data) ? recRes.value.data : []);
      }
      if (supRes.status === 'fulfilled') {
        setSuppliers(Array.isArray(supRes.value.data) ? supRes.value.data : []);
      }
      if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value.data) && prodRes.value.data.length > 0) {
        setProducts(prodRes.value.data);
      }
      if (topRes.status === 'fulfilled' && Array.isArray(topRes.value.data)) {
        setToppings(topRes.value.data);
        if (topRes.value.data.length > 0) {
          setSelectedToppingId((prev) =>
            topRes.value.data.some((t: any) => String(t.id) === String(prev))
              ? prev
              : String(topRes.value.data[0].id),
          );
        }
      }
    } catch (err) {
      console.error('Error fetching inventory data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [branchId]);

  const fetchAiForecast = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingForecast(true);
      setForecastError(null);
      try {
        const res = await api.post(
          '/reports/ai-inventory-forecast',
          {
            branchId: branchId && branchId !== 'ALL' ? branchId : '1',
            lookbackDays: 7,
            forceRefresh,
          },
          { timeout: 60000 },
        );
        setForecastData(res.data);
      } catch (err: any) {
        setForecastError(
          err?.response?.data?.message || 'Không thể tải dữ liệu AI dự báo nhập kho lúc này.',
        );
      } finally {
        setIsLoadingForecast(false);
      }
    },
    [branchId],
  );

  useEffect(() => {
    if (activeSubTab === 'FORECAST') {
      fetchAiForecast(false);
    }
  }, [activeSubTab, fetchAiForecast]);

  useEffect(() => {
    fetchData();

    const socket = io(
      import.meta.env.VITE_SOCKET_URL ||
      import.meta.env.VITE_API_GATEWAY_URL ||
      'http://localhost:3000',
      { transports: ['websocket', 'polling'] },
    );
    socket.emit('joinBranchRoom', String(branchId));

    const refreshAfterEvent = () => {
      setTimeout(() => {
        fetchData();
      }, 350);
    };

    socket.on('NEW_ORDER_CREATED', refreshAfterEvent);
    socket.on('QR_ORDER_UPDATED', refreshAfterEvent);
    socket.on('orderUpdated', refreshAfterEvent);
    socket.on('orderCancelled', refreshAfterEvent);
    socket.on('order:paid', refreshAfterEvent);
    socket.on('table:completed', refreshAfterEvent);

    return () => {
      socket.disconnect();
    };
  }, [branchId, fetchData]);

  // Khi người dùng chọn món hoặc topping ở cột trái Tab 2 -> nạp công thức hiện tại
  useEffect(() => {
    const targetKey =
      bomTargetType === 'PRODUCT'
        ? String(selectedProductId)
        : `TOPPING:${selectedToppingId}`;
    const preferredSize = bomTargetType === 'PRODUCT' ? 'M' : 'DEFAULT';

    const matchedRecipe =
      recipes.find(
        (r) => String(r.productId) === targetKey && r.size === preferredSize,
      ) || recipes.find((r) => String(r.productId) === targetKey);

    if (matchedRecipe && Array.isArray(matchedRecipe.items)) {
      setBomRows(
        matchedRecipe.items.map((it: any) => ({
          ingredientId: it.ingredientId,
          quantity: Number(it.quantityNeeded ?? it.quantity ?? 0),
        })),
      );
    } else {
      setBomRows([]);
    }
  }, [bomTargetType, selectedProductId, selectedToppingId, recipes]);

  const handleOpenQuickStockIn = (ingredientId?: string) => {
    setStockInForm({
      ingredientId: ingredientId || ingredients[0]?.id || '',
      quantity: '1000',
      note: 'Nhập bổ sung nguyên vật liệu',
    });
    setShowStockInModal(true);
  };

  const handleStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInForm.ingredientId || !stockInForm.quantity) {
      setWarningModal({
        title: 'Thông tin chưa đầy đủ',
        message: 'Vui lòng chọn nguyên liệu và nhập số lượng cần nhập kho!',
      });
      return;
    }

    try {
      await api.patch(`/inventory/ingredients/${stockInForm.ingredientId}/stock`, {
        branchId,
        changeAmount: parseFloat(stockInForm.quantity),
        type: 'MANUAL_IMPORT',
        note: stockInForm.note.trim() || 'Nhập kho bổ sung nguyên vật liệu',
      });
      setShowStockInModal(false);
      setStockInForm({ ingredientId: '', quantity: '', note: '' });
      fetchData();
      setSuccessModal({
        title: 'Nhập kho thành công',
        message: 'Đã cập nhật số lượng tồn kho và ghi nhận vào Lịch sử xuất - nhập kho!',
        subMessage: 'Dữ liệu số lượng tồn kho chi nhánh đã được đồng bộ tự động.',
      });
    } catch (err) {
      console.error(err);
      setErrorModal({
        title: 'Lỗi nhập kho',
        error: 'Có lỗi xảy ra khi nhập kho. Vui lòng thử lại sau!',
      });
    }
  };

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = addIngredientForm.name.trim();
    if (!trimmedName) {
      setWarningModal({
        title: 'Thông tin chưa đầy đủ',
        message: 'Vui lòng nhập tên nguyên liệu mới!',
      });
      return;
    }

    try {
      await api.post('/inventory/ingredients', {
        name: trimmedName,
        unit: addIngredientForm.unit.trim(),
        currentStock: parseFloat(addIngredientForm.currentStock) || 0,
        minStock: parseFloat(addIngredientForm.minStockThreshold) || 0,
        minStockThreshold: parseFloat(addIngredientForm.minStockThreshold) || 0,
        costPerUnit: parseFloat(addIngredientForm.costPerUnit) || 0,
        purchaseUnit: addIngredientForm.purchaseUnit.trim() || null,
        conversionFactor: Math.max(0.0001, parseFloat(addIngredientForm.conversionFactor) || 1),
        allowedVariancePercent:
          addIngredientForm.allowedVariancePercent.trim() !== ''
            ? parseFloat(addIngredientForm.allowedVariancePercent)
            : null,
        defaultSupplierId: addIngredientForm.defaultSupplierId || null,
      });
      setShowAddIngredientModal(false);
      setAddIngredientForm({
        name: '',
        unit: 'g',
        currentStock: '5000',
        minStockThreshold: '500',
        costPerUnit: '100',
        purchaseUnit: '',
        conversionFactor: '1',
        allowedVariancePercent: '',
        defaultSupplierId: '',
      });
      fetchData();
      setSuccessModal({
        title: 'Thêm nguyên liệu thành công',
        message: `Nguyên liệu "${trimmedName}" đã được lưu vào hệ thống!`,
        subMessage: 'Bạn có thể gắn nguyên liệu này vào công thức món ăn ngay bây giờ.',
      });
    } catch (err) {
      console.error(err);
      setErrorModal({
        title: 'Lỗi thêm nguyên liệu',
        error: 'Có lỗi xảy ra khi thêm nguyên liệu mới. Vui lòng thử lại!',
      });
    }
  };

  const handleOpenEditIngredient = (item: any) => {
    setEditingIngredient(item);
    setEditIngredientForm({
      name: item.name || '',
      unit: item.unit || 'g',
      minStockThreshold: String(item.minThreshold ?? 0),
      costPerUnit: String(item.costPerUnit ?? 0),
      purchaseUnit: item.purchaseUnit || '',
      conversionFactor: String(item.conversionFactor ?? 1),
      allowedVariancePercent:
        item.allowedVariancePercent !== null && item.allowedVariancePercent !== undefined
          ? String(item.allowedVariancePercent)
          : '',
      defaultSupplierId: item.defaultSupplierId || '',
    });
  };

  const handleUpdateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIngredient) return;
    const trimmedName = editIngredientForm.name.trim();
    if (!trimmedName) return;
    setIsUpdatingIngredient(true);
    try {
      const minThresholdNum = Math.max(0, parseFloat(editIngredientForm.minStockThreshold) || 0);
      const costNum = Math.max(0, parseFloat(editIngredientForm.costPerUnit) || 0);
      const convFactorNum = Math.max(0.0001, parseFloat(editIngredientForm.conversionFactor) || 1);
      const allowedVarRaw = editIngredientForm.allowedVariancePercent.trim();
      await api.put(`/inventory/ingredients/${editingIngredient.id}`, {
        name: trimmedName,
        unit: editIngredientForm.unit.trim() || editingIngredient.unit,
        minStock: minThresholdNum,
        minStockThreshold: minThresholdNum,
        costPerUnit: costNum,
        purchaseUnit: editIngredientForm.purchaseUnit.trim() || null,
        conversionFactor: convFactorNum,
        allowedVariancePercent: allowedVarRaw === '' ? null : Math.max(0, parseFloat(allowedVarRaw) || 0),
        defaultSupplierId: editIngredientForm.defaultSupplierId || null,
      });
      setEditingIngredient(null);
      await fetchData();
      setSuccessModal({
        title: 'Cập nhật nguyên liệu thành công',
        message: `Đã lưu thông tin & cấu hình NCC/UoM cho "${trimmedName}".`,
      });
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message || err?.message || 'Không thể cập nhật nguyên liệu!';
      setErrorModal({
        title: 'Lỗi cập nhật nguyên liệu',
        error: Array.isArray(serverMsg) ? serverMsg.join(', ') : String(serverMsg),
      });
    } finally {
      setIsUpdatingIngredient(false);
    }
  };

  const handleDeleteIngredient = async () => {
    if (!ingredientToDelete) return;
    try {
      await api.delete(`/inventory/ingredients/${ingredientToDelete.id}`);
      setSuccessModal({
        title: 'Đã xóa nguyên liệu',
        message: `Đã xóa nguyên liệu "${ingredientToDelete.name}" thành công!`,
        subMessage: 'Dữ liệu kho và danh sách nguyên liệu đã được cập nhật.',
      });
      setIngredientToDelete(null);
      fetchData();
    } catch (err: any) {
      console.error(err);
      const serverMessage =
        err?.response?.data?.message ||
        err?.message ||
        'Có lỗi xảy ra khi xóa nguyên liệu!';
      setErrorModal({
        title: 'Không thể xóa nguyên liệu',
        error: serverMessage,
      });
      setIngredientToDelete(null);
    }
  };

  // --- Xử lý Thiết lập Công thức (BOM) ở Tab 2 ---
  const handleAddBomRow = () => {
    if (ingredients.length === 0) return;
    const unused =
      ingredients.find(
        (ing) => !bomRows.some((r) => r.ingredientId === ing.id),
      ) || ingredients[0];

    setBomRows((prev) => [
      ...prev,
      {
        ingredientId: unused.id,
        quantity: 20,
      },
    ]);
  };

  const handleChangeBomIngredient = (idx: number, ingredientId: string) => {
    setBomRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, ingredientId } : r)),
    );
  };

  const handleChangeBomQuantity = (idx: number, val: string) => {
    const num = Math.max(0, parseFloat(val) || 0);
    setBomRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, quantity: num } : r)),
    );
  };

  const handleRemoveBomRow = (idx: number) => {
    setBomRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveBomRecipe = async () => {
    const isTopping = bomTargetType === 'TOPPING';
    const targetKey = isTopping
      ? `TOPPING:${selectedToppingId}`
      : selectedProductId;
    if (!targetKey) return;
    setIsSavingBom(true);
    try {
      await api.put(`/inventory/recipes/${encodeURIComponent(targetKey)}`, {
        ...(isTopping ? { size: 'DEFAULT' } : {}),
        items: bomRows.filter((r) => r.ingredientId && r.quantity > 0),
      });
      await fetchData();
      const targetName = isTopping
        ? toppings.find((t) => String(t.id) === String(selectedToppingId))?.name ||
          selectedToppingId
        : products.find((p) => String(p.id) === String(selectedProductId))?.name ||
          selectedProductId;
      setSuccessModal({
        title: 'Lưu công thức thành công',
        message: `Đã cập nhật công thức định lượng cho ${isTopping ? 'topping' : 'món'} "${targetName}"!`,
        subMessage: 'Hệ thống sẽ tự động trừ kho theo định lượng mới khi có đơn hàng.',
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.message || 'Không thể lưu công thức định lượng.';
      setErrorModal({
        title: 'Lỗi lưu công thức',
        error: Array.isArray(msg) ? msg.join(', ') : String(msg),
      });
    } finally {
      setIsSavingBom(false);
    }
  };

  const inventoryData = ingredients.map((ingredient) => {
    const stock = stocks.find((s) => s.ingredientId === ingredient.id);
    const currentQty =
      stock !== undefined
        ? Number(stock.currentQuantity ?? 0)
        : Number(ingredient.currentStock ?? 0);
    const minVal = Number(ingredient.minStock || ingredient.minStockThreshold || 0);
    const branchWac = Number(stock?.averageCost || ingredient.averageCost || ingredient.costPerUnit || 0);
    const defaultSupplier = ingredient.defaultSupplierId
      ? suppliers.find((s) => String(s.id) === String(ingredient.defaultSupplierId))
      : null;
    return {
      id: ingredient.id,
      name: ingredient.name,
      unit: ingredient.unit,
      quantity: currentQty,
      minThreshold: minVal,
      costPerUnit: Number(ingredient.costPerUnit || 0),
      averageCost: branchWac,
      purchaseUnit: ingredient.purchaseUnit || null,
      conversionFactor: Number(ingredient.conversionFactor || 1),
      allowedVariancePercent:
        ingredient.allowedVariancePercent !== null && ingredient.allowedVariancePercent !== undefined
          ? Number(ingredient.allowedVariancePercent)
          : null,
      defaultSupplierId: ingredient.defaultSupplierId || null,
      defaultSupplierName: defaultSupplier ? `${defaultSupplier.code} — ${defaultSupplier.name}` : null,
    };
  });

  const getIngById = (id: string) => ingredients.find((i) => i.id === id);

  const selectedProductObj = products.find(
    (p) => String(p.id) === String(selectedProductId),
  );
  const selectedToppingObj = toppings.find(
    (t) => String(t.id) === String(selectedToppingId),
  );
  const activeBomTarget =
    bomTargetType === 'PRODUCT'
      ? selectedProductObj
        ? {
            id: String(selectedProductObj.id),
            name: selectedProductObj.name,
            price: Number(selectedProductObj.basePrice || 0),
          }
        : null
      : selectedToppingObj
        ? {
            id: String(selectedToppingObj.id),
            name: selectedToppingObj.name,
            price: Number(selectedToppingObj.price || 0),
          }
        : null;

  const estimatedCogs = bomRows.reduce((sum, r) => {
    const ing = getIngById(r.ingredientId);
    const cost = Number(ing?.costPerUnit || 0);
    return sum + Math.round(Number(r.quantity || 0) * cost);
  }, 0);

  const sellPrice = Number(activeBomTarget?.price || 0);
  const estimatedProfit = Math.max(0, sellPrice - estimatedCogs);
  const profitMarginPct =
    sellPrice > 0 ? Math.round((estimatedProfit / sellPrice) * 100) : 0;

  const hasRecipeForProduct = (pid: string) => {
    return recipes.some(
      (r) =>
        String(r.productId) === String(pid) &&
        Array.isArray(r.items) &&
        r.items.length > 0,
    );
  };

  const hasRecipeForTopping = (tid: string) =>
    hasRecipeForProduct(`TOPPING:${tid}`);

  const filteredToppingsForBom = toppings.filter((t) => {
    if (!productSearch.trim()) return true;
    const q = productSearch.trim().toLowerCase();
    return (
      String(t.name || '').toLowerCase().includes(q) ||
      String(t.id || '').toLowerCase().includes(q)
    );
  });

  const filteredProductsForBom = products.filter((p) => {
    if (!productSearch.trim()) return true;
    const q = productSearch.trim().toLowerCase();
    return (
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.id || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 p-6 overflow-y-auto bg-zinc-50">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 flex items-center gap-2.5">
            <Warehouse className="text-emerald-600" size={26} />
            Quản lý Kho & Thiết lập Công thức Định lượng (BOM)
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Quản lý tồn kho nguyên vật liệu, thiết lập định lượng tiêu hao (Recipe / BOM), tính giá vốn (COGS) và theo dõi lịch sử trừ/hoàn kho tự động
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchData}
            disabled={isLoading}
            className="px-4 py-2 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 hover:bg-zinc-100 flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <RotateCw size={14} className={cn(isLoading && 'animate-spin text-blue-600')} />
            <span>{isLoading ? 'Đang tải...' : 'Làm mới'}</span>
          </button>
          <button
            onClick={() => setShowAddIngredientModal(true)}
            className="px-4 py-2 bg-white border border-blue-200 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus size={15} /> Thêm nguyên liệu mới
          </button>
          <button
            onClick={() => handleOpenQuickStockIn()}
            className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <PlusCircle size={15} /> Nhập thêm kho
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <div className="bg-white p-5 rounded-2xl border border-zinc-200 shadow-xs flex items-center gap-4">
          <div className="p-3.5 bg-emerald-50 text-emerald-600 rounded-xl">
            <Warehouse size={24} />
          </div>
          <div>
            <p className="text-zinc-500 text-xs font-bold uppercase">Tổng mặt hàng nguyên liệu</p>
            <p className="text-2xl font-black text-zinc-900">{ingredients.length}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-red-200 shadow-xs flex items-center gap-4">
          <div className="p-3.5 bg-red-50 text-red-600 rounded-xl">
            <AlertTriangle size={24} />
          </div>
          <div>
            <p className="text-red-600 text-xs font-bold uppercase">Cảnh báo sắp hết / Hết hàng</p>
            <p className="text-2xl font-black text-red-600">{lowStocks.length}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-blue-200 shadow-xs flex items-center gap-4">
          <div className="p-3.5 bg-blue-50 text-blue-600 rounded-xl">
            <History size={24} />
          </div>
          <div>
            <p className="text-blue-600 text-xs font-bold uppercase">Lịch sử xuất - nhập kho</p>
            <p className="text-2xl font-black text-blue-600">{transactions.length} lượt</p>
          </div>
        </div>
      </div>

      {/* 6 Main Tabs Switcher + Sub-tab Strip */}
      <div className="bg-white p-2.5 rounded-2xl border border-zinc-200 shadow-xs mb-5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectMainTab('STOCKS_BOM')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'STOCKS_BOM'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
            )}
          >
            <Warehouse size={15} />
            <span>1. Tồn kho & Công thức</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMainTab('PROCUREMENT')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'PROCUREMENT'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100',
            )}
          >
            <Truck size={15} />
            <span>2. Nhập hàng (NCC & PO)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMainTab('TRANSFERS')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'TRANSFERS'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100',
            )}
          >
            <ArrowLeftRight size={15} />
            <span>3. Chuyển kho</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMainTab('AUDIT')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'AUDIT'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100',
            )}
          >
            <ClipboardCheck size={15} />
            <span>4. Kiểm kê & Xuất hủy</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMainTab('LEDGER_SETTINGS')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'LEDGER_SETTINGS'
                ? 'bg-zinc-800 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200',
            )}
          >
            <History size={15} />
            <span>5. Sổ cái & Chính sách</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMainTab('FORECAST')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer',
              activeMainTab === 'FORECAST'
                ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100',
            )}
          >
            <Sparkles size={15} />
            <span>6. AI Dự báo</span>
          </button>
        </div>

        {/* Sub-tab Strip */}
        {activeMainTab === 'STOCKS_BOM' && (
          <div className="flex items-center gap-2 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('STOCKS')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'STOCKS' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Warehouse size={13} /> Tồn kho nguyên liệu ({inventoryData.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('RECIPES')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'RECIPES' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Scale size={13} /> Thiết lập Công thức (BOM)
            </button>
          </div>
        )}

        {activeMainTab === 'PROCUREMENT' && (
          <div className="flex items-center gap-2 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('PO')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'PO' ? 'bg-teal-50 text-teal-700 border border-teal-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Truck size={13} /> Đơn nhập hàng (PO & Nhận hàng WAC)
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('SUPPLIERS')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'SUPPLIERS' ? 'bg-teal-50 text-teal-700 border border-teal-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Building2 size={13} /> Nhà cung cấp ({suppliers.length})
            </button>
          </div>
        )}

        {activeMainTab === 'AUDIT' && (
          <div className="flex items-center gap-2 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('STOCKTAKE')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'STOCKTAKE' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <ClipboardCheck size={13} /> Kiểm kê kho (chống trừ đúp countedAt)
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('WASTAGE')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'WASTAGE' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Flame size={13} /> Xuất hủy / Hao hụt
            </button>
          </div>
        )}

        {activeMainTab === 'LEDGER_SETTINGS' && (
          <div className="flex items-center gap-2 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('TRANSACTIONS')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'TRANSACTIONS' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <History size={13} /> Sổ cái Xuất - Nhập kho ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('SETTINGS')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer',
                activeSubTab === 'SETTINGS' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              <Settings size={13} /> Chính sách kho (Động)
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: TỒN KHO NGUYÊN LIỆU                                            */}
      {/* ===================================================================== */}
      {activeSubTab === 'STOCKS' && (
        <div className="bg-white rounded-2xl shadow-sm border border-zinc-200 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-100 text-zinc-600 font-semibold border-b border-zinc-200 text-xs uppercase">
              <tr>
                <th className="px-6 py-4">Tên nguyên liệu</th>
                <th className="px-6 py-4">Tồn kho hiện tại</th>
                <th className="px-6 py-4">Đơn vị</th>
                <th className="px-6 py-4">Mức cảnh báo tối thiểu</th>
                <th className="px-6 py-4">Giá vốn WAC / ĐV</th>
                <th className="px-6 py-4">Trạng thái</th>
                <th className="px-6 py-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {isLoading && inventoryData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-zinc-500">
                    Đang tải dữ liệu tồn kho...
                  </td>
                </tr>
              ) : inventoryData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-zinc-500">
                    Kho trống
                  </td>
                </tr>
              ) : (
                inventoryData.map((item) => {
                  const isOut = Number(item.quantity) <= 0;
                  const isLow = Number(item.quantity) <= Number(item.minThreshold);
                  return (
                    <tr key={item.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold text-zinc-800">{item.name}</div>
                        {(item.purchaseUnit || item.allowedVariancePercent !== null || item.defaultSupplierName) && (
                          <div className="text-[11px] text-zinc-400 mt-0.5 flex flex-wrap gap-2">
                            {item.purchaseUnit && (
                              <span>
                                ĐV mua: 1 {item.purchaseUnit} = {item.conversionFactor.toLocaleString('vi-VN')} {item.unit}
                              </span>
                            )}
                            {item.allowedVariancePercent !== null && (
                              <span className="text-amber-700 font-semibold">
                                Ngưỡng lệch: ±{item.allowedVariancePercent}%
                              </span>
                            )}
                            {item.defaultSupplierName && (
                              <span className="text-blue-600 font-semibold">
                                NCC: {item.defaultSupplierName}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        className={cn(
                          'px-6 py-4 font-black text-base',
                          isOut
                            ? 'text-red-600'
                            : isLow
                              ? 'text-amber-600'
                              : 'text-zinc-900',
                        )}
                      >
                        {item.quantity.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-6 py-4 text-zinc-500 font-semibold">{item.unit}</td>
                      <td className="px-6 py-4 text-zinc-500">
                        {item.minThreshold.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-6 py-4 text-zinc-700 font-semibold text-xs">
                        <div>{formatCurrency(item.averageCost)} / {item.unit}</div>
                        <div className="text-[10px] text-zinc-400 font-normal">WAC chi nhánh</div>
                      </td>
                      <td className="px-6 py-4">
                        {isOut ? (
                          <span className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-xs font-black inline-flex items-center gap-1">
                            <AlertTriangle size={12} /> Hết hàng (0)
                          </span>
                        ) : isLow ? (
                          <span className="px-2.5 py-1 bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-xs font-bold inline-flex items-center gap-1">
                            <AlertTriangle size={12} /> Sắp hết hàng
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold inline-block">
                            Đầy đủ
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenQuickStockIn(item.id)}
                            className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Plus size={13} /> Nhập thêm kho
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditIngredient(item)}
                            title={`Sửa ${item.name} & gán NCC mặc định`}
                            className="p-2 text-zinc-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors inline-flex items-center justify-center cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() =>
                              setIngredientToDelete({ id: item.id, name: item.name })
                            }
                            title={`Xóa ${item.name}`}
                            className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: THIẾT LẬP CÔNG THỨC (ĐỊNH LƯỢNG MÓN - RECIPE / BOM)             */}
      {/* ===================================================================== */}
      {activeSubTab === 'RECIPES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* CỘT TRÁI (5/12): Danh sách các món ăn/đồ uống */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col h-[620px] overflow-hidden">
            <div className="p-4 border-b border-zinc-200 bg-zinc-50/70 space-y-2.5">
              <div className="flex bg-zinc-200/70 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setBomTargetType('PRODUCT')}
                  className={cn(
                    'flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    bomTargetType === 'PRODUCT'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900',
                  )}
                >
                  Món chính ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBomTargetType('TOPPING')}
                  className={cn(
                    'flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    bomTargetType === 'TOPPING'
                      ? 'bg-white text-zinc-900 shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900',
                  )}
                >
                  Topping ({toppings.length})
                </button>
              </div>

              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-zinc-900">
                  {bomTargetType === 'PRODUCT'
                    ? 'Danh sách Món ăn / Đồ uống'
                    : 'Danh sách Topping'}
                </h3>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  {bomTargetType === 'PRODUCT'
                    ? `${products.filter((p) => hasRecipeForProduct(p.id)).length}/${products.length}`
                    : `${toppings.filter((t) => hasRecipeForTopping(t.id)).length}/${toppings.length}`}{' '}
                  đã có công thức
                </span>
              </div>

              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={
                    bomTargetType === 'PRODUCT'
                      ? 'Tìm kiếm món ăn theo tên hoặc mã...'
                      : 'Tìm kiếm topping theo tên hoặc mã...'
                  }
                  className="w-full pl-8 pr-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 p-2">
              {bomTargetType === 'PRODUCT'
                ? filteredProductsForBom.map((prod) => {
                    const isSelected = String(prod.id) === String(selectedProductId);
                    const configured = hasRecipeForProduct(prod.id);

                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => setSelectedProductId(String(prod.id))}
                        className={cn(
                          'w-full p-3 rounded-xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer',
                          isSelected
                            ? 'bg-blue-50 border border-blue-300 shadow-2xs'
                            : 'hover:bg-zinc-50 border border-transparent',
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-xl object-cover bg-zinc-100 shrink-0 border border-zinc-200"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-xs sm:text-sm text-zinc-900 truncate">
                              {prod.name}
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-0.5">
                              Mã: <strong>#{prod.id}</strong> • Giá bán:{' '}
                              <strong className="text-blue-600">
                                {formatCurrency(prod.basePrice)}
                              </strong>
                            </div>
                          </div>
                        </div>

                        {configured ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            <CheckCircle2 size={12} /> Đã có công thức
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                            Chưa thiết lập
                          </span>
                        )}
                      </button>
                    );
                  })
                : filteredToppingsForBom.map((top) => {
                    const isSelected = String(top.id) === String(selectedToppingId);
                    const configured = hasRecipeForTopping(top.id);

                    return (
                      <button
                        key={top.id}
                        type="button"
                        onClick={() => setSelectedToppingId(String(top.id))}
                        className={cn(
                          'w-full p-3 rounded-xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer',
                          isSelected
                            ? 'bg-blue-50 border border-blue-300 shadow-2xs'
                            : 'hover:bg-zinc-50 border border-transparent',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-zinc-900 truncate">
                            {top.name}
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5">
                            Mã: <strong>#{top.id}</strong> • Giá thêm:{' '}
                            <strong className="text-blue-600">
                              +{formatCurrency(Number(top.price || 0))}
                            </strong>
                          </div>
                        </div>

                        {configured ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            <CheckCircle2 size={12} /> Đã có công thức
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                            Chưa thiết lập
                          </span>
                        )}
                      </button>
                    );
                  })}
            </div>
          </div>

          {/* CỘT PHẢI (7/12): Chỉnh sửa định lượng nguyên liệu & Tính giá vốn COGS */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col h-[620px] overflow-hidden">
            {activeBomTarget ? (
              <>
                <div className="px-6 py-4 bg-zinc-900 text-white flex items-center justify-between shrink-0">
                  <div>
                    <div className="text-xs text-emerald-400 font-bold uppercase tracking-wider">
                      {bomTargetType === 'PRODUCT'
                        ? 'Thiết lập Công thức Định lượng (BOM)'
                        : 'Thiết lập Định lượng Topping (BOM)'}
                    </div>
                    <h3 className="text-lg font-extrabold mt-0.5">
                      {activeBomTarget.name} (#{activeBomTarget.id})
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddBomRow}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus size={15} />
                    <span>Thêm nguyên liệu vào công thức</span>
                  </button>
                </div>

                {/* Danh sách nguyên liệu trong công thức */}
                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                  {bomRows.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-zinc-200 rounded-2xl">
                      <Scale size={36} className="text-zinc-300 mb-2" />
                      <p className="text-sm font-bold text-zinc-700">
                        Chưa có nguyên liệu nào trong công thức của món này
                      </p>
                      <p className="text-xs text-zinc-400 mt-1 max-w-sm">
                        Nhấn nút &ldquo;+ Thêm nguyên liệu vào công thức&rdquo; ở góc phải phía trên để chọn nguyên vật liệu và định lượng tiêu hao.
                      </p>
                    </div>
                  ) : (
                    bomRows.map((row, idx) => {
                      const ing = getIngById(row.ingredientId);
                      const costPerUnit = Number(ing?.costPerUnit || 0);
                      const lineCost = Math.round(Number(row.quantity || 0) * costPerUnit);

                      return (
                        <div
                          key={idx}
                          className="p-3.5 bg-zinc-50 border border-zinc-200 rounded-2xl flex flex-wrap sm:flex-nowrap items-center gap-3 hover:border-blue-300 transition-colors"
                        >
                          <div className="flex-1 min-w-[210px]">
                            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                              Nguyên vật liệu #{idx + 1}
                            </label>
                            <select
                              value={row.ingredientId}
                              onChange={(e) =>
                                handleChangeBomIngredient(idx, e.target.value)
                              }
                              className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-xl text-xs font-bold text-zinc-800 focus:outline-none focus:border-blue-500"
                            >
                              {ingredients.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} ({i.unit}) — Giá vốn:{' '}
                                  {formatCurrency(Number(i.costPerUnit || 0))}/{i.unit}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="w-36">
                            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                              Định lượng tiêu hao
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={row.quantity}
                                onChange={(e) =>
                                  handleChangeBomQuantity(idx, e.target.value)
                                }
                                className="w-full pl-3 pr-11 py-2 bg-white border border-zinc-300 rounded-xl text-xs font-black text-blue-700 focus:outline-none focus:border-blue-500"
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-400">
                                {ing?.unit || ''}
                              </span>
                            </div>
                          </div>

                          <div className="w-28 text-right">
                            <span className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                              Giá vốn dòng
                            </span>
                            <span className="text-xs font-extrabold text-zinc-900">
                              {formatCurrency(lineCost)}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveBomRow(idx)}
                            title="Xóa nguyên liệu khỏi công thức"
                            className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer self-end mb-0.5"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Khung tính nhẩm Giá vốn (COGS) & Nút Lưu công thức */}
                <div className="p-5 bg-zinc-50 border-t border-zinc-200 space-y-4 shrink-0">
                  <div className="grid grid-cols-3 gap-3 p-3.5 bg-white rounded-2xl border border-zinc-200">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-zinc-400 block">
                        Giá bán cơ sở
                      </span>
                      <span className="text-base font-black text-zinc-900">
                        {formatCurrency(sellPrice)}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                        <Calculator size={12} /> Giá vốn (COGS)
                      </span>
                      <span className="text-base font-black text-emerald-600">
                        {formatCurrency(estimatedCogs)}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase text-blue-700 block">
                        Lãi gộp ước tính ({profitMarginPct}%)
                      </span>
                      <span className="text-base font-black text-blue-600">
                        {formatCurrency(estimatedProfit)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">
                      {bomTargetType === 'PRODUCT'
                        ? '* Tự động suy luận định lượng cho Size S (x0.8), Size M (x1.0) và Size L (x1.3).'
                        : '* Định lượng áp dụng cho mỗi 1 phần topping khách chọn thêm trong đơn hàng.'}
                    </span>
                    <button
                      type="button"
                      disabled={isSavingBom}
                      onClick={handleSaveBomRecipe}
                      className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-md transition-all cursor-pointer active:scale-95"
                    >
                      <Save size={16} />
                      <span>{isSavingBom ? 'Đang lưu...' : 'Lưu công thức'}</span>
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: LỊCH SỬ XUẤT - NHẬP KHO (STOCK TRANSACTIONS LOG)               */}
      {/* ===================================================================== */}
      {activeSubTab === 'TRANSACTIONS' && (() => {
        const resolveLedgerGroup = (tx: any): string => {
          const ref = String(tx.referenceType || '').toUpperCase();
          if (ref && ['ORDER', 'PO_RECEIPT', 'STOCKTAKE', 'TRANSFER', 'WASTAGE', 'MANUAL'].includes(ref)) {
            return ref;
          }
          const t = String(tx.type || '').toUpperCase();
          if (t.startsWith('ORDER_')) return 'ORDER';
          if (t === 'PO_RECEIPT') return 'PO_RECEIPT';
          if (t === 'STOCKTAKE_ADJUST') return 'STOCKTAKE';
          if (t.startsWith('TRANSFER_')) return 'TRANSFER';
          if (t === 'WASTAGE') return 'WASTAGE';
          return 'MANUAL';
        };

        const groupCounts: Record<string, number> = {
          ALL: transactions.length,
          ORDER: 0,
          PO_RECEIPT: 0,
          STOCKTAKE: 0,
          TRANSFER: 0,
          WASTAGE: 0,
          MANUAL: 0,
        };
        for (const tx of transactions) {
          const g = resolveLedgerGroup(tx);
          if (g in groupCounts) groupCounts[g] += 1;
        }

        const q = ledgerSearch.trim().toLowerCase();
        const filteredTransactions = transactions.filter((tx: any) => {
          if (ledgerFilterType !== 'ALL' && resolveLedgerGroup(tx) !== ledgerFilterType) {
            return false;
          }
          if (q) {
            const name = String(tx.itemName || getIngById(tx.itemId)?.name || '').toLowerCase();
            const note = String(tx.note || '').toLowerCase();
            const code = String(tx.orderCode || tx.referenceId || '').toLowerCase();
            if (!name.includes(q) && !note.includes(q) && !code.includes(q)) return false;
          }
          return true;
        });

        const filterButtons: Array<{
          key: 'ALL' | 'ORDER' | 'PO_RECEIPT' | 'STOCKTAKE' | 'TRANSFER' | 'WASTAGE' | 'MANUAL';
          label: string;
        }> = [
          { key: 'ALL', label: 'Tất cả' },
          { key: 'ORDER', label: 'Bán hàng (ORDER)' },
          { key: 'PO_RECEIPT', label: 'Nhập PO' },
          { key: 'STOCKTAKE', label: 'Kiểm kê' },
          { key: 'TRANSFER', label: 'Chuyển kho' },
          { key: 'WASTAGE', label: 'Xuất hủy' },
          { key: 'MANUAL', label: 'Thủ công' },
        ];

        return (
        <div className="bg-white rounded-2xl shadow-sm border border-zinc-200 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 bg-zinc-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {filterButtons.map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => setLedgerFilterType(btn.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border',
                    ledgerFilterType === btn.key
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100',
                  )}
                >
                  {btn.label} ({groupCounts[btn.key] || 0})
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Tìm tên nguyên liệu, ghi chú..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-100 text-zinc-600 font-semibold border-b border-zinc-200 text-xs uppercase">
              <tr>
                <th className="px-4 py-3.5">Thời gian</th>
                <th className="px-4 py-3.5">Loại biến động</th>
                <th className="px-4 py-3.5">Nguyên vật liệu</th>
                <th className="px-4 py-3.5 text-right">Số lượng</th>
                <th className="px-4 py-3.5 text-right">Đơn giá / Giá trị</th>
                <th className="px-4 py-3.5 text-right">Tồn sau GD</th>
                <th className="px-4 py-3.5">Ghi chú / Chứng từ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-zinc-400 text-xs">
                    {transactions.length === 0
                      ? 'Chưa có lịch sử xuất - nhập kho nào được ghi nhận'
                      : 'Không tìm thấy giao dịch phù hợp với bộ lọc'}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx: any) => {
                  const change = Number(tx.changeQuantity ?? tx.changeAmount ?? 0);
                  const txType = String(tx.type || '');
                  const badgeMap: Record<string, { label: string; cls: string; down?: boolean }> = {
                    ORDER_DEDUCT: { label: 'Xuất bán (ORDER)', cls: 'bg-amber-50 text-amber-800 border-amber-200', down: true },
                    ORDER_RESTORE: { label: 'Hoàn kho (ORDER)', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
                    MANUAL_IMPORT: { label: 'Nhập kho (MANUAL)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                    MANUAL_ADJUST: { label: 'Điều chỉnh tay', cls: 'bg-blue-50 text-blue-800 border-blue-200', down: change < 0 },
                    STOCKTAKE_ADJUST: { label: 'Cân bằng kiểm kê', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200', down: change < 0 },
                    WASTAGE: { label: 'Xuất hủy (WASTAGE)', cls: 'bg-rose-50 text-rose-800 border-rose-200', down: true },
                    PO_RECEIPT: { label: 'Nhập PO (NCC)', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
                    TRANSFER_OUT: { label: 'Xuất chuyển kho', cls: 'bg-orange-50 text-orange-800 border-orange-200', down: true },
                    TRANSFER_IN: { label: 'Nhận chuyển kho', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
                    TRANSFER_LOSS: { label: 'Hao hụt chuyển kho', cls: 'bg-red-50 text-red-700 border-red-200', down: true },
                  };
                  const badge = badgeMap[txType] || {
                    label: txType || 'Biến động kho',
                    cls: change < 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200',
                    down: change < 0,
                  };

                  return (
                    <tr key={tx.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-4 py-3.5 text-xs text-zinc-600 whitespace-nowrap">
                        {formatDateTimeFull(tx.createdAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold border', badge.cls)}>
                          {badge.down ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
                          {badge.label}
                        </span>
                        {tx.reasonCode && (
                          <div className="text-[10px] font-bold text-zinc-500 mt-0.5">
                            Lý do: {tx.reasonCode}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-zinc-800 text-xs">
                        {tx.itemName || getIngById(tx.itemId)?.name || tx.itemId}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3.5 font-black text-sm text-right whitespace-nowrap',
                          change < 0 ? 'text-red-600' : 'text-emerald-600',
                        )}
                      >
                        {change > 0 ? `+${change}` : change} {tx.unit}
                      </td>
                      <td className="px-4 py-3.5 text-right text-xs whitespace-nowrap">
                        <div className="font-bold text-zinc-800">
                          {formatCurrency(Number(tx.totalValue || 0))}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          @ {formatCurrency(Number(tx.unitCost || 0))}/{tx.unit}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-zinc-700 text-xs text-right whitespace-nowrap">
                        {Number(tx.balanceAfter || 0).toLocaleString('vi-VN')} {tx.unit}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-zinc-600">
                        <div>{tx.note}</div>
                        {tx.referenceType && (
                          <div className="text-[10px] text-zinc-400 mt-0.5">
                            Ref: {tx.referenceType}{tx.referenceId ? ` • ${String(tx.referenceId).slice(0, 14)}` : ''}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* TAB 4: AI DỰ BÁO NHU CẦU NHẬP NGUYÊN LIỆU (7 NGÀY TỚI)                */}
      {/* ===================================================================== */}
      {activeSubTab === 'FORECAST' && (
        <div className="space-y-5">
          {/* AI Summary & Recommendations Banner */}
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-xs">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 text-base flex items-center gap-2">
                    <span>AI Dự báo Nhu cầu Nhập kho (Chu kỳ 7 ngày tới)</span>
                    {forecastData?.source && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">
                        {forecastData.source === 'gemini'
                          ? `Gemini (${forecastData.model})`
                          : 'Phân tích nội bộ'}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Phân tích dựa trên tồn kho hiện tại và tốc độ tiêu hao BOM của{' '}
                    <strong>{forecastData?.totalOrdersAnalyzed ?? 0} đơn hàng</strong> trong 7 ngày gần nhất.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {Array.isArray(forecastData?.items) &&
                  forecastData.items.some(
                    (i: any) => i.urgency !== 'SAFE' && Number(i.suggestedRestock || 0) > 0,
                  ) && (
                    <button
                      type="button"
                      disabled={isCreatingPoFromForecast}
                      onClick={async () => {
                        const suggestedItems = (forecastData?.items || [])
                          .filter(
                            (i: any) =>
                              i.urgency !== 'SAFE' && Number(i.suggestedRestock || 0) > 0,
                          )
                          .map((i: any) => ({
                            ingredientId: i.ingredientId,
                            suggestedBaseQty: Number(i.suggestedRestock),
                          }));
                        if (suggestedItems.length === 0) return;
                        setIsCreatingPoFromForecast(true);
                        try {
                          const res = await api.post('/inventory/purchase-orders/from-forecast', {
                            branchId: branchId && branchId !== 'ALL' ? branchId : '1',
                            items: suggestedItems,
                          });
                          const count = res.data?.createdCount || 1;
                          setSuccessModal({
                            title: 'Tạo PO nháp 1-chạm thành công',
                            message: `Đã tạo ${count} Đơn nhập hàng (DRAFT) — tự động gom nhóm theo cùng NCC và tách riêng nguyên liệu chưa gán NCC.`,
                            subMessage: 'Đang chuyển sang tab Nhập hàng (NCC & PO) để bạn kiểm tra và xác nhận đặt hàng.',
                          });
                          setActiveMainTab('PROCUREMENT');
                          setActiveSubTab('PO');
                        } catch (err: any) {
                          setErrorModal({
                            title: 'Lỗi tạo PO từ AI Dự báo',
                            error: err?.response?.data?.message || 'Không thể tạo PO nháp từ dự báo.',
                          });
                        } finally {
                          setIsCreatingPoFromForecast(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Truck size={14} />
                      <span>
                        {isCreatingPoFromForecast ? 'Đang gom PO...' : 'Tạo PO Nháp từ AI Dự báo (1-chạm)'}
                      </span>
                    </button>
                  )}

                <button
                  type="button"
                  disabled={isLoadingForecast}
                  onClick={() => fetchAiForecast(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  <RotateCw size={14} className={cn(isLoadingForecast && 'animate-spin')} />
                  <span>{isLoadingForecast ? 'Đang phân tích...' : 'Phân tích lại'}</span>
                </button>
              </div>
            </div>

            {forecastError ? (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {forecastError}
              </div>
            ) : isLoadingForecast && !forecastData ? (
              <div className="py-6 text-center text-sm text-indigo-700 font-medium">
                Đang tổng hợp dữ liệu tiêu hao kho và gọi AI dự báo...
              </div>
            ) : forecastData ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-white border border-red-200">
                    <div className="text-[11px] font-bold uppercase text-red-600">
                      Khẩn cấp (≤ 2 ngày / Dưới tối thiểu)
                    </div>
                    <div className="text-xl font-black text-red-600 mt-0.5">
                      {forecastData.criticalCount} mặt hàng
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white border border-amber-200">
                    <div className="text-[11px] font-bold uppercase text-amber-600">Cần bổ sung sớm</div>
                    <div className="text-xl font-black text-amber-600 mt-0.5">
                      {forecastData.warningCount} mặt hàng
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white border border-blue-200">
                    <div className="text-[11px] font-bold uppercase text-blue-600">Ngân sách nhập dự kiến</div>
                    <div className="text-xl font-black text-blue-700 mt-0.5">
                      {formatCurrency(forecastData.totalEstimatedCost || 0)}
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/90 border border-indigo-100 text-sm text-zinc-800 leading-relaxed">
                  {forecastData.aiSummary}
                </div>

                {Array.isArray(forecastData.aiRecommendations) &&
                  forecastData.aiRecommendations.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {forecastData.aiRecommendations.map((tip: string, idx: number) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-white border border-zinc-200 text-xs text-zinc-700 flex items-start gap-2"
                        >
                          <TrendingUp size={14} className="text-indigo-600 shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            ) : null}
          </div>

          {/* Detailed Forecast Table */}
          <div className="bg-white rounded-2xl shadow-sm border border-zinc-200 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-100 text-zinc-600 font-semibold border-b border-zinc-200 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3.5">Nguyên liệu</th>
                  <th className="px-4 py-3.5 text-right">Tồn hiện tại</th>
                  <th className="px-4 py-3.5 text-right">Tiêu hao 7N qua</th>
                  <th className="px-4 py-3.5 text-right">Dự kiến 7N tới</th>
                  <th className="px-4 py-3.5 text-center">Còn đủ (ngày)</th>
                  <th className="px-4 py-3.5 text-center">Mức độ</th>
                  <th className="px-4 py-3.5 text-right">Đề xuất nhập</th>
                  <th className="px-4 py-3.5 text-right">Chi phí dự kiến</th>
                  <th className="px-4 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {!forecastData?.items?.length ? (
                  <tr>
                    <td colSpan={9} className="text-center py-10 text-zinc-400 text-xs">
                      {isLoadingForecast ? 'Đang tải bảng dự báo...' : 'Chưa có dữ liệu nguyên liệu để dự báo'}
                    </td>
                  </tr>
                ) : (
                  forecastData.items.map((item: any) => {
                    const matchedIng = ingredients.find((g) => String(g.id) === String(item.ingredientId));
                    const matchedSup = matchedIng?.defaultSupplierId
                      ? suppliers.find((s) => String(s.id) === String(matchedIng.defaultSupplierId))
                      : null;
                    const needsOrder = item.urgency !== 'SAFE' && Number(item.suggestedRestock || 0) > 0;
                    return (
                    <tr key={item.ingredientId} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-zinc-900">
                          {item.name}
                          <span className="ml-1.5 text-xs font-normal text-zinc-400">({item.unit})</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {matchedSup ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                              NCC: {matchedSup.code} — {matchedSup.name}
                            </span>
                          ) : needsOrder ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                              Chưa gán NCC — tách PO riêng
                            </span>
                          ) : null}
                          {item.reason && (
                            <span className="text-[11px] text-zinc-500">• {item.reason}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-zinc-700">
                        {Number(item.currentStock).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3.5 text-right text-zinc-600">
                        {Number(item.consumedLastPeriod).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-blue-700">
                        {Number(item.projectedNeed7Days).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3.5 text-center font-bold text-zinc-700">
                        {item.daysRemaining >= 99 ? '∞' : `${item.daysRemaining} ngày`}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {item.urgency === 'CRITICAL' ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
                            KHẨN CẤP
                          </span>
                        ) : item.urgency === 'WARNING' ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                            CẦN NHẬP
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                            AN TOÀN
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-black text-indigo-700">
                        {needsOrder
                          ? `+${Number(item.suggestedRestock).toLocaleString('vi-VN')} ${item.unit}`
                          : '0'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-zinc-800">
                        {needsOrder && item.estimatedCost > 0 ? formatCurrency(item.estimatedCost) : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {needsOrder ? (
                          <button
                            type="button"
                            disabled={isCreatingPoFromForecast}
                            onClick={async () => {
                              setIsCreatingPoFromForecast(true);
                              try {
                                const res = await api.post('/inventory/purchase-orders/from-forecast', {
                                  branchId: branchId && branchId !== 'ALL' ? branchId : '1',
                                  items: [
                                    {
                                      ingredientId: item.ingredientId,
                                      suggestedBaseQty: Number(item.suggestedRestock),
                                    },
                                  ],
                                });
                                const poCode = res.data?.purchaseOrders?.[0]?.code || 'PO nháp';
                                setSuccessModal({
                                  title: 'Đã tạo PO nháp theo gợi ý AI',
                                  message: `Đã khởi tạo ${poCode} (DRAFT) cho "${item.name}" theo quy cách đóng gói và NCC mặc định.`,
                                  subMessage: 'Đang chuyển sang tab Nhập hàng (NCC & PO) để bạn kiểm tra và xác nhận đặt hàng.',
                                });
                                setActiveMainTab('PROCUREMENT');
                                setActiveSubTab('PO');
                              } catch (err: any) {
                                setErrorModal({
                                  title: 'Lỗi tạo PO nháp',
                                  error:
                                    err?.response?.data?.message ||
                                    'Không thể tạo đơn nhập hàng cho nguyên liệu này.',
                                });
                              } finally {
                                setIsCreatingPoFromForecast(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            <Truck size={13} />
                            <span>Tạo PO nháp</span>
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-400">Đủ dùng</span>
                        )}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB NHẬP HÀNG: PO & NHÀ CUNG CẤP (ĐỢT 2)                             */}
      {/* ===================================================================== */}
      {activeSubTab === 'PO' && (
        <PurchaseOrdersTab
          branchId={branchId}
          ingredients={inventoryData}
          suppliers={suppliers}
          onDataChanged={fetchData}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {activeSubTab === 'SUPPLIERS' && (
        <SuppliersTab
          onSuppliersChanged={fetchData}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB CHUYỂN KHO NỘI BỘ ĐA CHI NHÁNH (ĐỢT 2)                           */}
      {/* ===================================================================== */}
      {activeSubTab === 'TRANSFERS' && (
        <StockTransfersTab
          branchId={branchId}
          user={user}
          branches={branches}
          ingredients={inventoryData}
          onDataChanged={fetchData}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 5: KIỂM KÊ KHO (STOCKTAKE — CHỐNG TRỪ ĐÚP countedAt)              */}
      {/* ===================================================================== */}
      {activeSubTab === 'STOCKTAKE' && (
        <StocktakeTab
          branchId={branchId}
          user={user}
          ingredients={inventoryData}
          onDataChanged={fetchData}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 6: XUẤT HỦY / HAO HỤT (WASTAGE)                                   */}
      {/* ===================================================================== */}
      {activeSubTab === 'WASTAGE' && (
        <WastageTab
          branchId={branchId}
          user={user}
          ingredients={inventoryData}
          onDataChanged={fetchData}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 7: CHÍNH SÁCH KHO (INVENTORY SETTINGS)                            */}
      {/* ===================================================================== */}
      {activeSubTab === 'SETTINGS' && (
        <InventorySettingsTab
          branchId={branchId}
          user={user}
          onSuccess={(title, message, subMessage) =>
            setSuccessModal({ title, message, subMessage })
          }
          onError={(title, error) => setErrorModal({ title, error })}
        />
      )}

      {/* Add Ingredient Modal */}
      {showAddIngredientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-lg text-zinc-900">Thêm nguyên vật liệu mới</h3>
              <button
                onClick={() => setShowAddIngredientModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddIngredient} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                  Tên nguyên vật liệu *
                </label>
                <input
                  type="text"
                  value={addIngredientForm.name}
                  onChange={(e) =>
                    setAddIngredientForm({ ...addIngredientForm, name: e.target.value })
                  }
                  placeholder="VD: Hạt Cafe Arabica, Đào ngâm..."
                  className="w-full px-4 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Đơn vị tính *
                  </label>
                  <input
                    type="text"
                    value={addIngredientForm.unit}
                    onChange={(e) =>
                      setAddIngredientForm({ ...addIngredientForm, unit: e.target.value })
                    }
                    placeholder="g, ml, cái, phần..."
                    className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Giá vốn / 1 đơn vị (VNĐ)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={addIngredientForm.costPerUnit}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        costPerUnit: e.target.value,
                      })
                    }
                    placeholder="VD: 250"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm font-bold text-emerald-700"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Tồn kho ban đầu
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={addIngredientForm.currentStock}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        currentStock: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Mức cảnh báo sắp hết
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={addIngredientForm.minStockThreshold}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        minStockThreshold: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Đơn vị mua hàng (UoM)
                  </label>
                  <input
                    type="text"
                    value={addIngredientForm.purchaseUnit}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        purchaseUnit: e.target.value,
                      })
                    }
                    placeholder="VD: Thùng 12L, Bao 1kg"
                    className="w-full px-3.5 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Hệ số quy đổi (→ {addIngredientForm.unit || 'base'})
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={addIngredientForm.conversionFactor}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        conversionFactor: e.target.value,
                      })
                    }
                    placeholder="VD: 12000"
                    className="w-full px-3.5 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Ngưỡng hao hụt riêng (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={addIngredientForm.allowedVariancePercent}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        allowedVariancePercent: e.target.value,
                      })
                    }
                    placeholder="VD: 2.5 (trống = mặc định)"
                    className="w-full px-3.5 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    NCC mặc định (gom PO AI)
                  </label>
                  <select
                    value={addIngredientForm.defaultSupplierId}
                    onChange={(e) =>
                      setAddIngredientForm({
                        ...addIngredientForm,
                        defaultSupplierId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  >
                    <option value="">-- Chưa gán --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl active:scale-95 transition-transform mt-2 cursor-pointer"
              >
                Xác nhận Thêm Nguyên Liệu
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Ingredient Modal (Cập nhật UoM, Ngưỡng lệch & Liên kết NCC mặc định) */}
      {editingIngredient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center bg-zinc-50">
              <h3 className="font-bold text-lg text-zinc-900">Chỉnh sửa Nguyên liệu &amp; NCC</h3>
              <button
                type="button"
                onClick={() => setEditingIngredient(null)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateIngredient} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-zinc-900 mb-1.5">
                  Tên nguyên liệu
                </label>
                <input
                  type="text"
                  value={editIngredientForm.name}
                  onChange={(e) =>
                    setEditIngredientForm({ ...editIngredientForm, name: e.target.value })
                  }
                  className="w-full px-4 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Đơn vị cơ bản
                  </label>
                  <input
                    type="text"
                    value={editIngredientForm.unit}
                    onChange={(e) =>
                      setEditIngredientForm({ ...editIngredientForm, unit: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Cảnh báo tối thiểu
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editIngredientForm.minStockThreshold}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        minStockThreshold: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Giá vốn (đ/ĐV)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editIngredientForm.costPerUnit}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        costPerUnit: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Đơn vị mua (PO)
                  </label>
                  <input
                    type="text"
                    value={editIngredientForm.purchaseUnit}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        purchaseUnit: e.target.value,
                      })
                    }
                    placeholder="VD: Thùng 12L, Bao 1kg"
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Hệ số quy đổi (về {editIngredientForm.unit})
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={editIngredientForm.conversionFactor}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        conversionFactor: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Ngưỡng lệch riêng (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={editIngredientForm.allowedVariancePercent}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        allowedVariancePercent: e.target.value,
                      })
                    }
                    placeholder="Mặc định chính sách"
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    NCC mặc định (cho AI PO)
                  </label>
                  <select
                    value={editIngredientForm.defaultSupplierId}
                    onChange={(e) =>
                      setEditIngredientForm({
                        ...editIngredientForm,
                        defaultSupplierId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                  >
                    <option value="">-- Chưa gán --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isUpdatingIngredient}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl active:scale-95 transition-transform mt-2 cursor-pointer"
              >
                {isUpdatingIngredient ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Stock In Modal */}
      {showStockInModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-lg text-zinc-900">Nhập thêm hàng vào kho</h3>
              <button
                onClick={() => setShowStockInModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleStockIn} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-zinc-900 mb-1.5">
                  Chọn nguyên liệu
                </label>
                <select
                  value={stockInForm.ingredientId}
                  onChange={(e) =>
                    setStockInForm({ ...stockInForm, ingredientId: e.target.value })
                  }
                  className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm"
                  required
                >
                  <option value="">-- Chọn nguyên liệu --</option>
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} ({ing.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-zinc-900 mb-1.5">
                  Số lượng nhập thêm
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={stockInForm.quantity}
                  onChange={(e) =>
                    setStockInForm({ ...stockInForm, quantity: e.target.value })
                  }
                  placeholder="VD: 1000"
                  className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-sm font-bold text-blue-700"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-zinc-900 mb-1.5">
                  Ghi chú nhập kho
                </label>
                <input
                  type="text"
                  value={stockInForm.note}
                  onChange={(e) =>
                    setStockInForm({ ...stockInForm, note: e.target.value })
                  }
                  placeholder="VD: Nhập hàng nhà cung cấp buổi sáng..."
                  className="w-full px-4 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:border-blue-500 text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl active:scale-95 transition-transform cursor-pointer"
              >
                Xác nhận Nhập kho
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Notification Modals */}
      <SuccessModal
        isOpen={!!successModal}
        onClose={() => setSuccessModal(null)}
        title={successModal?.title}
        message={successModal?.message || ''}
        subMessage={successModal?.subMessage}
      />

      <ErrorModal
        isOpen={!!errorModal}
        onClose={() => setErrorModal(null)}
        title={errorModal?.title}
        error={errorModal?.error || ''}
      />

      <WarningModal
        isOpen={!!warningModal}
        onClose={() => setWarningModal(null)}
        title={warningModal?.title}
        message={warningModal?.message || ''}
      />

      {ingredientToDelete && (
        <ConfirmModal
          isOpen={true}
          onClose={() => setIngredientToDelete(null)}
          onConfirm={handleDeleteIngredient}
          title="Xác nhận xóa nguyên liệu"
          message={`Bạn có chắc chắn muốn xóa nguyên liệu "${ingredientToDelete.name}" không? Thao tác này sẽ xóa nguyên liệu và lượng tồn kho liên quan.`}
          confirmText="Xóa nguyên liệu"
          cancelText="Hủy"
          isDestructive={true}
        />
      )}
    </div>
  );
};
