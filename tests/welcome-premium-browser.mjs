// Keep the original desktop / TOUCH=1 launcher for the new subscription menu.
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
process.env.ATC_PRICING_BROWSER = '1';
await import('./premium-pricing-browser.test.mjs');
