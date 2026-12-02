import React, { useState, useEffect } from 'react';
import { Home, ShoppingCart, Package, Truck, BarChart3, WifiOff } from 'lucide-react';
import { ToastProvider } from './components/Toast';
import { PinModal } from './components/PinModal';
import { HomePage } from './pages/HomePage';
import { SalePage } from './pages/SalePage';
import { ProductsPage } from './pages/ProductsPage';
import { PurchasePage } from './pages/PurchasePage';
import { ReportsPage } from './pages/ReportsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { SettingsPage } from './pages/SettingsPage';
import { SalesHistoryPage } from './pages/SalesHistoryPage';
import { ExpensesPage } from './pages/ExpensesPage';

type Page =
  | 'home'
  | 'sale'
  | 'products'
  | 'purchase'
  | 'reports'
  | 'suppliers'
  | 'settings'
  | 'sales-history'
  | 'expenses';

const PROTECTED_PAGES: Page[] = ['reports', 'sales-history', 'expenses'];

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pendingPage, setPendingPage] = useState<Page>('reports');
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const navigate = (target: string) => {
    const next = target as Page;
    if (PROTECTED_PAGES.includes(next) && !pinUnlocked) {
      setPendingPage(next);
      setShowPinModal(true);
      return;
    }
    setPage(next);
    window.scrollTo(0, 0);
  };

  const handlePinSuccess = () => {
    setPinUnlocked(true);
    setShowPinModal(false);
    setPage(pendingPage);
    window.scrollTo(0, 0);
  };

  const navItems: { id: Page; label: string; icon: React.ReactNode; locked?: boolean }[] = [
    { id: 'home', label: 'Home', icon: <Home size={20} /> },
    { id: 'sale', label: 'Sale', icon: <ShoppingCart size={20} /> },
    { id: 'products', label: 'Stock', icon: <Package size={20} /> },
    { id: 'purchase', label: 'Purchase', icon: <Truck size={20} /> },
    { id: 'reports', label: 'Reports', icon: <BarChart3 size={20} />, locked: !pinUnlocked },
  ];

  return (
    <ToastProvider>
      <div className="app-shell">
        {!isOnline && (
          <div className="bg-orange-500 text-white text-xs font-semibold px-4 py-2 flex items-center justify-center gap-2 sticky top-0 z-50">
            <WifiOff size={14} />
            <span>You are offline. Changes need an internet connection.</span>
          </div>
        )}

        <main>
          {page === 'home' && (
            <HomePage
              onNavigate={navigate}
              onOpenPin={() => navigate('reports')}
            />
          )}
          {page === 'sale' && <SalePage onNavigate={navigate} />}
          {page === 'products' && <ProductsPage />}
          {page === 'purchase' && <PurchasePage onNavigate={navigate} />}
          {page === 'reports' && (
            <div>
              <ReportsPage />
              <div className="px-4 pb-24 -mt-20">
                <button
                  onClick={() => navigate('expenses')}
                  className="btn-secondary w-full"
                >
                  Manage Expenses
                </button>
              </div>
            </div>
          )}
          {page === 'suppliers' && <SuppliersPage />}
          {page === 'settings' && (
            <SettingsPage
              onNavigate={navigate}
              onOpenPinForExpenses={() => navigate('expenses')}
            />
          )}
          {page === 'sales-history' && <SalesHistoryPage onNavigate={navigate} />}
          {page === 'expenses' && <ExpensesPage onNavigate={navigate} />}
        </main>

        <nav className="bottom-nav">
          <div className="grid grid-cols-5">
            {navItems.map(item => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  className={`nav-item ${active ? 'active' : ''}`}
                >
                  <div className="relative">
                    {item.icon}
                    {item.locked && (
                      <span className="absolute -top-1 -right-2 text-[9px]">🔒</span>
                    )}
                  </div>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <PinModal
          open={showPinModal}
          onClose={() => setShowPinModal(false)}
          onSuccess={handlePinSuccess}
        />
      </div>
    </ToastProvider>
  );
}
