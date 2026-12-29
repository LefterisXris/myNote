// Μικρά παράθυρα διαλόγου της εφαρμογής, στη θέση των prompt/confirm/alert του browser.
//   const name = await dialog.prompt({ title: 'Νέα σελίδα', label: 'Όνομα' });      -> κείμενο ή null
//   const ok = await dialog.confirm({ title: 'Διαγραφή', message: '…', danger: true }); -> true ή false
//   await dialog.alert({ title: 'Έτοιμο', message: '…' });
import { useEffect, useRef, useState } from 'react';

let present = null;
const open = (spec) =>
  new Promise((resolve) => {
    if (present) present({ ...spec, resolve });
    else resolve(spec.type === 'confirm' ? false : null);
  });

export const dialog = {
  prompt: (options) => open({ type: 'prompt', ...options }),
  confirm: (options) => open({ type: 'confirm', ...options }),
  alert: (options) => open({ type: 'alert', ...options }),
};

/** Μπαίνει μία φορά στο App και εμφανίζει όποιον διάλογο ζητηθεί. */
export function DialogHost() {
  const [spec, setSpec] = useState(null);
  const [value, setValue] = useState('');
  const confirmRef = useRef(null);

  useEffect(() => {
    present = (next) => {
      setValue(next.initial ?? '');
      setSpec(next);
    };
    return () => {
      present = null;
    };
  }, []);

  const close = (result) => {
    spec?.resolve(result);
    setSpec(null);
  };
  const cancel = () => close(spec?.type === 'confirm' ? false : null);
  const canConfirm = spec?.type !== 'prompt' || spec.allowEmpty || value.trim() !== '';
  const confirm = () => {
    if (!canConfirm) return;
    close(spec.type === 'prompt' ? value.trim() : spec.type === 'confirm' ? true : null);
  };

  // Esc κλείνει, Enter επιβεβαιώνει, και κανένα πλήκτρο δεν φτάνει στην υπόλοιπη εφαρμογή
  useEffect(() => {
    if (!spec) return undefined;
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        confirm();
      }
    };
    window.addEventListener('keydown', onKey, true);
    if (spec.type !== 'prompt') confirmRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!spec) return null;
  return (
    <div className="overlay dialog-overlay" onMouseDown={cancel}>
      <div className="dialog" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <h3>{spec.title}</h3>
        {spec.message && <p className="dialog-message">{spec.message}</p>}
        {spec.type === 'prompt' && (
          <label className="dialog-field">
            {spec.label && <span>{spec.label}</span>}
            <input autoFocus value={value} placeholder={spec.placeholder} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} />
          </label>
        )}
        {spec.hint && <p className="dialog-hint">{spec.hint}</p>}
        <div className="dialog-actions">
          {spec.type !== 'alert' && (
            <button type="button" onClick={cancel}>
              {spec.cancelText || 'Άκυρο'}
            </button>
          )}
          <button type="button" ref={confirmRef} className={spec.danger ? 'primary danger-fill' : 'primary'} disabled={!canConfirm} onClick={confirm}>
            {spec.confirmText || 'ΟΚ'}
          </button>
        </div>
      </div>
    </div>
  );
}
