import React from 'react';
import type { Product } from '../types';
import { formatCurrency } from '../lib/utils';
import { Plus } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onClick: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onClick }) => {
  const isUnavailable = product.isAvailable === false;
  const hasCustomPrice =
    product.customPrice !== null &&
    product.customPrice !== undefined &&
    product.originalBasePrice !== undefined &&
    product.customPrice !== product.originalBasePrice;

  return (
    <div 
      onClick={() => {
        if (isUnavailable) return;
        onClick(product);
      }}
      className={`flex flex-col bg-white rounded-2xl overflow-hidden shadow-sm border transition-transform ${
        isUnavailable
          ? 'border-zinc-200 opacity-75 cursor-not-allowed'
          : 'border-zinc-100 active:scale-95 cursor-pointer'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-zinc-100">
        <img 
          src={product.imageUrl} 
          alt={product.name} 
          referrerPolicy="no-referrer"
          className={`object-cover w-full h-full ${isUnavailable ? 'grayscale opacity-60' : ''}`}
          loading="lazy"
        />
        {isUnavailable && (
          <div className="absolute inset-0 bg-zinc-900/35 flex items-center justify-center">
            <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold shadow">
              Tạm hết hàng
            </span>
          </div>
        )}
      </div>
      <div className="p-3 flex flex-col flex-1">
        <h3 className="font-semibold text-zinc-900 line-clamp-2 text-sm leading-tight mb-1">
          {product.name}
        </h3>
        <div className="mt-auto flex items-center justify-between pt-2 gap-1">
          <div className="flex items-center flex-wrap gap-1">
            <span className="text-orange-600 font-bold text-sm">
              {formatCurrency(product.basePrice)}
            </span>
            {hasCustomPrice && (
              <span className="text-[11px] text-zinc-400 line-through">
                {formatCurrency(product.originalBasePrice!)}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={isUnavailable}
            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
              isUnavailable
                ? 'bg-zinc-200 text-zinc-400'
                : 'bg-orange-100 text-orange-600'
            }`}
          >
            <Plus size={14} strokeWidth={3} />
          </button>
        </div>
      </div>
    </div>
  );
};
