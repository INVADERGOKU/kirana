import React from 'react';
import { Product } from '../types';
import { formatMoney, getStockStatus, getCategoryIcon } from '../utils/helpers';

interface ProductCardProps {
  product: Product;
  onClick?: () => void;
  compact?: boolean;
}

export function ProductCard({ product, onClick, compact = false }: ProductCardProps) {
  const status = getStockStatus(product.stock, product.low_stock_threshold);
  const margin = product.sell_price - product.cost_price;

  return (
    <div
      className={`flex gap-3 items-center py-3.5 border-b border-slate-100 last:border-0 ${onClick ? 'active:bg-slate-50 cursor-pointer' : ''}`}
      onClick={onClick}
    >
      <div className="w-11 h-11 rounded-2xl bg-slate-50 flex items-center justify-center text-2xl flex-shrink-0">
        {getCategoryIcon(product.category)}
      </div>

      <div className="flex-1 min-w-0">
        <div className="font-semibold text-slate-900 text-sm truncate">
          {product.name}
          {product.size_variant && (
            <span className="text-slate-400 font-normal"> {product.size_variant}</span>
          )}
        </div>
        <div className="text-xs text-slate-500 mt-0.5">
          {product.category}
          {!compact && (
            <>
              {' · '}Buy {formatMoney(product.cost_price)}
              {' · '}Sell {formatMoney(product.sell_price)}
            </>
          )}
        </div>
        {!compact && (
          <div className="text-xs text-slate-400 mt-0.5">
            Margin {formatMoney(margin)} / unit
          </div>
        )}
      </div>

      <div className="text-right flex-shrink-0">
        <div className={`text-lg font-black ${
          status === 'out' ? 'text-red-600' :
          status === 'low' ? 'text-orange-600' :
          'text-slate-900'
        }`}>
          {product.stock}
        </div>
        <div className={`text-xs font-semibold mt-0.5 ${
          status === 'out' ? 'text-red-500' :
          status === 'low' ? 'text-orange-500' :
          'text-emerald-600'
        }`}>
          {status === 'out' ? 'Out of stock' : status === 'low' ? 'Low stock' : 'In stock'}
        </div>
        {compact && (
          <div className="text-xs text-slate-400 mt-0.5">{formatMoney(product.sell_price)}</div>
        )}
      </div>
    </div>
  );
}
