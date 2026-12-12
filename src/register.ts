export function registerOffline(): void {
  if (!import.meta.env.PROD || import.meta.env.MODE === 'standalone' || !('serviceWorker' in navigator))
    return
  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    .catch((error) => console.warn('离线缓存不可用', error))
}
