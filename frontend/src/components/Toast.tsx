import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface ToastContextType {
  showToast: (message: string, type?: Toast['type']) => void;
}

const ToastContext = createContext<ToastContextType>({ showToast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const showToast = useCallback((message: string, type: Toast['type'] = 'success') => {
    const id = ++counter.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 2500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="toast-container space-y-2">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`fade-in px-5 py-3 rounded-2xl shadow-lg text-sm font-semibold text-white max-w-xs text-center ${
              toast.type === 'error' ? 'bg-red-600' :
              toast.type === 'info' ? 'bg-blue-600' :
              'bg-slate-900'
            }`}
          >
            {toast.type === 'success' && '✓ '}{toast.type === 'error' && '✕ '}{toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
