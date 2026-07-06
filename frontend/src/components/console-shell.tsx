"use client";

/**
 * Estrutura visual comum das páginas autenticadas.
 * Reúne navegação por perfil, cabeçalho, informação da origem da ligação e rodapé.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  MapPin,
  Server,
  Settings,
  ShieldCheck,
  UserCog,
  UserRound,
  Network,
  ScrollText,
  KeyRound,
  Users,
  ClipboardList,
  GitBranch,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { roleNames, type Role } from "@/lib/user-roles";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
};

const NAV_ITEMS: NavItem[] = [
  // A propriedade roles define quem pode ver cada entrada de navegação.
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/vmp-network", label: "Rede VMP", icon: GitBranch, roles: ["admin"] },
  { href: "/servers", label: "Servidores", icon: Server, roles: ["admin"] },
  { href: "/network", label: "Redes", icon: Network, roles: ["admin", "manager"] },
  { href: "/groups", label: "Grupos", icon: Users, roles: ["admin", "manager"] },
  { href: "/peers", label: "Peers", icon: KeyRound, roles: ["admin", "manager", "user"] },
  { href: "/users", label: "Utilizadores", icon: UserCog, roles: ["admin"] },
  { href: "/agent-tasks", label: "Tarefas", icon: ClipboardList, roles: ["admin"] },
  { href: "/logs", label: "Logs", icon: ScrollText, roles: ["admin"] },
  { href: "/settings", label: "Definições", icon: Settings, roles: ["admin"] },
  { href: "/profile", label: "O meu perfil", icon: UserRound, roles: ["admin", "manager", "user"] },
];

function navItemClass(isActive: boolean): string {
  if (isActive) {
    return "bg-[var(--brand)] text-white border-[var(--brand)]";
  }

  return "bg-transparent text-[var(--foreground)] border-[var(--line)] hover:bg-[var(--brand-soft)]";
}

type ConsoleShellProps = {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  headerAction?: React.ReactNode;
};

type OriginInfo = {
  ip: string;
  secure: boolean;
  source: "wireguard" | "server-egress" | "private" | "public";
  network: {
    id: number;
    name: string;
    cidr: string;
    interfaceName: string;
  } | null;
  server: {
    id: number;
    name: string;
    endpointHost: string;
  } | null;
  geo: {
    country?: string;
    countryCode?: string;
    regionName?: string;
    city?: string;
    isp?: string;
  } | null;
};

function countryFlag(countryCode?: string) {
  if (!countryCode || countryCode.length !== 2) return "🏳";

  return countryCode
    .toUpperCase()
    .split("")
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join("");
}

function UserStatus() {
  const { user, logout } = useAuth();
  const protectedFetch = useProtectedFetch();
  const [origin, setOrigin] = useState<OriginInfo | null>(null);

  useEffect(() => {
    if (!user) return;

    let cancelled = false;

    const loadOrigin = async () => {
      // Identifica se a sessão chega pela rede protegida e apresenta essa origem.
      const result = await protectedFetch<OriginInfo>("/auth/origin");

      if (!cancelled && !result.error && result.data) {
        setOrigin(result.data);
      }
    };

    void loadOrigin();

    return () => {
      // Ignora respostas tardias quando a sessão muda ou o componente é desmontado.
      cancelled = true;
    };
  }, [protectedFetch, user]);

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--brand-soft)]"
      >
        Login
      </Link>
    );
  }

  const locationText = origin?.secure && origin.network
    ? `${origin.network.name} · ${origin.network.cidr}`
    : origin?.secure && origin.server
      ? `Saída validada: ${origin.server.name} · ${origin.server.endpointHost}`
    : [origin?.geo?.city, origin?.geo?.country].filter(Boolean).join(", ") ||
      origin?.geo?.isp ||
      "Localização indefinida";
  const secureLabel = origin?.source === "server-egress"
    ? "Seguro via servidor"
    : "Seguro";

  return (
      <div className="flex min-h-[4rem] w-full max-w-full flex-col justify-center gap-1 rounded-2xl border border-[var(--line)] bg-white px-3 py-2 text-sm text-[var(--muted)] md:w-[24rem]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="truncate font-semibold text-[var(--foreground)]">{user.name}</span>
        <span className="rounded-full bg-[var(--brand-soft)] px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--brand-strong)]">
          {roleNames[user.role]}
        </span>
        <button
          type="button"
          onClick={logout}
          className="rounded-full bg-[var(--line)] px-3 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--brand-soft)]"
        >
          Sair
        </button>
      </div>
        {origin ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1 font-medium text-[var(--foreground)]">
              <MapPin className="h-3.5 w-3.5" />
              <span>{countryFlag(origin.geo?.countryCode)}</span>
              <span className="truncate">{origin.ip}</span>
            </span>
            {origin.secure ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f6ee] px-2 py-0.5 font-semibold text-[#166534]">
                <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
                <ShieldCheck className="h-3.5 w-3.5" />
                {secureLabel}
              </span>
            ) : null}
            <span className="min-w-0 flex-1 truncate text-[var(--muted)]">
              {locationText}
            </span>
          </div>
        ) : null}
      </div>
  );
}

export function ConsoleShell({
  title,
  subtitle,
  children,
  headerAction,
}: ConsoleShellProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const sidebarRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const [sidebarHeight, setSidebarHeight] = useState<number | null>(null);
  const [mainMinHeight, setMainMinHeight] = useState<number | null>(null);
  const role = user?.role ?? "user";
  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role)),
    [role],
  );

  useEffect(() => {
    // Evita que páginas curtas deixem o rodapé acima do final da navegação lateral.
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    const updateLayoutHeights = () => {
      const nextSidebarHeight = Math.ceil(sidebar.getBoundingClientRect().height);
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 0;
      const footerHeight = footerRef.current?.getBoundingClientRect().height ?? 0;
      const verticalGaps = 48;

      setSidebarHeight(nextSidebarHeight);
      setMainMinHeight(Math.max(0, nextSidebarHeight - headerHeight - footerHeight - verticalGaps));
    };

    updateLayoutHeights();

    const observer = new ResizeObserver(updateLayoutHeights);
    observer.observe(sidebar);
    if (headerRef.current) observer.observe(headerRef.current);
    if (footerRef.current) observer.observe(footerRef.current);
    window.addEventListener("resize", updateLayoutHeights);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateLayoutHeights);
    };
  }, [visibleNavItems]);

  return (
    <div className="app-bg min-h-screen overflow-x-hidden p-3 sm:p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-[96rem] min-w-0 gap-4 lg:gap-6">
        <aside
          ref={sidebarRef}
          className="panel hidden h-fit w-72 shrink-0 self-start p-5 lg:block"
        >
          <div className="mb-6 rounded-2xl border border-[var(--line)] bg-white p-4">
            <h2 className="mt-2 text-xl font-semibold text-[var(--foreground)]">
              VMP Console
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Supervisão de servidores, redes, peers e logs detalhados.
            </p>
          </div>

          <nav className="space-y-2">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${navItemClass(isActive)}`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <div
          className="flex min-w-0 flex-1 flex-col gap-4 lg:gap-6"
          style={sidebarHeight ? { minHeight: sidebarHeight } : undefined}
        >
          <header ref={headerRef} className="panel reveal-up p-4 sm:p-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
              <div className="min-w-0">
                
                <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{title}</h1>
                <p className="mt-1 text-sm text-[var(--muted)] sm:text-base">{subtitle}</p>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-3 md:w-[24rem] md:justify-self-end">
                {headerAction}
                <UserStatus />
              </div>
            </div>

            <div className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold ${navItemClass(isActive)}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </header>

          <main
            className="console-main flex flex-1 flex-col gap-4 lg:gap-6"
            style={mainMinHeight ? { minHeight: mainMinHeight } : undefined}
          >
            {children}
          </main>

          <footer
            ref={footerRef}
            className="panel-soft px-4 py-3 text-xs text-[var(--muted)] sm:px-5"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span>VMP Console</span>
              <span>Gestão WireGuard e auditoria operacional</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
