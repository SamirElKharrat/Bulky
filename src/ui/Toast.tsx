import { useEffect } from "react";
import { create } from "zustand";
import { useStore, type Batch } from "../core/store";
import { t } from "../core/i18n";
import { Ic } from "./icons";

interface Toast { id: number; text: string; bad?: boolean; batch?: Batch | null; done?: string }
const useToast = create<{ toast: Toast | null }>(() => ({ toast: null }));
let last = 0;

/** Aviso de la app: sale abajo unos segundos. Es el mismo en todas las pantallas. */
export const notify = (text: string, bad = false) => useToast.setState({ toast: { id: ++last, text, bad } });

/** Aviso con «Deshacer» para el último lote de copias. done: lo que se dice al deshacer. */
export const notifyUndo = (text: string, done: string) => useToast.setState({ toast: { id: ++last, text, done, batch: useStore.getState().lastBatch } });

/** Va una vez en App. */
export function ToastHost() {
  const toast = useToast((s) => s.toast);
  const batch = useStore((s) => s.lastBatch);
  const undo = useStore((s) => s.undoLastBatch);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => useToast.setState({ toast: null }), toast.batch ? 10000 : toast.bad ? 7000 : 4500);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div key={toast.id} className={`toast${toast.bad ? " bad" : ""}`} role={toast.bad ? "alert" : "status"}>
      <span>{toast.text}</span>
      {/* Solo mientras ese lote siga siendo el último: después ya no se puede deshacer sin equivocarse */}
      {toast.batch && toast.batch === batch && <button onClick={() => { undo(); notify(toast.done ?? ""); }}>{t("Deshacer")}</button>}
      <button className="toast-x" onClick={() => useToast.setState({ toast: null })} aria-label={t("Cerrar aviso")}><Ic n="x" /></button>
    </div>
  );
}
