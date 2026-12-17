// Installing the site as an app. Chrome, Edge and Samsung Internet can start the install from a button
// (the browser event is kept here); other browsers (Firefox, Safari) install from their own menu, so for
// them the "Install the app" links lead to the instructions.
let deferred: any = null;
const listeners = new Set<() => void>();

export const isInstalled = (): boolean => matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
export const canPrompt = (): boolean => !!deferred;
export const onInstallChange = (f: () => void): void => void listeners.add(f);

window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    listeners.forEach((f) => f());
});
window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((f) => f());
});

export async function promptInstall(): Promise<void> {
    if (!deferred) return;
    const e = deferred;
    deferred = null;
    await e.prompt();
    await e.userChoice;
    listeners.forEach((f) => f());
}

/** Makes every link marked data-install start the install where the browser allows it; otherwise it just opens the instructions. */
export function mountInstallLinks(): void {
    const links = document.querySelectorAll<HTMLAnchorElement>("a[data-install]");
    const refresh = () => links.forEach((a) => (a.hidden = isInstalled()));
    links.forEach((a) =>
        a.addEventListener("click", (ev) => {
            if (canPrompt()) {
                ev.preventDefault();
                void promptInstall();
            }
        }),
    );
    onInstallChange(refresh);
    refresh();
}
