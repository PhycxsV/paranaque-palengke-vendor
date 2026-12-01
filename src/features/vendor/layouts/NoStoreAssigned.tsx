import { LogOut, RefreshCw, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface NoStoreAssignedProps {
  onSignOut: () => void
}

/**
 * Shown to a vendor account that does not own any store yet.
 * Nothing from other stores is rendered here.
 */
export function NoStoreAssigned({ onSignOut }: NoStoreAssignedProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-warm-white px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-100 text-primary">
          <Store className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-display text-xl font-extrabold text-primary-deep">
          No store assigned yet
        </h1>
        <p className="mt-2 text-sm text-muted">
          Your account is ready, but the LGU has not assigned a store to it yet.
          Please contact the LGU office so they can assign your stall. Once a
          store is assigned, select &quot;Check again&quot;.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button
            type="button"
            className="gap-2"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="h-4 w-4" />
            Check again
          </Button>
          <Button type="button" variant="outline" className="gap-2" onClick={onSignOut}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </div>
    </div>
  )
}
