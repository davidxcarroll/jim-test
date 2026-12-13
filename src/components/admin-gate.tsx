'use client'

import { ReactNode } from 'react'
import { useAuthStore } from '@/store/auth-store'
import { isAdminUser } from '@/utils/admin-user'

/** Renders children only for the admin account; everyone else sees "Not found". */
export function AdminGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuthStore()

  if (loading) return null

  if (!isAdminUser(user?.uid)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="px-2 text-2xl font-chakra uppercase font-bold bg-black text-white">Not found</div>
      </div>
    )
  }

  return <>{children}</>
}
