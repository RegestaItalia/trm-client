import axios from "axios";
import { maxSatisfying } from "semver";

/** A firewall can drop the request instead of refusing it: don't hold the command (ms). */
const NPM_TIMEOUT = 5000;

export async function getNpmPackageLatestVersion(packageName: string, range?: string): Promise<{ actualLatest: string, latest: string }> {
    const response = await axios.get(`https://registry.npmjs.org/${packageName}`, { timeout: NPM_TIMEOUT });
    const actualLatest = response.data['dist-tags'].latest;
    if (!range) {
        return { actualLatest, latest: actualLatest };
    } else {
        return {
            latest: maxSatisfying(Object.keys(response.data.versions || {}), range),
            actualLatest
        }
    }
}