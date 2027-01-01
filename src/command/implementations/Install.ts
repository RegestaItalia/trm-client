import { findNodePackage, Logger } from "trm-commons";
import { AbstractRegistry, FileSystem, install, TRM_REST_PACKAGE_NAME, TRM_SERVER_PACKAGE_NAME, TrmPackage } from "trm-core";
import { AbstractCommand } from "../AbstractCommand";
import { getTempFolder, isTelemetryEnabled } from "../../utils";
import os from "node:os";
import { spawn } from "node:child_process";
import { Lockfile } from "trm-core/dist/lockfile";
import { existsSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { CommandMetadata } from "../metadata/CommandMetadata";
import { argument, option } from "../metadata/helpers";

type PM = "npm" | "pnpm" | "yarn1";
type SpawnCommand = { bin: string; args: string[] };

export class Install extends AbstractCommand {

    private static readonly installOptions = [
        option("-T, --transport-layer <transport layer>", { name: "transportLayer", label: "Transport layer", description: "Transport layer of the new SAP packages, routed to the landscape transport target. Defaults to the only routed layer, otherwise asked (system default first).", control: "transport-layer-picker" }),
        option("--no-deps", { name: "deps", label: "Ignore dependencies", description: "Skip dependency installation.", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-obj-check", { name: "objCheck", label: "Avoid object existence checks", description: "Skip object existence checks before import.", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-obj-types", { name: "objTypes", label: "Avoid object types checks", description: "Install objects of types the system doesn't support (their import ends with return code 8 or higher).", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-sap-entries", { name: "sapEntries", label: "Avoid SAP entries", description: "Skip SAP entry checks before import.", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-lang-tr", { name: "langTr", label: "No language transport", description: "Skip language transport import.", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-cust-tr", { name: "custTr", label: "No customizing transports", description: "Skip customizing transports import.", control: "checkbox", defaultValue: true, negated: true }),
        option("--lang-tr", { name: "langTr", label: "Language transport", description: "Import the language transport without asking.", control: "checkbox", guiRelevant: false }),
        option("--cust-tr", { name: "custTr", label: "Customizing transports", description: "Import all customizing transports without asking.", control: "checkbox", guiRelevant: false }),
        option("--ignore-import-errors", { name: "ignoreImportErrors", label: "Ignore import errors", description: "Log imports ending with return code 8 or higher as errors instead of failing.", control: "checkbox" }),
        option("--no-engines", { name: "engines", label: "Check engines", description: "Skip manifest engine validation.", control: "checkbox", defaultValue: true, negated: true }),
        option("--allow-downgrade", { name: "allowDowngrade", label: "Allow downgrade", description: "Allow dependency downgrades without confirmation.", control: "checkbox" }),
        option("--keep-original", { name: "keepOriginal", label: "Keep original packages", description: "Preserve publisher SAP package names.", control: "checkbox" }),
        option("--skip-post-activities", { name: "skipPostActivities", label: "Skip post activities", description: "Skip all manifest post-install activities.", control: "checkbox" }),
        option("--overwrite", { name: "overwrite", label: "Overwrite", description: "Allow reinstalling the same release.", control: "checkbox" }),
        option("--integrity <integrity>", { name: "integrity", label: "Integrity", description: "Expected release SHA-512 integrity in base64." }),
        option("--namespace", { name: "namespace", label: "Customer namespace", description: "Import the customer namespace.", control: "checkbox" }),
        option("--no-namespace", { name: "namespace", label: "No customer namespace", description: "Don't import the customer namespace, without asking.", control: "checkbox", negated: true, guiRelevant: false }),
        option("--package-replacements <replacements>", { name: "packageReplacements", label: "Package replacements", description: "SAP package replacements as JSON, or a path to a JSON file.", control: "textarea" }),
        option("--follow-prefix", { name: "followPrefix", label: "Follow prefix", description: "Name the SAP subpackages of a prefix package after its root package, without asking.", control: "checkbox", guiRelevant: false }),
        option("--no-follow-prefix", { name: "followPrefix", label: "Don't follow prefix", description: "Choose the name of each SAP package of a prefix package, without asking.", control: "checkbox", negated: true, guiRelevant: false }),
        option("--landscape-tr-target <target>", { name: "landscapeTrTarget", label: "Landscape transport target", description: "TMS target for the generated landscape transport.", control: "transport-target-picker" }),
        option("--simulate", { name: "simulate", label: "Simulate", description: "Run every check and question of the install, then show what would change on the system without installing.", control: "checkbox" }),
        option("--no-prompts", { name: "prompts", label: "Prompts", description: "Disable prompts and use automatic decisions.", control: "checkbox", defaultValue: true, guiRelevant: false, negated: true })
    ];

    public static readonly metadata: CommandMetadata[] = [
        {
            id: "install",
            command: "install",
            aliases: ["i"],
            title: "Install package",
            group: "package",
            groupPriority: 10,
            description: "Install a package from the registry into the connected system.",
            icon: "PackagePlus",
            arguments: [
                argument(0, { name: "package", label: "Package", description: "Package name." }),
                argument(1, { name: "version", label: "Version", description: "Release version or distribution tag.", required: false, defaultValue: "latest" })
            ],
            options: Install.installOptions,
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true,
                requiresRegistry: true
            }
        },
        {
            id: "clean-install",
            command: "clean-install",
            aliases: ["ci"],
            title: "Clean install",
            group: "package",
            groupPriority: 5,
            description: "Install a package from the registry using a lockfile.",
            longDescription: "The lockfile pins the package release, its integrity and its dependencies. When no version is provided, the version recorded in the lockfile is installed; a version that doesn't match it aborts the install.",
            icon: "PackageCheck",
            arguments: [
                argument(0, { name: "package", label: "Package", description: "Package name. Must match the package of the lockfile." }),
                argument(1, { name: "version", label: "Version", description: "Release version or distribution tag. Defaults to the lockfile version.", required: false })
            ],
            options: [
                option("-L, --lock-file <path>", { name: "lockFile", label: "Lockfile", description: "Lockfile to use for installation.", control: "file-picker", pickerType: "input", defaultValue: "trm-lock.json" }),
                ...Install.installOptions
            ],
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true,
                requiresRegistry: true
            }
        },
        {
            id: "update",
            command: "update",
            title: "Update package or client",
            group: "package",
            guiRelevant: false,
            description: "Update the client, or update a package from the registry.",
            longDescription: "When no package name is provided, this command updates trm-client itself and ignores package options.",
            icon: "RefreshCw",
            arguments: [
                argument(0, { name: "package", label: "Package", description: "Package name.", required: false }),
                argument(1, { name: "version", label: "Version", description: "Release version or distribution tag.", required: false, defaultValue: "latest" })
            ],
            options: Install.installOptions,
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true,
                requiresRegistry: true
            }
        },
        {
            id: "import",
            command: "import",
            title: "Import package file",
            group: "package",
            groupPriority: 8,
            description: "Import a package file into the connected system.",
            icon: "FolderUp",
            arguments: [
                argument(0, { name: "filename", label: "Package file", description: "Package file name or path.", control: "file-picker", pickerType: "input" })
            ],
            options: Install.installOptions,
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true,
            }
        }
    ];
    private async selfUpdate(): Promise<void> {
        const pm = this.detectPackageManager();
        const target = `trm-client@latest`;

        const command: { bin: string; args: string[] } =
            pm === "pnpm"
                ? { bin: "pnpm", args: ["add", "-g", target] }
                : pm === "yarn1"
                    ? { bin: "yarn", args: ["global", "add", target] }
                    : { bin: "npm", args: ["install", "-g", target] }; // default

        if (pm === "npm") {
            const prefix = this.getRunningGlobalPrefix();
            if (prefix) {
                command.args.push("--prefix", prefix);
            }
        }

        try {
            if (pm === "npm") {
                const cacheClean = this.resolvePackageManagerCommand(command.bin, ["cache", "clean", "--force"]);
                await this.spawnCommand(cacheClean.bin, cacheClean.args);
            }
            const update = this.resolvePackageManagerCommand(command.bin, command.args);
            await this.spawnCommand(update.bin, update.args);
            Logger.success(`Client updated successfully.`);
        } catch (err: any) {
            if (this.isPermsError(err)) {
                Logger.error(this.formatPermsHelp(command.bin));
            }
            if (pm === "yarn1" && this.looksLikeYarnBerry()) {
                Logger.error(`\Detected Yarn ≥2 (Berry). It doesn't support reliable global installs.\n` +
                    `    Try: npm install -g ${target}`
                );
            }
            throw err;
        }
    }

    /**
     * npm prefix of the running client, when it is a global install: the update replaces
     * the copy in use, even if npm is configured with another prefix.
     */
    private getRunningGlobalPrefix(): string | undefined {
        const client = findNodePackage("trm-client", [__dirname]);
        if (!client) return;
        const nodeModules = dirname(client.location);
        if (basename(nodeModules) !== "node_modules") return;
        const isWindows = os.platform() === "win32";
        const prefix = isWindows ? dirname(nodeModules) : dirname(dirname(nodeModules));
        if (!isWindows && basename(dirname(nodeModules)) !== "lib") return;
        const shim = isWindows ? join(prefix, "trm.cmd") : join(prefix, "bin", "trm");
        return existsSync(shim) ? prefix : undefined;
    }

    private spawnCommand(bin: string, args: string[]): Promise<void> {
        return new Promise((resolve, reject) => {
            // The shell fallback is only used when a Windows installation does
            // not expose a package manager's JavaScript entry point. All args
            // passed here are generated internally by the self-update command.
            const child = spawn(bin, args, {
                stdio: "inherit",
                shell: this.isWindowsBatchFile(bin)
            });
            child.on("error", reject);
            child.on("close", exitCode => {
                if (exitCode === 0) {
                    resolve();
                    return;
                }
                const error = new Error(`Command failed with exit code ${exitCode}: ${[bin, ...args].join(" ")}`);
                (error as any).exitCode = exitCode;
                reject(error);
            });
        });
    }

    private isWindowsBatchFile(bin: string, platform = os.platform()): boolean {
        return platform === "win32" && /\.(?:cmd|bat)$/i.test(bin);
    }

    /**
     * A CLI started by a desktop app or an IDE can inherit a reduced PATH even
     * though npm is installed next to the Node executable running this process.
     * Prefer that executable before falling back to normal PATH resolution.
     */
    private resolvePackageManagerCommand(bin: string, args: string[]): SpawnCommand {
        const executable = os.platform() === "win32" ? `${bin}.cmd` : bin;
        const sibling = join(dirname(process.execPath), executable);
        const resolved = existsSync(sibling) ? sibling : executable;

        if (os.platform() !== "win32") {
            return { bin: resolved, args };
        }

        // A .cmd file is not a native executable. Passing one directly to
        // spawn() can fail with EINVAL on Windows. Run the package manager's
        // JavaScript entry point with the current Node executable instead.
        const nodeDir = dirname(process.execPath);
        const scriptCandidates: Record<string, string[]> = {
            npm: [join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js")],
            pnpm: [
                join(nodeDir, "node_modules", "pnpm", "bin", "pnpm.cjs"),
                join(nodeDir, "node_modules", "corepack", "dist", "pnpm.js")
            ],
            yarn: [
                join(nodeDir, "node_modules", "yarn", "bin", "yarn.js"),
                join(nodeDir, "node_modules", "corepack", "dist", "yarn.js")
            ]
        };
        const script = scriptCandidates[bin]?.find(candidate => existsSync(candidate));
        return script
            ? { bin: process.execPath, args: [script, ...args] }
            : { bin: resolved, args };
    }

    private detectPackageManager(): PM {
        const ua = process.env.npm_config_user_agent ?? "";
        if (ua.includes("pnpm/")) return "pnpm";
        if (ua.includes("yarn/1.")) return "yarn1";
        return "npm";
    }

    private looksLikeYarnBerry(): boolean {
        const ua = process.env.npm_config_user_agent ?? "";
        return ua.includes("yarn/") && !ua.includes("yarn/1.");
    }

    private isPermsError(err: any): boolean {
        const msg = String(err?.message || err);
        return (
            err?.code === "EACCES" ||
            err?.errno === -13 ||
            /EACCES|EPERM|permission denied/i.test(msg)
        );
    }

    private formatPermsHelp(bin: string): string {
        const isUnix = os.platform() !== "win32";
        return (
            `Permission error installing globally.\n` +
            `Troubleshooting tips:\n` +
            (isUnix
                ? `  • If you used a system Node, configure a user-level global prefix:\n` +
                `      mkdir -p ~/.npm-global && npm config set prefix ~/.npm-global\n` +
                `      export PATH="$HOME/.npm-global/bin:$PATH"\n` +
                `    (Then rerun: ${bin} …)\n` +
                `  • Prefer using a Node version manager (nvm/fnm/volta) to avoid sudo.\n` +
                `  • Avoid running global installs with sudo unless you know why.\n`
                : `  • Run your shell as Administrator, or use a Node manager (nvs/volta).\n`) +
            ``
        );
    }

    protected onArgs(): void {
        if (this.name === 'update' && !this.args.package) {
            this.registerOpts = {
                noClientVersionCheck: true
            };
        }
    }

    protected onTrmDepVersionNotSatisfied(trmPackage: TrmPackage): boolean {
        if (typeof this.args.package !== 'string') {
            return true; // import: no package name to compare
        }
        if (trmPackage.compareName(this.args.package)) {
            return false; // don't throw error if it's an install/update of a dependency not satisfied
        }
        // trm-rest depends on trm-server: its install/update upgrades the backend together
        return !(trmPackage.compareName(TRM_SERVER_PACKAGE_NAME) && this.args.package.trim().toLowerCase() === TRM_REST_PACKAGE_NAME);
    }

    /**
     * True when trm-core should prompt for the option: prompts are enabled and the option
     * was not passed on the command line (Commander reports its value source as default or unset).
     * Outside the CLI (programmatic run), option values are explicit.
     */
    private askIfNotPassed(name: string): boolean {
        if (!this.args.prompts || !this.command) {
            return false;
        }
        const source = this.command.getOptionValueSource(name);
        return source === undefined || source === 'default';
    }

    protected async handler(): Promise<void> {
        if (this.name === 'update' && !this.args.package) {
            await this.selfUpdate();
            return;
        }
        var registry: AbstractRegistry;
        if (this.name === 'import') {
            const extension = extname(this.args.filename);
            if (extension !== '.trm') {
                this.args.filename = this.args.filename + '.trm';
            }
            this.validateInputFileArg(this.args.filename);
            registry = new FileSystem(resolve(this.args.filename));
        } else {
            registry = this.getRegistry();
        }
        const packages = await this.getSystemPackages();
        const result = await install({
            contextData: {
                logTemporaryFolder: getTempFolder(),
                transLogFolder: getTempFolder(),
                noInquirer: !this.args.prompts,
                systemPackages: packages,
                simulate: this.args.simulate,
                telemetry: isTelemetryEnabled()
            },
            packageData: {
                registry,
                name: this.args.package,
                version: this.args.version,
                overwrite: this.name === 'update' || this.args.overwrite,
                integrity: this.args.integrity
            },
            installData: {
                checks: {
                    noDependencies: !this.args.deps,
                    noEngines: !this.args.engines,
                    allowDowngrade: this.args.allowDowngrade,
                    noSapEntries: !this.args.sapEntries,
                    noExistingObjects: !this.args.objCheck,
                    noObjectTypes: !this.args.objTypes,
                    lockfile: this.args.lockFile ? Lockfile.fromJson(this.parseJsonArg('lockFile')) : undefined
                },
                import: {
                    noLang: this.askIfNotPassed('langTr') ? undefined : !this.args.langTr,
                    noCust: this.askIfNotPassed('custTr') ? undefined : !this.args.custTr,
                    ignoreImportErrors: this.args.ignoreImportErrors
                },
                installDevclass: {
                    keepOriginal: this.args.keepOriginal,
                    transportLayer: this.args.transportLayer,
                    replacements: this.parseJsonArg('packageReplacements'),
                    // not passed: trm-core asks, or uses its default without prompts
                    followPrefix: this.args.followPrefix,
                    skipNamespace: this.askIfNotPassed('namespace') ? undefined : !this.args.namespace
                },
                skipPostActivities: this.args.skipPostActivities,
                landscapeTransport: {
                    targetSystem: this.args.landscapeTrTarget
                }
            }
        });
        var sOutput = `${result.manifest.name} v${result.manifest.version} ${result.simulated ? 'install simulated, nothing was installed' : 'installed'}`;
        Logger.success(sOutput);
    }

}
