import { GlobalContext } from "./GlobalContext";

/**
 * Whether the full log of each TRM action is saved on the system (transaction /ATRM/LOG).
 * On unless turned off with `trm settings -s fullLogOnSystem=false`.
 * Settings set in this process are still strings until the settings file is read again.
 */
export function isFullLogOnSystemEnabled(): boolean {
    try {
        const value: unknown = GlobalContext.getInstance().getSettings().fullLogOnSystem;
        return !(value === false || value === 'false');
    } catch {
        return true;
    }
}
