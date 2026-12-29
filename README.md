# <a href="https://docs.trmregistry.com/#/server/README"><img src="https://github.com/RegestaItalia/trm-docs/raw/main/docs/assets/logo.png" height="40" alt="TRM"></a>

[![Contributor Covenant](https://img.shields.io/badge/Contributor%20Covenant-1.3.0-4baaaa.svg)](https://github.com/RegestaItalia/trm-docs/blob/main/docs/CODE_OF_CONDUCT.md)
[![trm-client License](https://img.shields.io/github/license/RegestaItalia/trm-client)](https://github.com/RegestaItalia/trm-client)
[![trm-client Latest version](https://img.shields.io/npm/v/trm-client)](https://www.npmjs.com/package/trm-client)
[![trm-client Installs](https://img.shields.io/npm/dt/trm-client)](https://www.npmjs.com/package/trm-client)
[![View Code Wiki](https://assets.codewiki.google/readme-badge/static.svg)](https://codewiki.google/github.com/regestaitalia/trm-docs)

| 🚀 This project is funded and maintained by 🏦  | 🔗                                                             |
|-------------------------------------------------|----------------------------------------------------------------|
| Regesta S.p.A.                                  | [https://www.regestaitalia.eu/](https://www.regestaitalia.eu/) |
| Clarex S.r.l.                                   | [https://www.clarex.it/](https://www.clarex.it/)               |

[trm-client](https://www.npmjs.com/package/trm-client) is the CLI implementation of the core functionalities of TRM.

🚚 **TRM (Transport Request Manager)** is an open-source package manager for SAP ABAP that publishes, installs, updates, and uninstalls versioned software through CTS transports.

<p align="center">
  <img src="https://github.com/RegestaItalia/trm-docs/raw/main/docs/assets/logo.png" alt="TRM Logo" />
</p>

TRM introduces **package-based software delivery** to the SAP ecosystem, bringing with it semantic versioning, dependency management, and automated deployment activities.

# Architecture Overview

`trm-client` is the **TRM Client**: the command-line interface that runs on the local machine or CI runner, and connects SAP systems with registries.

<p align="center">
  <img src="https://raw.githubusercontent.com/RegestaItalia/trm-docs/main/docs/assets/architecture.svg" alt="TRM architecture: the TRM Client connects to a registry (trmregistry.com or custom) over HTTPS and to trm-server on the SAP system through RFC, REST (trm-rest) or a custom plugin">
</p>

- [**trm-core**](https://github.com/RegestaItalia/trm-core): Core library used by `trm-client`, it implements the publish, install, and uninstall workflows
- [**trm-server**](https://github.com/RegestaItalia/trm-server): Collection of APIs installed on source and target systems
- [**trm-rest**](https://github.com/RegestaItalia/trm-rest): REST wrapper of trm-server, required only for REST connections
- [**Registry**](https://trmregistry.com/): Where package releases are published and downloaded from, either the public registry or a custom one

---

# What is TRM?

TRM is a software that transforms how custom ABAP developments are published, installed, and maintained across SAP landscapes.
Inspired by modern package managers, TRM introduces a declarative, version-controlled, and automated way to manage your SAP transports.

With TRM, you can:

- **Define a manifest** for each ABAP package (similar to `package.json` with Node.js or `pom.xml` with Maven)
- **Version your products** ([SemVer](https://semver.org/) compliance)
- **Declare dependencies** (to other TRM packages, SAP standard objects, or customizing data)
- **Automate post-install activities**, such as client dependant customizing, cache invalidation etc.
- **Validate system requirements** prior to installation
- **Compare versions** of the same product across multiple SAP systems (in or outside the same landscape)
- **Distribute** your product release to the public or to a restricted number of users:
  - Registry (e.g., [trmregistry.com](https://trmregistry.com) or private registry)
  - Local `.trm` files for offline installations

## Modern approach for ABAP

- Publish ABAP packages from a **central development system**
- Deliver packages to target systems (outside of the original landscape e.g. customers development system) using a single CLI command (or in a pipeline)
- Full support for **workbench objects**, **customizing**, and **translations**

## Structured Manifest

Each package includes a `manifest.json` that declares:

- Version and metadata
- System requirements
- Dependencies
- Post-install scripts

# Documentation

Full documentation can be seen at [https://docs.trmregistry.com/](https://docs.trmregistry.com).

---

# Setup

<!-- START OF SETUP.MD -->
## Install via npm

After installing [Node.js and npm](https://nodejs.org/en/download), install [trm-client](https://www.npmjs.com/package/trm-client) from npm:

```bash
npm install -g trm-client
```

## Connect to SAP via REST

REST is available immediately after installing the client; no additional step is required. The SAP system must have both [trm-server and trm-rest installed](https://docs.trmregistry.com/server/setup/).

When prompted for the connection, select REST and enter the SAP system address and HTTP port.

To find the required URL, run transaction `/ATRM/REST` in the SAP system.

<p align="center">
    <img src="https://raw.githubusercontent.com/RegestaItalia/trm-docs/main/docs/assets/client/rest_tcode.png" alt="/ATRM/REST">
</p>

<details>
  <summary>Get system address via SICF</summary><br>
If you do not know the address or port:

1. Open transaction `SICF` in the SAP system.
2. Navigate to `default_host` > `sap` > `ztrmserver`.
3. Right-click `ztrmserver` and select **Test Service**.
4. Use the address and port from the URL that opens in your browser.

<p align="center">
    <img src="https://raw.githubusercontent.com/RegestaItalia/trm-docs/main/docs/assets/client/sicf.png" alt="SICF">
</p>
</details>

### Long-running requests and the ICM timeout

Every TRM call over REST is an HTTP request that passes through the ICM of the SAP system, and the ICM ends a request whose processing takes longer than the processing timeout of its HTTP/HTTPS port: option `PROCTIMEOUT` of profile parameter `icm/server_port_<n>`, or `TIMEOUT` when `PROCTIMEOUT` isn't set. The default depends on the release and on the profile, and is often 60 seconds.

Some TRM operations can run longer than that on a large package or a slow system: releasing (exporting) a transport, importing, running post activities. When the ICM ends such a request, the TRM client gets an ICM timeout error, while the operation may still go on in the SAP system. RFC connections don't go through the ICM and have no such limit.

To check and raise the limit:

1. Open transaction `SMICM`, then **Goto** > **Services**: column **Proc. Timeout** shows the processing timeout of each port.
2. For the port TRM connects to (the one shown by transaction `/ATRM/REST`), raise `PROCTIMEOUT` in the instance profile (`RZ10`), for example `icm/server_port_0 = PROT=HTTPS,PORT=44300,TIMEOUT=60,PROCTIMEOUT=600`, keeping the port's other options as they are, then restart the ICM. A change made in `SMICM` (**Service** > **Change**) only lasts until the next restart.
3. If the client reaches the system through SAP Web Dispatcher, a reverse proxy or a load balancer, raise its request timeout too: the shortest timeout on the way applies.

## Connect to SAP via BTP

SAP BTP is the preferred connection method, especially in CI/CD environments, because traffic reaches the SAP system through SAP's secure connectivity channels.

To connect to an SAP system through a destination exposed by SAP BTP, install the prerequisites for [trm-plugin-btp-dest](https://github.com/RegestaItalia/trm-plugin-btp-dest), then run:

```bash
npm install -g trm-plugin-btp-dest
```

BTP should now be available as an option when trying to connect to a system.

See [Connect through SAP BTP](https://docs.trmregistry.com/client/btp_destination/) for the one-time BTP setup and for connecting without prompts, for example from [GitHub Actions](https://docs.trmregistry.com/commons/github_actions/).

## Connect to SAP via RFC

### Using open-rfc

> ⚠️ **Note**: The `open-rfc` connection is experimental. You can try it, but it is not recommended for production use.

To connect to an SAP system through [open-rfc](https://github.com/marianfoo/open-rfc) run:

```bash
npm install -g trm-plugin-open-rfc-dest
```

OpenRFC should now be available as an option when trying to connect to a system.

### Using SAP RFC SDK

> ⚠️ **Note**: The `node-rfc` library is deprecated. It still works, but RFC connection support is moving to `open-rfc`.

To connect to an SAP system through RFC, install the prerequisites for [node-rfc](https://github.com/SAP-archive/node-rfc), then run:

```bash
npm install -g node-rfc
```

RFC should now be available as an option when trying to connect to a system.
<!-- END OF SETUP.MD -->

---

# Contributing

Like every other TRM open-source projects, contributions are always welcomed ❤️.

Make sure to open an issue first.

Contributions will be merged upon approval.

[Click here](https://docs.trmregistry.com/#/CONTRIBUTING) for the full list of TRM contribution guidelines.

[<img src="https://trmregistry.com/public/contributors?image=true">](https://docs.trmregistry.com/#/?id=contributors)
