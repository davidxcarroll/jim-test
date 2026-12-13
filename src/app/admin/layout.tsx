import { ReactNode } from 'react'
import { AdminGate } from '@/components/admin-gate'

export default function AdminOnlyLayout({ children }: { children: ReactNode }) {
  return <AdminGate>{children}</AdminGate>
}
