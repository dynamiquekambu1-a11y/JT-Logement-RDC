import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'

const Ctx = createContext<(msg: string) => void>(() => {})
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const toast = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2600) }, [])
  return (
    <Ctx.Provider value={toast}>
      {children}
      {msg && <div role="status" className="fixed bottom-20 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg md:bottom-6"><CheckCircle2 size={16} className="text-emerald-400" />{msg}</div>}
    </Ctx.Provider>
  )
}
