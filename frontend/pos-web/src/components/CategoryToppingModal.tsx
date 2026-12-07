import React, { useState, useEffect, useCallback } from 'react';
import { X, Plus, Pencil, Trash2, Check, Layers, Sparkles, Power, Loader2 } from 'lucide-react';
import api from '../lib/axios';
import { cn, formatCurrency } from '../lib/utils';

interface CategoryRecord {
  id: string;
  name: string;
  description?: string;
  displayOrder?: number;
  isActive?: boolean;
}

interface ToppingRecord {
  id: string;
  name: string;
  price: number;
  isActive?: boolean;
}

interface CategoryToppingModalProps {
  onClose: () => void;
  onChanged: () => void;
}

export const CategoryToppingModal: React.FC<CategoryToppingModalProps> = ({
  onClose,
  onChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'CATEGORIES' | 'TOPPINGS'>('CATEGORIES');
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [toppings, setToppings] = useState<ToppingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Add new category state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [isSavingCat, setIsSavingCat] = useState(false);

  // Edit category state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  // Add new topping state
  const [newTopName, setNewTopName] = useState('');
  const [newTopPrice, setNewTopPrice] = useState('10000');
  const [isSavingTop, setIsSavingTop] = useState(false);

  // Edit topping state
  const [editingTopId, setEditingTopId] = useState<string | null>(null);
  const [editTopName, setEditTopName] = useState('');
  const [editTopPrice, setEditTopPrice] = useState('0');

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [catRes, topRes] = await Promise.all([
        api.get('/categories?includeInactive=true'),
        api.get('/toppings?includeInactive=true'),
      ]);
      setCategories(Array.isArray(catRes.data) ? catRes.data : []);
      setToppings(
        Array.isArray(topRes.data)
          ? topRes.data.map((t: any) => ({
              id: String(t.id),
              name: t.name,
              price: Number(t.price) || 0,
              isActive: t.isActive !== undefined ? Boolean(t.isActive) : true,
            }))
          : [],
      );
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể tải danh mục và topping.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setErrorMsg(null);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  // --- CATEGORY ACTIONS ---
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setIsSavingCat(true);
    setErrorMsg(null);
    try {
      await api.post('/categories', {
        name: newCatName.trim(),
        description: newCatDesc.trim(),
      });
      setNewCatName('');
      setNewCatDesc('');
      await fetchAll();
      onChanged();
      showToast('Đã thêm danh mục mới!');
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể thêm danh mục.');
    } finally {
      setIsSavingCat(false);
    }
  };

  const handleSaveCategory = async (id: string) => {
    if (!editCatName.trim()) return;
    setErrorMsg(null);
    try {
      await api.patch(`/categories/${id}`, {
        name: editCatName.trim(),
        description: editCatDesc.trim(),
      });
      setEditingCatId(null);
      await fetchAll();
      onChanged();
      showToast('Đã cập nhật danh mục!');
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể cập nhật danh mục.');
    }
  };

  const handleDeleteCategory = async (cat: CategoryRecord) => {
    if (!window.confirm(`Xóa danh mục "${cat.name}"?`)) return;
    setErrorMsg(null);
    try {
      await api.delete(`/categories/${cat.id}`);
      await fetchAll();
      onChanged();
      showToast(`Đã xóa danh mục "${cat.name}".`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể xóa danh mục.';
      setErrorMsg(Array.isArray(msg) ? msg.join(', ') : String(msg));
    }
  };

  // --- TOPPING ACTIONS ---
  const handleCreateTopping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopName.trim()) return;
    const price = Number(newTopPrice);
    if (!Number.isFinite(price) || price < 0) {
      setErrorMsg('Giá topping phải là số không âm.');
      return;
    }
    setIsSavingTop(true);
    setErrorMsg(null);
    try {
      await api.post('/toppings', { name: newTopName.trim(), price });
      setNewTopName('');
      setNewTopPrice('10000');
      await fetchAll();
      onChanged();
      showToast('Đã thêm topping mới!');
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể thêm topping.');
    } finally {
      setIsSavingTop(false);
    }
  };

  const handleSaveTopping = async (id: string) => {
    if (!editTopName.trim()) return;
    const price = Number(editTopPrice);
    if (!Number.isFinite(price) || price < 0) {
      setErrorMsg('Giá topping phải là số không âm.');
      return;
    }
    setErrorMsg(null);
    try {
      await api.patch(`/toppings/${id}`, { name: editTopName.trim(), price });
      setEditingTopId(null);
      await fetchAll();
      onChanged();
      showToast('Đã cập nhật topping và đồng bộ giá sang thực đơn!');
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể cập nhật topping.');
    }
  };

  const handleToggleToppingActive = async (top: ToppingRecord) => {
    setErrorMsg(null);
    try {
      await api.patch(`/toppings/${top.id}`, { isActive: !top.isActive });
      await fetchAll();
      onChanged();
      showToast(
        top.isActive
          ? `Đã tạm ẩn topping "${top.name}" khỏi thực đơn.`
          : `Đã mở bán lại topping "${top.name}".`,
      );
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể đổi trạng thái topping.');
    }
  };

  const handleDeleteTopping = async (top: ToppingRecord) => {
    if (
      !window.confirm(
        `Xóa vĩnh viễn topping "${top.name}"? Topping này cũng sẽ được gỡ khỏi các món đang gắn.`,
      )
    ) {
      return;
    }
    setErrorMsg(null);
    try {
      await api.delete(`/toppings/${top.id}`);
      await fetchAll();
      onChanged();
      showToast(`Đã xóa topping "${top.name}".`);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể xóa topping.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-900 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold">Quản lý Danh mục & Topping</h2>
            <p className="text-xs text-zinc-400">
              Thay đổi tên, giá hoặc tạm ngưng topping sẽ tự động đồng bộ sang thực đơn POS & QR
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4 pb-3 border-b border-zinc-200 bg-zinc-50 flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('CATEGORIES');
              setErrorMsg(null);
            }}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer',
              activeTab === 'CATEGORIES'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-100',
            )}
          >
            <Layers size={15} />
            Danh mục ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('TOPPINGS');
              setErrorMsg(null);
            }}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer',
              activeTab === 'TOPPINGS'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-100',
            )}
          >
            <Sparkles size={15} />
            Topping ({toppings.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
              {successMsg}
            </div>
          )}

          {activeTab === 'CATEGORIES' ? (
            <>
              {/* Form thêm danh mục */}
              <form
                onSubmit={handleCreateCategory}
                className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Tên danh mục mới (VD: Đá xay, Bánh ngọt...)"
                  className="flex-1 px-3 py-2 bg-white border border-zinc-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Mô tả ngắn (tùy chọn)"
                  className="flex-1 px-3 py-2 bg-white border border-zinc-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSavingCat}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus size={15} />
                  {isSavingCat ? 'Đang thêm...' : 'Thêm'}
                </button>
              </form>

              {/* Danh sách danh mục */}
              {isLoading ? (
                <div className="py-8 flex items-center justify-center text-zinc-500 text-xs gap-2">
                  <Loader2 size={16} className="animate-spin" /> Đang tải...
                </div>
              ) : (
                <div className="space-y-2">
                  {categories.map((cat) => {
                    const isEditing = editingCatId === cat.id;
                    return (
                      <div
                        key={cat.id}
                        className="p-3 rounded-xl border border-zinc-200 bg-white flex items-center justify-between gap-3"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              className="flex-1 px-2.5 py-1.5 bg-zinc-50 border border-blue-400 rounded-lg text-xs font-semibold focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editCatDesc}
                              onChange={(e) => setEditCatDesc(e.target.value)}
                              placeholder="Mô tả..."
                              className="flex-1 px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs focus:outline-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveCategory(cat.id)}
                                className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                title="Lưu"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCatId(null)}
                                className="p-1.5 rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 cursor-pointer"
                                title="Hủy"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono text-[10px] font-bold">
                                  {cat.id}
                                </span>
                                <span className="font-bold text-sm text-zinc-900 truncate">
                                  {cat.name}
                                </span>
                              </div>
                              {cat.description && (
                                <p className="text-xs text-zinc-500 mt-0.5 truncate">
                                  {cat.description}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditCatName(cat.name);
                                  setEditCatDesc(cat.description || '');
                                }}
                                className="p-2 rounded-lg text-zinc-600 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Sửa danh mục"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat)}
                                className="p-2 rounded-lg text-zinc-600 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="Xóa danh mục"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Form thêm topping */}
              <form
                onSubmit={handleCreateTopping}
                className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  required
                  value={newTopName}
                  onChange={(e) => setNewTopName(e.target.value)}
                  placeholder="Tên topping mới (VD: Kem muối, Trân châu sợi...)"
                  className="flex-1 px-3 py-2 bg-white border border-zinc-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={newTopPrice}
                    onChange={(e) => setNewTopPrice(e.target.value)}
                    placeholder="Giá"
                    className="w-28 px-3 py-2 bg-white border border-zinc-300 rounded-xl text-xs font-bold text-right focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <span className="text-xs text-zinc-500 font-semibold">đ</span>
                </div>
                <button
                  type="submit"
                  disabled={isSavingTop}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus size={15} />
                  {isSavingTop ? 'Đang thêm...' : 'Thêm'}
                </button>
              </form>

              {/* Danh sách topping */}
              {isLoading ? (
                <div className="py-8 flex items-center justify-center text-zinc-500 text-xs gap-2">
                  <Loader2 size={16} className="animate-spin" /> Đang tải...
                </div>
              ) : (
                <div className="space-y-2">
                  {toppings.map((top) => {
                    const isEditing = editingTopId === top.id;
                    const isActive = top.isActive !== false;
                    return (
                      <div
                        key={top.id}
                        className={cn(
                          'p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors',
                          isActive
                            ? 'border-zinc-200 bg-white'
                            : 'border-zinc-200 bg-zinc-50 opacity-75',
                        )}
                      >
                        {isEditing ? (
                          <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
                            <input
                              type="text"
                              value={editTopName}
                              onChange={(e) => setEditTopName(e.target.value)}
                              className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-zinc-50 border border-blue-400 rounded-lg text-xs font-semibold focus:outline-none"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                value={editTopPrice}
                                onChange={(e) => setEditTopPrice(e.target.value)}
                                className="w-24 px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right focus:outline-none"
                              />
                              <span className="text-xs text-zinc-500">đ</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveTopping(top.id)}
                              className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                              title="Lưu"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTopId(null)}
                              className="p-1.5 rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 cursor-pointer"
                              title="Hủy"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex items-center gap-2.5">
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono text-[10px] font-bold">
                                {top.id}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-zinc-900 truncate">
                                    {top.name}
                                  </span>
                                  {!isActive && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                                      Tạm ngưng
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs font-bold text-blue-600">
                                  +{formatCurrency(top.price)}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleToppingActive(top)}
                                className={cn(
                                  'p-2 rounded-lg transition-colors cursor-pointer',
                                  isActive
                                    ? 'text-emerald-600 hover:bg-emerald-50'
                                    : 'text-red-500 hover:bg-red-50',
                                )}
                                title={isActive ? 'Tạm ngưng bán topping này' : 'Mở bán lại topping này'}
                              >
                                <Power size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTopId(top.id);
                                  setEditTopName(top.name);
                                  setEditTopPrice(String(top.price));
                                }}
                                className="p-2 rounded-lg text-zinc-600 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Sửa tên / giá topping"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTopping(top)}
                                className="p-2 rounded-lg text-zinc-600 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="Xóa topping"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
