import { useRegisterSW } from 'virtual:pwa-register/react';

/** Shows a banner when a new build is waiting, so phones never get stuck on an old version. */
export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for a new build every time the app comes back to the foreground.
      if (!reg) return;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update();
      });
    },
  });

  if (!needRefresh) return null;
  return (
    <div className="fixed inset-x-0 bottom-20 z-30 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg">
      <span>A new version is ready.</span>
      <div className="flex gap-2">
        <button className="rounded-lg px-2 py-1 text-gray-300" onClick={() => setNeedRefresh(false)}>Later</button>
        <button className="rounded-lg bg-white px-3 py-1 font-semibold text-gray-900" onClick={() => void updateServiceWorker(true)}>Update</button>
      </div>
    </div>
  );
}
