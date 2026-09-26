export const APP_VERSION = 'Blue Lagoon Consulting - 2026 - v1.0.0';

export const BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

/** Version + build id on every screen so a stale iOS PWA cache is obvious. */
export function VersionFooter() {
  return (
    <footer className="px-6 pt-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-center text-xs text-slate-400">
      {APP_VERSION} · {BUILD_ID}
    </footer>
  );
}
