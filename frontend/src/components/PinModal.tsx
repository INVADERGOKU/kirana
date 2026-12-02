import React, { useState } from 'react';
import { Modal } from './Modal';
import { api } from '../services/api';
import { useToast } from './Toast';

interface PinModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function PinModal({ open, onClose, onSuccess }: PinModalProps) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin) { setError('Please enter PIN'); return; }
    setLoading(true);
    setError('');
    try {
      const { ok } = await api.auth.verifyPin(pin);
      if (ok) {
        setPin('');
        onSuccess();
      } else {
        setError('Wrong PIN. Please try again.');
        setPin('');
      }
    } catch {
      setError('Could not verify PIN.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (digit: string) => {
    if (pin.length < 8) setPin(p => p + digit);
  };

  const handleClose = () => {
    setPin('');
    setError('');
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title="🔐 Owner Area">
      <form onSubmit={handleSubmit}>
        <p className="text-slate-500 text-sm mb-6">
          Enter your PIN to access Sales & Profit reports.
        </p>

        {/* PIN dots display */}
        <div className="flex gap-3 justify-center mb-6">
          {[0,1,2,3].map(i => (
            <div
              key={i}
              className={`w-5 h-5 rounded-full border-2 transition-all ${
                pin.length > i ? 'bg-slate-900 border-slate-900' : 'border-slate-300'
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm py-2.5 px-4 rounded-xl mb-4 text-center font-medium">
            {error}
          </div>
        )}

        {/* Numpad */}
        <div className="grid grid-cols-3 gap-3 mb-4">
          {['1','2','3','4','5','6','7','8','9','','0','⌫'].map((d, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                if (d === '⌫') setPin(p => p.slice(0,-1));
                else if (d) handleKeyPress(d);
              }}
              className={`py-4 rounded-2xl text-xl font-bold transition-all active:scale-90 ${
                d === '' ? 'invisible' :
                d === '⌫' ? 'bg-slate-100 text-slate-500' :
                'bg-slate-50 text-slate-900 hover:bg-slate-100'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <button type="submit" className="btn-primary" disabled={loading || pin.length < 4}>
          {loading ? 'Checking...' : 'Unlock'}
        </button>

        <p className="text-center text-xs text-slate-400 mt-4">Demo PIN: 1234</p>
      </form>
    </Modal>
  );
}
