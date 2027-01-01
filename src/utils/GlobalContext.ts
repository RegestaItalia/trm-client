import path from "path";
import { Cache, CacheData, getNodeRfcPackage, getNpmPackageLatestVersion, getRoamingFolder, getRoamingPath, getTempFolder } from ".";
import * as fs from "fs";
import { SettingsData } from ".";
import * as ini from "ini";
import { IConnect, Logger, RESTConnect, RFCConnect, Plugin, getGlobalNodeModules as commonsGetGlobalNodeModules, PluginModule } from "trm-commons";
import { ISystemConnector, RESTSystemConnector, RFCSystemConnector } from "trm-core";
import { RegistryAlias } from "../registryAlias";

const CACHE_FILE_NAME = ".cache";
const SETTINGS_FILE_NAME = "settings.ini";

class RESTConnectExtended extends RESTConnect {

    public getSystemConnector(): ISystemConnector {
        const data = this.getData();
        return new RESTSystemConnector(data, data);
    }

}
class RFCConnectExtended extends RFCConnect {

    public getSystemConnector(): ISystemConnector {
        const data = this.getData();
        return new RFCSystemConnector(data, data, getTempFolder(), GlobalContext.getInstance().getGlobalNodeModules());
    }

}

export class GlobalContext {
    private static _instance: GlobalContext = null;

    private _pluginsLoaded: boolean = false;
    private _settings: SettingsData;
    private _cache: CacheData;
    private _connections: IConnect[] = [];
    private _plugins: PluginModule[] = [];

    constructor() {
        //load settings
        this._settings = this.getSettingsInternal();
        //load cache
        this._cache = this.getCacheInternal();
        if (typeof (this._settings.r3transDocker) !== 'boolean') {
            if (process.platform === 'darwin') {
                Logger.info(`R3trans defaults to docker in darwin os.`, true);
                this._settings.r3transDocker = true;
            }
        }
    }

    public getSettings(): SettingsData {
        return this._settings;
    }

    /**
     * Global node_modules: where the running client is installed when installed globally,
     * otherwise detected (TRM_GLOBAL_NODE_MODULES environment variable, npm, node prefix).
     * Not cached, as it changes with the node/npm in use.
     */
    public getGlobalNodeModules(): string {
        return commonsGetGlobalNodeModules();
    }

    public getLatestVersion(): string {
        if (!this.isStringCacheEntryValid(this._cache.latestVersion)) {
            throw new Error(`Client latest version cache is not loaded.`);
        }
        return this._cache.latestVersion.data;
    }

    public async load() {
        //latest version
        const latestVersionCache = this._cache.latestVersion;
        if (!this.isStringCacheEntryValid(latestVersionCache, this.getSettings().cliUpdateCheckCache)) {
            Logger.loading(`Cache expired, setting client latest version...`, true);
            //only used to suggest an update: without access to npm the command must still run
            try {
                const version = (await getNpmPackageLatestVersion('trm-client')).latest;
                Logger.log(`Client latest version set to ${version}`, true);
                this.setCache('latestVersion', version);
            } catch (e) {
                Logger.log(`Couldn't check the client latest version: ${e instanceof Error ? e.message : String(e)}`, true);
            }
        }
        //load plugins
        if (!this._pluginsLoaded) {
            Logger.loading(`Loading plugins...`, true);
            const globalNodeModules = this.getGlobalNodeModules();
            Logger.log(`Global node modules: ${globalNodeModules}`, true);
            this._plugins = await Plugin.load({
                globalNodeModulesPath: globalNodeModules
            });
            Logger.log(`Loaded ${this._plugins.length} plugins: ${this._plugins.map(o => o.name).join(', ')}`, true);
            Logger.loading(`Calling event onContextLoadConnections...`, true);
            this._connections = await Plugin.call<IConnect[]>("client", "onContextLoadConnections", getNodeRfcPackage() ? [new RFCConnectExtended(), new RESTConnectExtended()] : [new RESTConnectExtended()]);
            this._pluginsLoaded = true;
        }
    }

    public getPlugins(): PluginModule[] {
        return this._plugins;
    }

    public getConnections(): IConnect[] {
        return this.cloneArrayOfInstances(this._connections);
    }

    public setSetting(key: string, value: string): void {
        const filePath = this.getSettingsFilePath();
        this._settings[key] = value;
        this.generateSettingsFile(this._settings, filePath);
    }

    public setCache(key: string, value: any): void {
        const filePath = this.getCacheFilePath();
        this._cache[key] = {
            ts: Date.now(),
            data: value
        };
        this.generateCacheFile(this._cache, filePath);
    }

    private cloneInstance<T>(obj: T): T {
        return Object.assign(Object.create(Object.getPrototypeOf(obj)), obj);
    }

    private cloneArrayOfInstances<T>(arr: T[]): T[] {
        return arr.map(this.cloneInstance);
    }

    private getSettingsFilePath(): string {
        return path.join(getRoamingFolder(), SETTINGS_FILE_NAME);
    }

    private getCacheFilePath(): string {
        return path.join(getRoamingFolder(), CACHE_FILE_NAME);
    }

    private getDefaultSettings(): SettingsData {
        var sapLandscape: string;
        switch (process.platform) {
            case 'win32':
                sapLandscape = path.join(getRoamingPath(), 'SAP', 'Common', 'SAPUILandscape.xml');
                break;
            case 'darwin':
                sapLandscape = path.join(getRoamingPath(), 'SAP', 'SAPGUILandscape.xml');
                break;
            default:
                break;
        }
        if (!sapLandscape || !fs.existsSync(sapLandscape)) {
            sapLandscape = undefined;
        }
        const registryAliases = RegistryAlias.getAll();
        return {
            loggerType: 'AUTO',
            logOutputFolder: 'default',
            cliUpdateCheckCache: 60,
            guiRegistryAutoConnect: registryAliases.length === 1,
            guiRegistryAutoConnectAlias: registryAliases.length === 1 ? registryAliases[0].alias : undefined,
            guiSystemAutoConnect: false,
            sapLandscape,
            telemetry: false,
            fullLogOnSystem: true
        }
    }

    private getSettingsInternal(): SettingsData {
        const defaultSettings = this.getDefaultSettings();
        const filePath = this.getSettingsFilePath();
        try {
            const sIni = fs.readFileSync(filePath).toString();
            const settingsData = ini.decode(sIni) as SettingsData;
            if (!settingsData.sapLandscape) {
                settingsData.sapLandscape = defaultSettings.sapLandscape;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (!settingsData.cliUpdateCheckCache) {
                settingsData.cliUpdateCheckCache = defaultSettings.cliUpdateCheckCache;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (settingsData.guiRegistryAutoConnect === undefined) {
                settingsData.guiRegistryAutoConnect = defaultSettings.guiRegistryAutoConnect;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (settingsData.guiSystemAutoConnect === undefined) {
                settingsData.guiSystemAutoConnect = defaultSettings.guiSystemAutoConnect;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (settingsData.telemetry === undefined) {
                settingsData.telemetry = defaultSettings.telemetry;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (settingsData.fullLogOnSystem === undefined) {
                settingsData.fullLogOnSystem = defaultSettings.fullLogOnSystem;
                this.generateSettingsFile(settingsData, filePath);
            }
            if (!settingsData.guiRegistryAutoConnectAlias) {
                settingsData.guiRegistryAutoConnectAlias = defaultSettings.guiRegistryAutoConnectAlias;
                this.generateSettingsFile(settingsData, filePath);
            }
            // clear from legacy versions that had the node root in settings
            if ((settingsData as any).globalNodeModules) {
                delete (settingsData as any).globalNodeModules;
                this.generateSettingsFile(settingsData, filePath);
            }
            // clear from legacy versions that cached the node root
            if ((settingsData as any).npmGlobalPathCheckCache) {
                delete (settingsData as any).npmGlobalPathCheckCache;
                this.generateSettingsFile(settingsData, filePath);
            }
            return settingsData;
        } catch (e) { }

        this.generateSettingsFile(defaultSettings, filePath);
        return defaultSettings;
    }

    public clearCache(): void {
        const filePath = this.getCacheFilePath();
        this._cache = {};
        this.generateCacheFile(this._cache, filePath);
    }

    private getCacheInternal(): CacheData {
        const filePath = this.getCacheFilePath();
        if (fs.existsSync(filePath)) {
            try {
                const data = JSON.parse(fs.readFileSync(filePath).toString());
                if (this.isCacheData(data)) {
                    // clear from legacy versions that cached the node root
                    if ((data as any).globalNpmPath) {
                        delete (data as any).globalNpmPath;
                        this.generateCacheFile(data, filePath);
                    }
                    return data;
                }
            } catch (e) { }
        }
        this.generateCacheFile({}, filePath);
        return {};
    }

    private isCacheData(data: any): data is CacheData {
        return !!data && typeof data === 'object' && !Array.isArray(data);
    }

    private isCacheEntryValid(cache: Cache, ttlSeconds?: number): cache is Cache {
        if (!cache || typeof cache !== 'object' || typeof cache.ts !== 'number' || Number.isNaN(cache.ts) || cache.data === undefined || cache.data === null) {
            return false;
        }
        return ttlSeconds === undefined || Date.now() - cache.ts < ttlSeconds * 1000;
    }

    private isStringCacheEntryValid(cache: Cache, ttlSeconds?: number): cache is Cache {
        return this.isCacheEntryValid(cache, ttlSeconds) && typeof cache.data === 'string' && cache.data.length > 0;
    }

    private generateSettingsFile(data: SettingsData, filePath: string): void {
        fs.writeFileSync(filePath, ini.encode(data), { encoding: 'utf8', flag: 'w' });
    }

    private generateCacheFile(data: CacheData, filePath: string): void {
        fs.writeFileSync(filePath, JSON.stringify(data), { encoding: 'utf8', flag: 'w' });
    }

    public static getInstance(): GlobalContext {
        if (!this._instance) {
            this._instance = new GlobalContext();
        }
        return this._instance;
    }
}
