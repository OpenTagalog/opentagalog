// Google sign-in inside the Android app: the phone's own account picker, through the "SocialLogin" plugin
// (reached through the app's bridge object; the website carries no copy of the plugin's code).
// Used for Drive sync (sync.ts, with the Drive scope) and for the recorder sign-in (audio.ts, default scopes).
import { NATIVE_GOOGLE_CLIENT_ID } from "../lib/config";

let ready = false;

export function nativePlugin(): any {
    const plugin = (window as any).Capacitor?.Plugins?.SocialLogin;
    if (!plugin) throw new Error("Google sign-in is not available in this app.");
    return plugin;
}

/** Signs in with the phone's Google account. quiet: pick the account without asking when there is only one. Returns the plugin's result (idToken, accessToken, profile). */
export async function nativeLogin(scopes: string[] = [], quiet = false): Promise<any> {
    const plugin = nativePlugin();
    if (!ready) {
        await plugin.initialize({ google: { webClientId: NATIVE_GOOGLE_CLIENT_ID } });
        ready = true;
    }
    const options: Record<string, unknown> = {};
    if (scopes.length) options.scopes = scopes;
    if (quiet) Object.assign(options, { style: "bottom", autoSelectEnabled: true });
    const res = await plugin.login({ provider: "google", options });
    return res?.result;
}
