import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  fetchBranches,
  fetchChatMessages,
  fetchChatThreads,
  fetchCommodities,
  fetchOrders,
  fetchPriceHistory,
  fetchProducts,
  fetchVendors,
  isApiConfigured,
} from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useBranchStore } from '@/stores/branch-store'
import { useChatStore } from '@/stores/chat-store'
import { useCommodityStore } from '@/stores/commodity-store'
import { hydrateCustomerProfile } from '@/stores/customer-profile-store'
import { useSessionStore } from '@/stores/session-reset-store'
import { useOrderStore } from '@/stores/order-store'
import { useProductStore } from '@/stores/product-store'
import { useVendorStore } from '@/stores/vendor-store'
import { useVendorUserStore } from '@/stores/vendor-user-store'

export function useBackendSync() {
  const restoreSession = useAuthStore((s) => s.restoreSession)
  const user = useAuthStore((s) => s.user)
  const jwt = useAuthStore((s) => s.jwt)
  const [catalogReady, setCatalogReady] = useState(!isApiConfigured())
  const [catalogError, setCatalogError] = useState<string | null>(null)

  useEffect(() => {
    void restoreSession()
  }, [restoreSession])

  useEffect(() => {
    if (!isApiConfigured()) {
      setCatalogReady(true)
      return
    }

    let cancelled = false
    const maxAttempts = 3

    async function loadCatalog() {
      setCatalogReady(false)
      setCatalogError(null)

      let lastMessage = 'Unable to load catalog from the API.'
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (cancelled) return
        try {
          const [branches, commodities, vendorBundle, products] =
            await Promise.all([
              fetchBranches(),
              fetchCommodities(),
              fetchVendors(),
              fetchProducts(),
            ])

          // Always hydrate global stores. StrictMode remounts cancel the first
          // effect; discarding a successful fetch left every data page empty
          // until a full browser refresh.
          useBranchStore.setState({ branches })
          useCommodityStore.setState({ commodities })
          useVendorStore.setState({ vendors: vendorBundle.vendors })
          useVendorUserStore.setState((state) => {
            const byId = new Map(state.users.map((u) => [u.id, u]))
            for (const owner of vendorBundle.owners) {
              byId.set(owner.id, {
                ...byId.get(owner.id),
                ...owner,
                password: '',
              })
            }
            return { users: [...byId.values()] }
          })
          useProductStore.setState({ products })

          // If the user already signed in before the catalog finished, lock the
          // workspace to their own stores now (not another vendor's).
          const signedIn = useAuthStore.getState().user
          if (signedIn?.role === 'vendor') {
            const ownedIds =
              signedIn.ownedVendorIds?.length > 0
                ? signedIn.ownedVendorIds
                : vendorBundle.vendors
                    .filter((v) => v.ownerUserId === signedIn.id)
                    .map((v) => v.id)
            if (ownedIds.length > 0) {
              useVendorStore.setState((state) => ({
                vendors: state.vendors.map((v) =>
                  ownedIds.includes(v.id)
                    ? { ...v, ownerUserId: signedIn.id }
                    : v,
                ),
              }))
            }
            useSessionStore.setState({ activeVendorId: ownedIds[0] ?? '' })
          }

          if (!cancelled) {
            setCatalogError(null)
            setCatalogReady(true)
          }
          return
        } catch (error) {
          lastMessage =
            error instanceof Error
              ? error.message
              : 'Unable to load catalog from the API.'
          if (cancelled) return
          if (attempt < maxAttempts) {
            await new Promise((resolve) =>
              window.setTimeout(resolve, 400 * attempt),
            )
          }
        }
      }

      if (cancelled) return
      setCatalogError(lastMessage)
      // Keep the shell open so the user can retry with a refresh, but toast
      // makes the empty catalog obvious instead of a silent blank page.
      setCatalogReady(true)
      toast.error(`Backend: ${lastMessage}`)
    }

    void loadCatalog()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!isApiConfigured() || !jwt || !user) {
      if (isApiConfigured() && !jwt) {
        useOrderStore.setState({ orders: [] })
        useChatStore.setState({ threads: [], messages: [] })
      }
      return
    }

    let cancelled = false

    async function loadPrivate() {
      // Lock the vendor workspace before fetching so list pages filter correctly
      // as soon as orders arrive (no refresh needed).
      if (user!.role === 'vendor') {
        const ownedIds =
          user!.ownedVendorIds?.length > 0
            ? user!.ownedVendorIds
            : useVendorStore
                .getState()
                .vendors.filter((v) => v.ownerUserId === user!.id)
                .map((v) => v.id)

        if (ownedIds.length > 0) {
          useVendorStore.setState((state) => ({
            vendors: state.vendors.map((v) =>
              ownedIds.includes(v.id)
                ? { ...v, ownerUserId: user!.id }
                : v,
            ),
          }))
        }
        // Empty string when the vendor has no store yet; the layout shows a
        // "no store assigned" screen in that case.
        useSessionStore.setState({ activeVendorId: ownedIds[0] ?? '' })
      }

      try {
        const orders = await fetchOrders()
        // Apply even if this effect was cleaned up — next mount can reuse it.
        useOrderStore.setState({ orders })
      } catch {
        // Orders endpoint may be restricted for this role.
      }

      try {
        if (user!.role === 'lgu-admin') {
          const history = await fetchPriceHistory()
          useCommodityStore.setState({ priceHistory: history })
        }
      } catch {
        // Price history is LGU-only.
      }

      if (user!.role === 'customer') {
        // Restores saved drop-off details after a session restore or sign-in.
        await hydrateCustomerProfile()
      }

      try {
        if (user!.role === 'customer' || user!.role === 'vendor') {
          const [threads, messages] = await Promise.all([
            fetchChatThreads(),
            fetchChatMessages(),
          ])
          useChatStore.setState({ threads, messages })
        }
      } catch {
        // Chat may be unavailable for this session.
      }

      if (cancelled) return
    }

    void loadPrivate()
    return () => {
      cancelled = true
    }
  }, [jwt, user])

  return { catalogReady, catalogError, apiConfigured: isApiConfigured() }
}
