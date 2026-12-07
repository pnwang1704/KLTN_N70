import React, { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Pencil, RefreshCw, Power, Tag, X, Layers } from 'lucide-react';
import api from '../lib/axios';
import { mockCategories, mockProducts, mockToppings } from '../data/mockData';
import type { Category, Product, Topping } from '../types';
import { cn, formatCurrency } from '../lib/utils';
import { ProductFormModal } from './ProductFormModal';
import { CategoryToppingModal } from './CategoryToppingModal';

interface ProductListProps {
  onSelectProduct: (product: Product) => void;
  userRole?: string;
  branchId?: string;
  branchName?: string;
}

export const ProductList: React.FC<ProductListProps> = ({
  onSelectProduct,
  userRole,
  branchId,
  branchName,
}) => {
  const canManageMenu = userRole === 'ADMIN' || userRole === 'MANAGER';
  const normalizedBranchId = String(branchId ?? '').trim();
  const hasSpecificBranch =
    normalizedBranchId !== '' &&
    normalizedBranchId.toUpperCase() !== 'ALL' &&
    normalizedBranchId.toLowerCase() !== 'null' &&
    normalizedBranchId.toLowerCase() !== 'undefined';

  const [categories, setCategories] = useState<Category[]>(mockCategories);
  const [products, setProducts] = useState<Product[]>(mockProducts);
  const [toppings, setToppings] = useState<Topping[]>(mockToppings);
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Modal Thêm / Sửa món ăn
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showCatTopModal, setShowCatTopModal] = useState(false);

  // Modal Cấu hình Giá & Trạng thái riêng theo Chi nhánh
  const [branchConfigProduct, setBranchConfigProduct] = useState<Product | null>(null);
  const [branchCustomPriceInput, setBranchCustomPriceInput] = useState<string>('');
  const [branchAvailableInput, setBranchAvailableInput] = useState<boolean>(true);
  const [savingBranchConfig, setSavingBranchConfig] = useState(false);
  const [togglingProductId, setTogglingProductId] = useState<string | null>(null);

  const fetchMenuFromApi = useCallback(async () => {
    setIsLoading(true);
    try {
      const productsUrl = hasSpecificBranch
        ? `/products?branchId=${encodeURIComponent(normalizedBranchId)}`
        : '/products';
      const [catRes, prodRes, topRes] = await Promise.all([
        api.get('/categories'),
        api.get(productsUrl),
        api.get('/toppings'),
      ]);

      if (Array.isArray(catRes.data) && catRes.data.length > 0) {
        setCategories(catRes.data);
        setActiveCategory((prev) =>
          prev === 'ALL' || catRes.data.some((c: Category) => c.id === prev) ? prev : 'ALL',
        );
      }

      if (Array.isArray(topRes.data) && topRes.data.length > 0) {
        setToppings(
          topRes.data.map((t: any) => ({
            id: String(t.id),
            name: t.name,
            price: Number(t.price) || 0,
          })),
        );
      }

      if (Array.isArray(prodRes.data) && prodRes.data.length > 0) {
        const normalized: Product[] = prodRes.data.map((p: any) => ({
          id: String(p.id),
          categoryId: String(p.categoryId),
          name: p.name,
          description: p.description || '',
          basePrice: Number(p.basePrice) || 0,
          originalBasePrice:
            p.originalBasePrice !== undefined ? Number(p.originalBasePrice) : Number(p.basePrice) || 0,
          customPrice:
            p.customPrice !== undefined && p.customPrice !== null ? Number(p.customPrice) : null,
          isAvailable: p.isAvailable !== undefined ? Boolean(p.isAvailable) : true,
          imageUrl:
            p.imageUrl ||
            'https://images.unsplash.com/photo-1558857563-b37cf5a228f4?auto=format&fit=crop&q=80&w=400',
          sizes:
            Array.isArray(p.sizes) && p.sizes.length > 0
              ? p.sizes
              : [{ id: 'S', name: 'Tiêu chuẩn', priceModifier: 0 }],
          availableToppings: Array.isArray(p.availableToppings) ? p.availableToppings : [],
        }));
        setProducts(normalized);
      }
    } catch (err) {
      console.warn('Could not load products from API Gateway, using fallback data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [hasSpecificBranch, normalizedBranchId]);

  useEffect(() => {
    fetchMenuFromApi();
  }, [fetchMenuFromApi]);

  const filteredProducts = products.filter((p) => {
    if (search) return p.name.toLowerCase().includes(search.toLowerCase());
    if (activeCategory === 'ALL') return true;
    return p.categoryId === activeCategory;
  });

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setIsFormOpen(true);
  };

  const handleOpenEditModal = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    setEditingProduct(product);
    setIsFormOpen(true);
  };

  const handleProductSaved = (savedProduct: Product) => {
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === savedProduct.id);
      if (exists) {
        return prev.map((p) => (p.id === savedProduct.id ? savedProduct : p));
      }
      return [...prev, savedProduct];
    });
    setActiveCategory(savedProduct.categoryId);
    setIsFormOpen(false);
    setEditingProduct(null);
  };

  const handleProductDeleted = (deletedId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== deletedId));
    setIsFormOpen(false);
    setEditingProduct(null);
  };

  const handleQuickToggleAvailability = async (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    if (!canManageMenu || !hasSpecificBranch) return;
    const nextAvailable = product.isAvailable === false;
    setTogglingProductId(product.id);
    try {
      const res = await api.patch(`/products/${product.id}/availability`, {
        branchId: normalizedBranchId,
        isAvailable: nextAvailable,
      });
      const updated = res.data;
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id
            ? {
                ...p,
                isAvailable: updated?.isAvailable ?? nextAvailable,
                customPrice: updated?.customPrice ?? p.customPrice ?? null,
                basePrice: updated?.basePrice ?? p.basePrice,
              }
            : p,
        ),
      );
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Không thể cập nhật trạng thái món tại chi nhánh');
    } finally {
      setTogglingProductId(null);
    }
  };

  const handleOpenBranchConfigModal = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    if (!canManageMenu || !hasSpecificBranch) return;
    setBranchConfigProduct(product);
    setBranchAvailableInput(product.isAvailable !== false);
    setBranchCustomPriceInput(
      product.customPrice !== null && product.customPrice !== undefined
        ? String(product.customPrice)
        : '',
    );
  };

  const handleSaveBranchConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchConfigProduct || !hasSpecificBranch) return;
    setSavingBranchConfig(true);
    try {
      const customPricePayload =
        branchCustomPriceInput.trim() === '' ? null : Number(branchCustomPriceInput);
      const res = await api.patch(`/products/${branchConfigProduct.id}/availability`, {
        branchId: normalizedBranchId,
        isAvailable: branchAvailableInput,
        customPrice: customPricePayload,
      });
      const updated = res.data;
      setProducts((prev) =>
        prev.map((p) =>
          p.id === branchConfigProduct.id
            ? {
                ...p,
                isAvailable: Boolean(updated.isAvailable),
                customPrice: updated.customPrice,
                originalBasePrice: updated.originalBasePrice ?? p.originalBasePrice,
                basePrice: Number(updated.basePrice),
              }
            : p,
        ),
      );
      setBranchConfigProduct(null);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Lưu cấu hình món theo chi nhánh thất bại');
    } finally {
      setSavingBranchConfig(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-zinc-50 border-r border-zinc-200">
      {/* Categories & Search + Add Product Button */}
      <div className="p-4 bg-white border-b border-zinc-200 shadow-sm flex flex-col gap-3.5">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              size={18}
            />
            <input
              type="text"
              placeholder="Tìm kiếm món ăn..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-100 border-none rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none text-sm"
            />
          </div>

          <button
            type="button"
            onClick={fetchMenuFromApi}
            title="Làm mới thực đơn từ Neon DB"
            className="p-2.5 rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw size={17} className={cn(isLoading && 'animate-spin text-blue-600')} />
          </button>

          {canManageMenu && (
            <>
              <button
                type="button"
                onClick={() => setShowCatTopModal(true)}
                title="Quản lý Danh mục & Topping"
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0"
              >
                <Layers size={16} />
                <span className="hidden xl:inline">Danh mục & Topping</span>
              </button>
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer shrink-0"
              >
                <Plus size={17} />
                <span>Thêm món</span>
              </button>
            </>
          )}
        </div>

        {!search && (
          <div className="flex gap-2 overflow-x-auto hide-scrollbar">
            <button
              onClick={() => setActiveCategory('ALL')}
              className={cn(
                'whitespace-nowrap px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer',
                activeCategory === 'ALL'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50',
              )}
            >
              Tất cả
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={cn(
                  'whitespace-nowrap px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer',
                  activeCategory === cat.id
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50',
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 auto-rows-max">
          {filteredProducts.map((product) => {
            const isUnavailable = product.isAvailable === false;
            const hasCustomPrice =
              product.customPrice !== null &&
              product.customPrice !== undefined &&
              product.originalBasePrice !== undefined &&
              product.customPrice !== product.originalBasePrice;

            return (
              <div
                key={product.id}
                onClick={() => {
                  if (isUnavailable) return;
                  onSelectProduct(product);
                }}
                className={cn(
                  'bg-white border rounded-2xl overflow-hidden transition-all group flex flex-col relative',
                  isUnavailable
                    ? 'border-red-200 opacity-75 cursor-not-allowed'
                    : 'border-zinc-200 hover:border-blue-500 hover:shadow-md cursor-pointer',
                )}
              >
                {/* Nút Bật/Tắt món nhanh theo chi nhánh (Góc trên trái) */}
                {canManageMenu && hasSpecificBranch && (
                  <button
                    type="button"
                    disabled={togglingProductId === product.id}
                    title={
                      isUnavailable
                        ? `Mở bán lại tại ${branchName || `CN ${normalizedBranchId}`}`
                        : `Tạm tắt bán (Hết hàng) tại ${branchName || `CN ${normalizedBranchId}`}`
                    }
                    onClick={(e) => handleQuickToggleAvailability(e, product)}
                    className={cn(
                      'absolute top-2 left-2 z-10 p-1.5 rounded-lg border shadow-sm transition-all cursor-pointer',
                      isUnavailable
                        ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                        : 'bg-white/95 text-emerald-600 border-zinc-200 hover:bg-emerald-600 hover:text-white opacity-0 group-hover:opacity-100',
                    )}
                  >
                    <Power size={13} />
                  </button>
                )}

                {/* Nút Giá riêng chi nhánh & Sửa món góc trên phải */}
                {canManageMenu && (
                  <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                    {hasSpecificBranch && (
                      <button
                        type="button"
                        title={`Cấu hình giá & trạng thái tại ${branchName || `CN ${normalizedBranchId}`}`}
                        onClick={(e) => handleOpenBranchConfigModal(e, product)}
                        className={cn(
                          'p-1.5 rounded-lg border shadow-sm transition-all cursor-pointer',
                          hasCustomPrice
                            ? 'bg-sky-600 text-white border-sky-600 hover:bg-sky-700'
                            : 'bg-white/95 hover:bg-sky-600 text-zinc-700 hover:text-white border-zinc-200 opacity-0 group-hover:opacity-100',
                        )}
                      >
                        <Tag size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Chỉnh sửa món ăn & Upload ảnh Cloudinary"
                      onClick={(e) => handleOpenEditModal(e, product)}
                      className="p-1.5 rounded-lg bg-white/95 hover:bg-blue-600 text-zinc-700 hover:text-white border border-zinc-200 shadow-sm opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                )}

                <div className="aspect-square bg-zinc-100 relative overflow-hidden">
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (!target.src.includes('unsplash')) {
                        target.src =
                          'https://images.unsplash.com/photo-1558857563-b37cf5a228f4?auto=format&fit=crop&q=80&w=400';
                      }
                    }}
                    className={cn(
                      'object-cover w-full h-full transition-transform duration-300',
                      isUnavailable ? 'grayscale opacity-60' : 'group-hover:scale-105',
                    )}
                  />
                  {isUnavailable && (
                    <div className="absolute inset-0 bg-zinc-900/35 flex items-center justify-center">
                      <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold tracking-wide shadow">
                        TẠM HẾT HÀNG
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-3 flex flex-col flex-1">
                  <h3 className="font-semibold text-zinc-900 text-sm line-clamp-2 mb-1">
                    {product.name}
                  </h3>
                  <div className="mt-auto flex items-center flex-wrap gap-1.5">
                    <span className="text-blue-700 font-bold text-sm">
                      {formatCurrency(product.basePrice)}
                    </span>
                    {hasCustomPrice && (
                      <>
                        <span className="text-[11px] text-zinc-400 line-through">
                          {formatCurrency(product.originalBasePrice!)}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                          Giá CN
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Cấu hình Bật/Tắt & Giá riêng theo Chi nhánh */}
      {branchConfigProduct && canManageMenu && hasSpecificBranch && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-blue-50/60">
              <div>
                <h3 className="font-bold text-zinc-900 text-base">
                  Cấu hình món theo chi nhánh
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {branchName || `Chi nhánh ${normalizedBranchId}`} · {branchConfigProduct.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBranchConfigProduct(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-200/70 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveBranchConfig} className="p-5 space-y-4">
              <div className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 bg-zinc-50">
                <div>
                  <div className="text-sm font-semibold text-zinc-900">Trạng thái kinh doanh</div>
                  <div className="text-xs text-zinc-500">
                    Tắt nếu món đang tạm hết hàng tại chi nhánh này
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBranchAvailableInput((v) => !v)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    branchAvailableInput
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-600 text-white',
                  )}
                >
                  {branchAvailableInput ? 'Đang mở bán' : 'Tạm hết hàng'}
                </button>
              </div>

              <div>
                <label className="block text-sm font-semibold text-zinc-800 mb-1">
                  Giá bán riêng tại chi nhánh (VNĐ)
                </label>
                <p className="text-xs text-zinc-500 mb-2">
                  Giá gốc toàn chuỗi:{' '}
                  <strong className="text-zinc-800">
                    {formatCurrency(
                      branchConfigProduct.originalBasePrice ?? branchConfigProduct.basePrice,
                    )}
                  </strong>
                  . Để trống để dùng giá chung toàn chuỗi.
                </p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    placeholder="Để trống = dùng giá gốc toàn chuỗi"
                    value={branchCustomPriceInput}
                    onChange={(e) => setBranchCustomPriceInput(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  {branchCustomPriceInput !== '' && (
                    <button
                      type="button"
                      onClick={() => setBranchCustomPriceInput('')}
                      className="px-3 py-2 rounded-xl border border-zinc-300 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                    >
                      Dùng giá gốc
                    </button>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setBranchConfigProduct(null)}
                  className="px-4 py-2 rounded-xl border border-zinc-300 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingBranchConfig}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingBranchConfig ? 'Đang lưu...' : 'Lưu cấu hình chi nhánh'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Thêm / Chỉnh sửa món ăn & Upload ảnh Cloudinary */}
      {isFormOpen && canManageMenu && (
        <ProductFormModal
          product={editingProduct}
          categories={categories}
          allToppings={toppings}
          defaultCategoryId={activeCategory === 'ALL' ? categories[0]?.id : activeCategory}
          onClose={() => {
            setIsFormOpen(false);
            setEditingProduct(null);
          }}
          onSaved={handleProductSaved}
          onDeleted={handleProductDeleted}
          onCategoryCreated={(cat) =>
            setCategories((prev) => (prev.some((c) => c.id === cat.id) ? prev : [...prev, cat]))
          }
          onToppingCreated={(top) =>
            setToppings((prev) => (prev.some((t) => t.id === top.id) ? prev : [...prev, top]))
          }
        />
      )}
      {/* Modal Quản lý Danh mục & Topping */}
      {showCatTopModal && canManageMenu && (
        <CategoryToppingModal
          onClose={() => setShowCatTopModal(false)}
          onChanged={fetchMenuFromApi}
        />
      )}
    </div>
  );
};
