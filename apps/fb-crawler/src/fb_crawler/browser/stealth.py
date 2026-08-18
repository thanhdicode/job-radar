"""Stealth scripts and anti-detection fingerprint patches.

Based on research from BuzzPost (2026) and Scrapeclaw/facebook-scraper:
- Patch navigator.webdriver
- Fake plugins list (Chrome PDF Viewer, etc.)
- Consistent UA-CH headers
- WebGL/canvas fingerprint consistency
"""

from __future__ import annotations

# Stealth JavaScript to inject on every page load.
# Patches the most common detection vectors.
STEALTH_SCRIPT = """
() => {
    // 1. Patch navigator.webdriver — the most obvious flag
    Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
        configurable: true,
    });

    // 2. Fake plugins list — real Chrome has 3+ plugins
    const fakePlugins = [
        {
            name: 'Chrome PDF Plugin',
            filename: 'internal-pdf-viewer',
            description: 'Portable Document Format',
        },
        {
            name: 'Chrome PDF Viewer',
            filename: 'internal-pdf-viewer',
            description: '',
        },
        {
            name: 'Native Client',
            filename: 'internal-pdf-viewer',
            description: '',
        },
    ];

    Object.defineProperty(navigator, 'plugins', {
        get: () => {
            const arr = fakePlugins.map(p => {
                const plugin = Object.create(Plugin.prototype);
                Object.defineProperties(plugin, {
                    name: { value: p.name },
                    filename: { value: p.filename },
                    description: { value: p.description },
                    length: { value: 1 },
                });
                return plugin;
            });
            const pluginArray = Object.create(PluginArray.prototype);
            arr.forEach((p, i) => {
                Object.defineProperty(pluginArray, i, { value: p });
            });
            Object.defineProperty(pluginArray, 'length', { value: arr.length });
            return pluginArray;
        },
        configurable: true,
    });

    // 3. Patch navigator.languages
    Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
        configurable: true,
    });

    // 4. Remove automation-related Chrome flags
    if (window.chrome) {
        window.chrome.runtime = window.chrome.runtime || {};
        window.chrome.app = window.chrome.app || { isInstalled: false };
    }

    // 5. Patch permissions API — headless Chrome returns 'denied' for notifications
    const originalQuery = navigator.permissions && navigator.permissions.query;
    if (originalQuery) {
        navigator.permissions.query = (parameters) => (
            parameters.name === 'notifications'
                ? Promise.resolve({ state: 'granted', onchange: null })
                : originalQuery.call(navigator.permissions, parameters)
        );
    }

    // 6. Patch navigator.platform to match UA
    // (set externally based on config)

    // 7. Prevent detection via toString spoofing
    const originalToString = Function.prototype.toString;
    Function.prototype.toString = function() {
        if (this === Function.prototype.toString) return 'function toString() { [native code] }';
        if (this === navigator.permissions.query) return 'function query() { [native code] }';
        return originalToString.call(this);
    };
}
"""


STEALTH_INIT_SCRIPT = """
// Stealth script executed before any page JavaScript runs.
// This patches detection vectors at the earliest possible point.

// 1. navigator.webdriver
Object.defineProperty(navigator, 'webdriver', {
    get: () => false,
    configurable: true,
});

// 2. Fake plugins
const fakePlugins = [
    { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
    { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
    { name: 'Native Client', filename: 'internal-pdf-viewer', description: '' },
];

Object.defineProperty(navigator, 'plugins', {
    get: () => {
        const pluginArray = Object.create(PluginArray.prototype);
        fakePlugins.forEach((p, i) => {
            const plugin = Object.create(Plugin.prototype);
            Object.defineProperties(plugin, {
                name: { value: p.name },
                filename: { value: p.filename },
                description: { value: p.description },
                length: { value: 1 },
            });
            Object.defineProperty(pluginArray, i, { value: plugin, configurable: true });
        });
        Object.defineProperty(pluginArray, 'length', { value: fakePlugins.length });
        return pluginArray;
    },
    configurable: true,
});

// 3. navigator.languages
Object.defineProperty(navigator, 'languages', {
    get: () => ['en-US', 'en'],
    configurable: true,
});

// 4. navigator.platform — match UA
Object.defineProperty(navigator, 'platform', {
    get: () => 'Win32',
    configurable: true,
});

// 5. Chrome runtime stub
if (typeof window.chrome !== 'undefined') {
    window.chrome.runtime = window.chrome.runtime || {};
    window.chrome.app = window.chrome.app || { isInstalled: false };
    window.chrome.csi = window.chrome.csi || function() { return {}; };
    window.chrome.loadTimes = window.chrome.loadTimes || function() { return {}; };
}

// 6. Permissions API patch
if (navigator.permissions && navigator.permissions.query) {
    const originalQuery = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (parameters) => (
        parameters && parameters.name === 'notifications'
            ? Promise.resolve({ state: 'granted', onchange: null })
            : originalQuery(parameters)
    );
}

// 7. WebGL vendor/renderer — keep organic, don't override
// (overriding creates canvas hash mismatches per BuzzPost research)

// 8. Prevent toString detection
const originalToString = Function.prototype.toString;
Function.prototype.toString = function() {
    if (this === Function.prototype.toString) return 'function toString() { [native code] }';
    if (this === navigator.permissions && navigator.permissions.query) return 'function query() { [native code] }';
    return originalToString.call(this);
};
"""


def get_stealth_script() -> str:
    """Return the stealth init script to inject before page load."""
    return STEALTH_INIT_SCRIPT


def get_user_agent() -> str:
    """Return a realistic Chrome User-Agent string.

    Per BuzzPost research: UA should never be older than 3 months
    from current Chrome version. Using a recent stable Chrome UA.
    """
    return (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    )


def get_chromium_launch_args() -> list[str]:
    """Return Chrome launch arguments for anti-detection.

    Per research: avoid --disable-gpu (organic WebGL needed),
    avoid --no-sandbox (automation signal), use --disable-blink-features.
    """
    return [
        "--disable-blink-features=AutomationControlled",
        "--disable-features=IsolateOrigins,site-per-process",
        "--disable-infobars",
        "--window-size=1366,768",
        "--disable-extensions",
        "--disable-popup-blocking",
        # Do NOT add: --disable-gpu, --no-sandbox (these are detection signals)
    ]
