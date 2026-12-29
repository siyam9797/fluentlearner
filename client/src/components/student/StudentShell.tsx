/**
 * Frame for the student mock test area: sign-in gate, top bar and page container.
 */
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  ChevronUp,
  ClipboardCheck,
  ExternalLink,
  FolderOpen,
  Globe2,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  canAccessAdminDashboard,
  canAccessStudentDashboard,
  canSeeUpcoming,
} from "@shared/roles";
import { MOCK_TESTS_COMING_SOON, MY_BATCH_HIDDEN } from "@shared/mock";
import { trpc } from "@/lib/trpc";
import { Link, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { interTight } from "@/components/home-v2/font";
import { DecorSquare, HV_FIELD } from "@/components/home-v2/primitives";
import { V2 } from "@/components/home-v2/routes";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import SiteLogo from "@/components/SiteLogo";

const fieldClass = HV_FIELD;

function StudentLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const utils = trpc.useUtils();
  const login = trpc.auth.login.useMutation({
    onSuccess: async user => {
      utils.auth.me.setData(undefined, user);
      await utils.auth.me.invalidate();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-[440px] flex-col justify-center px-4 py-16">
      <p className="mb-4 flex items-center gap-2 text-lg">
        <DecorSquare />
        Student area
      </p>
      <h1 className="text-[40px]">IELTS mock tests</h1>
      <p className="mt-3 text-lg text-ink/70">
        Sign in with the account your mentor created for you.
      </p>
      <form onSubmit={submit} className="mt-10 flex flex-col gap-4">
        <label className="flex flex-col gap-2 text-sm font-medium">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            className={fieldClass}
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            className={fieldClass}
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </label>
        {login.error && (
          <p className="text-sm text-brand-red" role="alert">
            {login.error.message}
          </p>
        )}
        <button
          className="hv-btn hv-btn-dark mt-2 w-full"
          disabled={login.isPending}
        >
          <span className="hv-btn-label">
            <span>{login.isPending ? "Signing in…" : "Sign in"}</span>
            <span aria-hidden="true">
              {login.isPending ? "Signing in…" : "Sign in"}
            </span>
          </span>
        </button>
      </form>
      <p className="mt-6 text-sm text-ink/60">
        No account yet? Ask your mentor on WhatsApp, or{" "}
        <Link href={V2.contact} className="underline">
          contact us
        </Link>
        .
      </p>
    </div>
  );
}

export default function StudentShell({
  children,
  bare,
  staffPreview,
}: {
  children: ReactNode;
  bare?: boolean;
  /** Admin preview of a student screen: staff accounts get through instead of students. */
  staffPreview?: boolean;
}) {
  const { user, loading, logout } = useAuth();
  const [pathname, navigate] = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const isStudent = canAccessStudentDashboard(user?.role);
  const { data: studentProfile } = trpc.student.profile.useQuery(undefined, {
    enabled: isStudent && !loading,
  });
  const { get } = useSiteSettings();
  // Page and card colours come from Admin → Settings → Appearance (Background / Card BG).
  const background = get("appearance_light_background", "#F8F7EC");
  const cardBackground = get("appearance_light_card_bg", "#FFFFFF");
  const portalStyle = {
    "--color-cream": background,
    "--student-card": cardBackground,
    backgroundColor: background,
  } as CSSProperties;

  const showBatch = !MY_BATCH_HIDDEN || canSeeUpcoming(user?.role);
  const nav = [
    { label: "Dashboard", href: "/student", icon: LayoutDashboard },
    {
      label: "Practice",
      href: "/student/practice",
      icon: BookOpenCheck,
      children: [
        { label: "By question type", href: "/student/practice" },
        { label: "Full practice", href: "/student/practice/full" },
      ],
    },
    ...(!MOCK_TESTS_COMING_SOON || canSeeUpcoming(user?.role)
      ? [{ label: "Mock tests", href: "/student/mocks", icon: ClipboardCheck }]
      : []),
    { label: "My results", href: "/student/results", icon: BarChart3 },
    ...(showBatch
      ? [{ label: "My batch", href: "/student/batch", icon: CalendarDays }]
      : []),
    { label: "Resources", href: "/student/resources", icon: FolderOpen },
    { label: "Typing practice", href: "/student/typing", icon: Keyboard },
    { label: "My profile", href: "/student/profile", icon: UserRound },
    // The Super Admin can switch back to the admin dashboard.
    ...(user?.role === "super_admin"
      ? [{ label: "Admin dashboard", href: "/admin", icon: ShieldCheck }]
      : []),
  ];

  const mobilePrimary = [
    "/student",
    "/student/practice",
    "/student/mocks",
    "/student/results",
  ];
  const isActive = (href: string) =>
    href === "/student"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
  const moreActive =
    nav.some(i => !mobilePrimary.includes(i.href) && isActive(i.href)) ||
    isActive("/student/settings");

  const signOut = async () => {
    setAccountOpen(false);
    setMoreOpen(false);
    await logout();
    navigate("/student");
  };

  const go = (href: string) => {
    setAccountOpen(false);
    navigate(href);
  };

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node))
        setAccountOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  const gate = loading ? (
    <div
      className="flex min-h-[60vh] items-center justify-center"
      role="status"
    >
      <span className="h-10 w-10 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      <span className="sr-only">Loading</span>
    </div>
  ) : !user ? (
    <StudentLogin />
  ) : staffPreview ? (
    canAccessAdminDashboard(user.role) ? null : (
      <div className="mx-auto max-w-[520px] px-4 py-24 text-center">
        <h1 className="text-[32px]">Staff accounts only</h1>
      </div>
    )
  ) : !isStudent ? (
    <div className="mx-auto max-w-[520px] px-4 py-24 text-center">
      <h1 className="text-[32px]">Student accounts only</h1>
      <p className="mt-3 text-ink/70">
        This account does not have Student access. Create a student account
        under Admin → Users to try the tests, or{" "}
        <button type="button" className="underline" onClick={() => logout()}>
          sign out
        </button>
        .
      </p>
    </div>
  ) : null;

  if (bare)
    return (
      <div
        className={`${interTight.variable} home-v2 min-h-screen`}
        style={portalStyle}
      >
        {gate ?? children}
      </div>
    );

  if (!isStudent || loading) {
    return (
      <div
        className={`${interTight.variable} home-v2 min-h-screen`}
        style={portalStyle}
      >
        <header className="border-b border-ink/10 bg-cream">
          <div className="mx-auto flex h-[72px] max-w-[1230px] items-center px-4">
            <Link href="/student" aria-label="Student dashboard">
              <SiteLogo className="h-9 w-auto" />
            </Link>
          </div>
        </header>
        {gate}
      </div>
    );
  }

  return (
    <div
      className={`${interTight.variable} home-v2 min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]`}
      style={portalStyle}
    >
      <aside className="hidden h-screen flex-col bg-ink text-white lg:sticky lg:top-0 lg:flex">
        <Link
          href="/student"
          aria-label="Student dashboard"
          className="border-b border-white/10 px-7 py-7"
        >
          <SiteLogo on="dark" className="h-9 w-auto" />
        </Link>
        <div className="min-h-0 overflow-y-auto px-5 pt-7">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/35">
            Student portal
          </p>
          <nav className="mt-3 flex flex-col gap-1" aria-label="Student">
            {nav.map(item => (
              <Fragment key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "group flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-3 text-sm font-medium transition-colors",
                    // With a submenu, the page's own entry below carries the highlight.
                    !item.children && pathname === item.href
                      ? "bg-brand-red text-white"
                      : "text-white/65 hover:bg-white/8 hover:text-white"
                  )}
                >
                  <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  {item.label}
                </Link>
                {item.children && (
                  <div className="ml-[21px] flex flex-col gap-1 border-l border-white/10 pl-3">
                    {item.children.map(child => (
                      <Link
                        key={child.href}
                        href={child.href}
                        aria-current={
                          pathname === child.href ? "page" : undefined
                        }
                        className={cn(
                          "rounded-[var(--radius-control)] px-3 py-2 text-sm transition-colors",
                          pathname === child.href
                            ? "bg-brand-red font-medium text-white"
                            : "text-white/55 hover:bg-white/8 hover:text-white"
                        )}
                      >
                        {child.label}
                      </Link>
                    ))}
                  </div>
                )}
              </Fragment>
            ))}
          </nav>
        </div>
        <div
          ref={accountRef}
          className="relative mt-auto border-t border-white/10 p-5"
        >
          {accountOpen && (
            <div className="absolute bottom-[calc(100%+8px)] left-5 right-5 overflow-hidden rounded-[var(--radius-card)] border border-white/10 bg-[#292929] p-2 shadow-[0_18px_45px_rgba(0,0,0,.3)]">
              <div className="flex items-center gap-3 px-2 py-2.5">
                {studentProfile?.avatarUrl ? (
                  <img
                    src={studentProfile.avatarUrl}
                    alt=""
                    className="h-10 w-10 flex-none rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-red text-sm font-semibold uppercase">
                    {(user?.name || user?.email || "S").slice(0, 1)}
                  </span>
                )}
                <span className="min-w-0">
                  <strong className="block truncate text-sm font-medium">
                    {user?.name || "Student"}
                  </strong>
                  <span className="block truncate text-xs text-white/40">
                    {studentProfile?.targetBand
                      ? `Target band ${studentProfile.targetBand}`
                      : "Target band not set"}
                  </span>
                </span>
              </div>
              <div className="my-2 border-t border-white/10" />
              <button
                type="button"
                onClick={() => go("/")}
                className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-white/8 hover:text-white"
              >
                <Globe2 className="h-4 w-4" />
                <span className="flex-1">View website</span>
                <ExternalLink className="h-3.5 w-3.5 text-white/30" />
              </button>
              <button
                type="button"
                onClick={() => go("/student/profile")}
                className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-white/8 hover:text-white"
              >
                <UserRound className="h-4 w-4" />
                My profile
              </button>
              {showBatch && (
                <button
                  type="button"
                  onClick={() => go("/student/batch")}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-white/8 hover:text-white"
                >
                  <CalendarDays className="h-4 w-4" />
                  My batch
                </button>
              )}
              <button
                type="button"
                onClick={() => go("/student/resources")}
                className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-white/8 hover:text-white"
              >
                <FolderOpen className="h-4 w-4" />
                Resources
              </button>
              <button
                type="button"
                onClick={() => go("/student/settings")}
                className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-white/8 hover:text-white"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
              <div className="my-2 border-t border-white/10" />
              <button
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-white/65 hover:bg-red-500/10 hover:text-red-300"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          )}
          <button
            type="button"
            aria-expanded={accountOpen}
            aria-label="Open student account menu"
            onClick={() => setAccountOpen(value => !value)}
            className="flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-white/10 bg-white/5 p-3 text-left transition-colors hover:bg-white/8"
          >
            {studentProfile?.avatarUrl ? (
              <img
                src={studentProfile.avatarUrl}
                alt=""
                className="h-10 w-10 flex-none rounded-full object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-red text-sm font-semibold uppercase">
                {(user?.name || user?.email || "S").slice(0, 1)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-sm font-medium">
                {user?.name || "Student"}
              </strong>
              <span className="block truncate text-xs text-white/40">
                {studentProfile?.targetBand
                  ? `Target band ${studentProfile.targetBand}`
                  : "Set target band"}
              </span>
            </span>
            <ChevronUp
              className={cn(
                "h-4 w-4 text-white/35 transition-transform",
                !accountOpen && "rotate-180"
              )}
            />
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-ink/10 bg-cream/95 backdrop-blur lg:hidden">
          <div className="flex h-16 items-center justify-between px-4">
            <Link href="/student" aria-label="Student dashboard">
              <SiteLogo className="h-8 w-auto" />
            </Link>
            <Link
              href="/student/profile"
              className="rounded-full border border-ink/15 p-1"
              aria-label="Open profile"
            >
              {studentProfile?.avatarUrl ? (
                <img
                  src={studentProfile.avatarUrl}
                  alt=""
                  className="h-8 w-8 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-red text-xs font-semibold uppercase text-white">
                  {(user?.name || user?.email || "S").slice(0, 1)}
                </span>
              )}
            </Link>
          </div>
          {nav.map(
            item =>
              item.children?.some(child => child.href === pathname) && (
                <nav
                  key={item.href}
                  className="flex gap-4 px-4 pb-3"
                  aria-label={item.label}
                >
                  {item.children.map(child => (
                    <Link
                      key={child.href}
                      href={child.href}
                      className={cn(
                        "border-b-2 pb-1 text-xs font-medium",
                        pathname === child.href
                          ? "border-brand-red text-ink"
                          : "border-transparent text-ink/55"
                      )}
                    >
                      {child.label}
                    </Link>
                  ))}
                </nav>
              )
          )}
        </header>
        <main className="pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
        </main>
      </div>

      {/* Mobile: bottom tab bar with the main areas and a "More" sheet. */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More"
        >
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink/50"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-[20px] bg-cream px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4 shadow-[0_-12px_40px_rgba(0,0,0,.2)]">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold">More</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMoreOpen(false)}
                className="rounded-full p-2 hover:bg-ink/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                ...nav.filter(i => !mobilePrimary.includes(i.href)),
                {
                  label: "Settings",
                  href: "/student/settings",
                  icon: Settings,
                },
              ].map(item => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] px-2 py-3 text-center text-xs font-medium",
                    isActive(item.href)
                      ? "bg-ink text-white"
                      : "bg-[var(--student-card)] text-ink ring-1 ring-ink/10"
                  )}
                >
                  <item.icon className="h-5 w-5" aria-hidden="true" />
                  {item.label}
                </Link>
              ))}
              <Link
                href="/"
                className="flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] bg-[var(--student-card)] px-2 py-3 text-center text-xs font-medium ring-1 ring-ink/10"
              >
                <Globe2 className="h-5 w-5" aria-hidden="true" />
                Website
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] bg-[var(--student-card)] px-2 py-3 text-center text-xs font-medium text-brand-red ring-1 ring-ink/10"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
      <nav
        className="fixed inset-x-0 bottom-0 z-[60] border-t border-ink/10 bg-cream/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Student"
      >
        <div className="mx-auto grid max-w-[560px] auto-cols-fr grid-flow-col">
          {nav
            .filter(item => mobilePrimary.includes(item.href))
            .map(item => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium",
                  isActive(item.href) && !moreOpen
                    ? "text-brand-red"
                    : "text-ink/60"
                )}
              >
                <item.icon className="h-[22px] w-[22px]" aria-hidden="true" />
                {item.label === "Mock tests"
                  ? "Mocks"
                  : item.label === "My results"
                    ? "Results"
                    : item.label}
              </Link>
            ))}
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(v => !v)}
            className={cn(
              "flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium",
              moreOpen || moreActive ? "text-brand-red" : "text-ink/60"
            )}
          >
            <Menu className="h-[22px] w-[22px]" aria-hidden="true" />
            More
          </button>
        </div>
      </nav>
    </div>
  );
}
