"use client";

import { useCallback, useMemo, useState } from "react";
import { CategoryFormDialog } from "@/components/categories/CategoryFormDialog";
import { BottomNav } from "@/components/layout/BottomNav";
import { MobileMenu } from "@/components/layout/MobileMenu";
import {
  PendingCountsProvider,
  type PendingCounts,
} from "@/components/layout/PendingCounts";
import { Sidebar, type SidebarCategory } from "@/components/layout/Sidebar";
import type { UserInfo } from "@/components/layout/UserMenu";
import { LiveSyncProvider } from "@/components/sync/LiveSync";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n/locale-context";
import { createBrowserLiveSync } from "@/lib/live-sync-browser";
import { useDayChangeRefresh } from "@/hooks/useDayChangeRefresh";
import { notifyModalNavigation } from "@/hooks/useModalHistory";

type AppShellProps = {
  /** Whose live-sync channel this shell listens to */
  userId: string;
  user: UserInfo;
  categories: SidebarCategory[];
  children: React.ReactNode;
};

export function AppShell({
  userId,
  user,
  categories: serverCategories,
  children,
}: AppShellProps) {
  const t = useT();
  // Shared by every authenticated page, so all of them follow the user's day
  useDayChangeRefresh();
  // One per user; it only connects once something subscribes, in the browser
  const liveSync = useMemo(() => createBrowserLiveSync(userId), [userId]);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Counts reported by a task board after it reconciles; dropped as soon as
  // the layout renders again, since its counts are then just as fresh.
  const [reported, setReported] = useState<PendingCounts>({});
  const [prevServer, setPrevServer] = useState(serverCategories);
  if (serverCategories !== prevServer) {
    setPrevServer(serverCategories);
    setReported({});
  }
  const reportCounts = useCallback(
    (counts: PendingCounts) =>
      setReported((prev) => ({ ...prev, ...counts })),
    []
  );
  const categories = serverCategories.map((c) =>
    c.id in reported ? { ...c, taskCount: reported[c.id] } : c
  );

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <Sidebar
        user={user}
        categories={categories}
        onNewCategory={() => setCategoryDialogOpen(true)}
      />

      {/* Content leaves room for the collapsed sidebar (desktop) and the
          bottom navbar (mobile) */}
      <main className="flex-1 pb-[var(--bottom-nav-h)] md:pb-0 md:pl-16">
        {/* Con el panel lateral montado, contenido y panel se centran juntos:
            el bloque visible va del contenido (a 32 del borde del contenedor)
            al final del panel (64 + 320 más allá), así que su centro queda
            192 px a la derecha del centro del contenedor, que se corre eso
            (`-left-48`). `left` relativo no altera el layout ni crea un
            contenedor para lo `fixed`, a diferencia de un transform. */}
        <div className="relative mx-auto w-full max-w-4xl px-4 py-6 has-[[data-side-panel]]:-left-48 md:px-8">
          <LiveSyncProvider value={liveSync}>
            <PendingCountsProvider value={reportCounts}>
              {children}
            </PendingCountsProvider>
          </LiveSyncProvider>
        </div>
      </main>

      {/* Mobile: bottom navbar; the menu is a sheet the button toggles
          open and closed */}
      <BottomNav menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((o) => !o)} />
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        {/* El menú llega hasta arriba pero se detiene sobre la barra inferior:
            así no queda fondo visible y el botón Menú sigue a mano para
            cerrarlo con un segundo toque. */}
        <SheetContent
          side="bottom"
          className="top-0 bottom-[var(--bottom-nav-h)] h-auto overflow-y-auto rounded-none pb-4"
        >
          <SheetHeader className="pb-0">
            <SheetTitle>{t.nav.menu}</SheetTitle>
          </SheetHeader>
          <div className="px-4 pb-4">
            <MobileMenu
              user={user}
              categories={categories}
              onNavigate={() => {
                // El <Link> va a navegar: el centinela del sheet se abandona
                // en vez de gastarse, para que el salto no caiga ya sobre la
                // ruta nueva y eche al usuario de ella.
                notifyModalNavigation();
                setMenuOpen(false);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>

      <CategoryFormDialog
        open={categoryDialogOpen}
        onOpenChange={setCategoryDialogOpen}
      />
    </div>
  );
}
