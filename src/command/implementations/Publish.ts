import { Inquirer, Logger } from "trm-commons";
import { AbstractRegistry, FileSystem, publish } from "trm-core";
import { AbstractCommand } from "../AbstractCommand";
import { getTempFolder } from "../../utils";
import { valid } from "semver";
import { extname, join, resolve } from "path";
import sanitize from "sanitize-filename";
import { CommandMetadata } from "../metadata/CommandMetadata";
import { argument, option } from "../metadata/helpers";

export class Publish extends AbstractCommand {

    private static readonly releaseOptions = [
        option("-P, --sap-package <sap package>", { name: "sapPackage", label: "SAP package", description: "SAP package that owns the release objects.", control: "sap-package-picker" }),
        option("--no-lang-tr", { name: "langTr", label: "No language transport", description: "Skip language transport generation.", control: "checkbox", defaultValue: true, negated: true }),
        option("--no-cust-tr", { name: "custTr", label: "No customizing transport", description: "Skip customizing transports generation.", control: "checkbox", defaultValue: true, negated: true }),
        option("--cust <customizing>", { name: "cust", label: "Customizing transports", description: "Customizing transport requests, separated by commas.", multiple: true }),
        option("--no-auto-deps", { name: "autoDeps", label: "No automatic dependencies", description: "Skip automatic dependency detection.", control: "checkbox", defaultValue: true, negated: true }),
        option("--engines <engines>", { name: "engines", label: "Engines", description: "Manifest engine requirements as JSON, or a JSON file path.", control: "textarea" }),
        option("--changelog <changelog>", { name: "changelog", label: "Changelog", description: "Release changelog as Markdown, or a Markdown file path.", control: "textarea" }),
        option("--authors <authors>", { name: "authors", label: "Authors", description: "Release authors, separated by commas.", multiple: true }),
        option("--backwards-compatible", { name: "backwardsCompatible", label: "Backwards compatible", description: "Mark the release as backwards compatible.", control: "checkbox" }),
        option("--description <description>", { name: "description", label: "Description", description: "Release description." }),
        option("--git <git url>", { name: "git", label: "Git URL", description: "Release Git repository URL." }),
        option("--keywords <keywords>", { name: "keywords", label: "Keywords", description: "Release keywords, separated by commas.", multiple: true }),
        option("--license <license>", { name: "license", label: "License", description: "Release license." }),
        option("--license-file <path>", { name: "licenseFile", label: "License file", description: "Text file with the original license, shipped in the package as LICENSE.", control: "file-picker", pickerType: "input" }),
        option("--notice-file <path>", { name: "noticeFile", label: "Notice file", description: "Text file with attribution notices or third-party licenses, shipped in the package as NOTICE.", control: "file-picker", pickerType: "input" }),
        option("--website <website url>", { name: "website", label: "Website", description: "Release website URL." }),
        option("--dependencies <dependencies>", { name: "dependencies", label: "Dependencies", description: "Release dependencies as JSON, or a path to a JSON file.", control: "textarea" }),
        option("--sap-entries <sap entries>", { name: "sapEntries", label: "SAP entries", description: "Release SAP entries as JSON, or a path to a JSON file.", control: "textarea" }),
        option("--post-activities <post activities>", { name: "postActivities", label: "Post activities", description: "Release post activities as JSON, or a path to a JSON file.", control: "textarea" }),
        option("--simulate", { name: "simulate", label: "Simulate", description: "Run every check and question of the release, then show what it would do without creating transports or publishing.", control: "checkbox" }),
        option("--no-prompts", { name: "prompts", label: "Prompts", description: "Disable prompts and use automatic decisions.", control: "checkbox", defaultValue: true, guiRelevant: false, negated: true })
    ];

    public static readonly metadata: CommandMetadata[] = [
        {
            id: "publish",
            command: "publish",
            title: "Publish package",
            group: "package",
            groupPriority: 9,
            description: "Publish a package release to the registry.",
            icon: "Rocket",
            arguments: [
                argument(0, { name: "package", label: "Package", description: "Package name." }),
                argument(1, { name: "version", label: "Version", description: "Release version to publish.", required: false })
            ],
            options: [
                option("-i, --increment <increment>", { name: "increment", label: "Version increment", description: "Semantic version increment to use when no version is provided.", control: "select", defaultValue: "patch", choices: [{ label: "Patch", value: "patch" }, { label: "Minor", value: "minor" }, { label: "Major", value: "major" }] }),
                option("--pre-release", { name: "preRelease", label: "Pre-release", description: "Publish the release as a pre-release.", control: "checkbox", defaultValue: false }),
                option("--pre-release-identifier <identifier>", { name: "preReleaseIdentifier", label: "Pre-release identifier", description: "Identifier to append to a pre-release version." }),
                option("--tag <tag>", { name: "tag", label: "Tags", description: "Release distribution tags, separated by commas.", multiple: true }),
                option("--private", { name: "private", label: "Private", description: "Mark the package as private. Registry visibility may not be changeable after the first publish.", control: "checkbox" }),
                option("--public", { name: "public", label: "Public", description: "Publish with public visibility, including when prompts are disabled.", control: "checkbox" }),
                option("--readme <readme>", { name: "readme", label: "Readme", description: "Release readme as Markdown, or a path to a Markdown file.", control: "textarea" }),
                option("--no-keep-manifest", { name: "keepManifest", label: "No manifest reuse", description: "Do not reuse values from the previous release manifest.", control: "checkbox", defaultValue: true, negated: true }),
                option("--drop-cust <customizing>", { name: "dropCust", label: "Drop carried-over customizing", description: "Customizing transports of the previous release not to carry over, separated by commas, or \"all\".", multiple: true }),
                ...Publish.releaseOptions
            ],
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true,
                requiresRegistry: true
            }
        },
        {
            id: "pack",
            command: "pack",
            aliases: ["export"],
            title: "Export package",
            group: "package",
            groupPriority: 7,
            description: "Export a package release to a local file.",
            icon: "FolderDown",
            arguments: [
                argument(0, { name: "package", label: "Package", description: "Package name." }),
                argument(1, { name: "version", label: "Version", description: "Release version.", required: false }),
                argument(2, { name: "filename", label: "Output file", description: "Output file name or path.", required: false, control: "file-picker", pickerType: "output" })
            ],
            options: Publish.releaseOptions,
            requirements: {
                requiresConnection: true,
                requiresTrmDependencies: true
            }
        }
    ];
    private validateVersion(v: string): true | string {
        if (valid(v)) {
            return true;
        } else {
            return 'Invalid semantic versioning';
        }
    }

    protected async handler(): Promise<void> {
        //read first: an invalid file stops the command before any question
        const licenseText = this.parseTextFileArg('licenseFile');
        const noticeText = this.parseTextFileArg('noticeFile');
        var registry: AbstractRegistry;
        if (this.name === 'pack') {
            if (this.args.prompts) {
                const pack = await Inquirer.prompt([{
                    name: 'package',
                    type: 'input',
                    message: 'Package name',
                    default: this.args.package,
                    when: !this.args.package
                }]);
                this.args.package = pack.package ?? this.args.package;
            }
            if (this.args.version && this.validateVersion(this.args.version) !== true) {
                throw new Error(this.validateVersion(this.args.version) as string);
            }
            if (!this.args.filename) {
                this.args.filename = join(process.cwd(), `${sanitize(this.args.package)}.trm`);
            }
            const extension = extname(this.args.filename);
            if (extension !== '.trm') {
                this.args.filename = this.args.filename + '.trm';
            }
            this.validateOutputFileArg(this.args.filename);
            registry = new FileSystem(resolve(this.args.filename));
        } else {
            registry = this.getRegistry();
        }
        const packages = await this.getSystemPackages();
        const result = await publish({
            contextData: {
                logTemporaryFolder: getTempFolder(),
                systemPackages: packages,
                noInquirer: !this.args.prompts,
                simulate: this.args.simulate
            },
            packageData: {
                registry,
                name: this.args.package,
                version: this.args.version,
                devclass: this.args.sapPackage,
                inc: this.args.increment as any,
                preRelease: this.args.preRelease,
                preReleaseIdentifier: this.args.preReleaseIdentifier,
                tags: this.parseArrayArg('tag'),
                manifest: {
                    authors: this.args.authors,
                    backwardsCompatible: this.args.backwardsCompatible,
                    description: this.args.description,
                    git: this.args.git,
                    keywords: this.args.keywords,
                    license: this.args.license,
                    website: this.args.website,
                    dependencies: this.parseJsonArg('dependencies'),
                    sapEntries: this.parseJsonArg('sapEntries'),
                    postActivities: this.parseJsonArg('postActivities'),
                    engines: this.parseJsonArg('engines')
                },
            },
            publishData: {
                private: this.args.public ? false : this.args.private,
                keepLatestReleaseManifestValues: this.args.keepManifest,
                noLanguageTransport: !this.args.langTr,
                noDependenciesDetection: !this.args.autoDeps,
                noCustomizingTransports: !this.args.custTr,
                customizingTransports: this.parseArrayArg('cust'),
                dropCustomizingTransports: this.parseArrayArg('dropCust'),
                readme: this.parseTextArg('readme'),
                changelog: this.parseTextArg('changelog'),
                licenseText,
                noticeText
            }
        });
        const manifest = result.trmPackage.manifest.get();
        if (result.simulated) {
            Logger.success(`${manifest.name} v${manifest.version} ${this.name === 'pack' ? 'export' : 'publish'} simulated, nothing was ${this.name === 'pack' ? 'exported' : 'published'}`);
            return;
        }
        Logger.success(`+ ${manifest.name} v${manifest.version}`);
    }

}
