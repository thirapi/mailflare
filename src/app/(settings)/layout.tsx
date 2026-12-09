"use client";

import { SkipToContent } from "@/components/skip-to-content";
import Link from "next/link";
import { HelpCircle } from "@/components/icons";
import { AuthGuard } from "@/components/auth/auth-guard";
import { ComposeProvider } from "@/components/compose/compose-context";
import { FloatingComposer } from "@/components/compose/floating-composer";
import { MailSearchInput } from "@/components/mail-search/mail-search-input";
import { MailSearchProvider } from "@/components/mail-search/mail-search-context";
import { MailboxProvider } from "@/components/mailbox-provider";
import { MailboxSelector } from "@/components/mailbox-selector";
import { DashboardNav } from "@/components/dashboard-nav";
import { SidebarProvider } from "@/components/sidebar-state";
import { ShortcutsProvider } from "@/components/shortcuts";
import { SidebarAside, MobileMenuButton } from "@/components/sidebar-aside";
import { RouteTitle } from "@/components/route-title";
import { AsciiWallpaperLayer } from "@/components/ascii/wallpapers/ascii-wallpaper-layer";
import { ThemeCustomizerButton } from "@/components/ascii/wallpapers/theme-customizer-drawer";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <SidebarProvider mobileOverlay>
        <MailboxProvider>
          <ComposeProvider>
            <MailSearchProvider>
              <ShortcutsProvider>
                <RouteTitle />
                <div data-wallpaper-shell="" className="relative isolate grid h-[100dvh] grid-cols-[minmax(0,1fr)] md:grid-cols-[var(--sidebar-width)_minmax(0,1fr)] overflow-hidden bg-[#f6f8fc] transition-[grid-template-columns] layout-motion motion-reduce:transition-none" style={{ transitionDuration: "var(--sidebar-transition-duration)" }}>
                  <AsciiWallpaperLayer />
                  <SkipToContent />
                  <SidebarAside>
                    <DashboardNav />
                  </SidebarAside>
                  <div className="relative z-10 flex min-h-0 min-w-0 flex-col">
                    <header className="flex h-16 w-full shrink-0 items-center gap-4 pr-4 text-sm">
                      <MobileMenuButton className="ml-2" />
                      <MailSearchInput />
                      {/* <Link
                    href="/settings/account"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-200"
                  >
                    <HelpCircle className="h-5 w-5" />
                  </Link> */}
                      <ThemeCustomizerButton />
                      <MailboxSelector />
                    </header>
                    <main id="main-content" tabIndex={-1} className="focus:outline-none page-flush min-h-0 flex-1 overflow-y-auto max-md:rounded-t-3xl max-md:bg-white overscroll-contain scrollbar-gutter-stable">
                      {children}
                    </main>
                  </div>
                  <FloatingComposer />
                </div>
              </ShortcutsProvider>
            </MailSearchProvider>
          </ComposeProvider>
        </MailboxProvider>
      </SidebarProvider>
    </AuthGuard>
  );
}
