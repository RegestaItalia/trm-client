const { test } = require('node:test');
const assert = require('node:assert/strict');
const { GlobalContext } = require('../dist/utils/GlobalContext');
const { isFullLogOnSystemEnabled } = require('../dist/utils/isFullLogOnSystemEnabled');

function withSettings(settings, fn) {
    const getInstance = GlobalContext.getInstance;
    GlobalContext.getInstance = () => ({ getSettings: () => settings });
    try {
        return fn();
    } finally {
        GlobalContext.getInstance = getInstance;
    }
}

test('the full log is saved on the system unless turned off', () => {
    assert.equal(withSettings({}, isFullLogOnSystemEnabled), true);
    assert.equal(withSettings({ fullLogOnSystem: true }, isFullLogOnSystemEnabled), true);
    assert.equal(withSettings({ fullLogOnSystem: 'true' }, isFullLogOnSystemEnabled), true);
    assert.equal(withSettings({ fullLogOnSystem: false }, isFullLogOnSystemEnabled), false);
    // set with `trm settings -s fullLogOnSystem=false` in this process, before the file is read again
    assert.equal(withSettings({ fullLogOnSystem: 'false' }, isFullLogOnSystemEnabled), false);
});

test('the full log is saved when settings cannot be read', () => {
    const getInstance = GlobalContext.getInstance;
    GlobalContext.getInstance = () => { throw new Error('no roaming folder'); };
    try {
        assert.equal(isFullLogOnSystemEnabled(), true);
    } finally {
        GlobalContext.getInstance = getInstance;
    }
});
