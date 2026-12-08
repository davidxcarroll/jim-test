'use client'

import { useEffect } from 'react'

export default function Error({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 text-center">
      <div className="px-2 text-2xl font-chakra uppercase font-bold bg-black text-white">
        Something went wrong
      </div>
      <button
        onClick={() => window.location.reload()}
        className="px-4 py-2 font-chakra uppercase font-bold border-2 border-black"
      >
        Reload
      </button>
    </div>
  )
}
