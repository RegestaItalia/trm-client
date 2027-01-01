const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const axios = require('axios');

// settings and cache are read from an empty folder, never from the user's
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'trm-offline-test-'));
process.env.APPDATA = home;
const { ConsoleLogger, Logger, Plugin } = require('trm-commons');
const { GlobalContext } = require('../dist/utils/GlobalContext');
const { checkCliUpdate } = require('../dist/utils/checkCliUpdate');

test('the client starts when npm is unreachable', async () => {
    const originals = { get: axios.get, load: Plugin.load, call: Plugin.call };
    const logger = Logger.logger;
    Logger.logger = new ConsoleLogger(true);
    let timeout;
    axios.get = async (_url, config) => {
        timeout = config.timeout;
        throw new Error('getaddrinfo ENOTFOUND registry.npmjs.org');
    };
    Plugin.load = async () => [];
    Plugin.call = async (_module, _event, data) => data;
    try {
        const context = new GlobalContext();
        await context.load();
        assert.ok(timeout > 0);
        assert.ok(context.getConnections().length > 0);

        const getInstance = GlobalContext.getInstance;
        GlobalContext.getInstance = () => context;
        try {
            assert.equal(await checkCliUpdate(true), undefined);
        } finally {
            GlobalContext.getInstance = getInstance;
        }
    } finally {
        Logger.logger = logger;
        axios.get = originals.get;
        Plugin.load = originals.load;
        Plugin.call = originals.call;
    }
});
