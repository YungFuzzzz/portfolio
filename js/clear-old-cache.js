// Remove the cache and service worker created by older portfolio versions.
if ("serviceWorker" in navigator) {
    const oldScope = new URL("./", document.currentScript.src).href;
    navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations
            .filter((registration) => registration.scope === oldScope)
            .forEach((registration) => registration.unregister());
    });
}

if ("caches" in window) {
    caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("portfolio-assets-")).map((key) => caches.delete(key)))
    );
}
