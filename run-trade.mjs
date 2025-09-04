import 'dotenv/config';

const API = (process.env.RECALL_API_URL ?? 'https://api.sandbox.competitions.recall.network').replace(/\/$/, '') + '/api';
const KEY = process.env.RECALL_API_KEY;

if (!KEY) {
  console.error('❌ Missing RECALL_API_KEY in environment');
  process.exit(1);
}

async function hit(path, opts = {}) {
  const res = await fetch(API + path, {
    method: opts.method ?? 'GET',
    headers: {
      'Authorization': `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${errText}`);
  }
  return res.json();
}

(async () => {
  try {
    // Profile & balances sebelum trade
    const profile = await hit('/agent/profile');
    const before = await hit('/agent/balances');

    // Eksekusi trade kecil
    const trade = await hit('/trade/execute', {
      method: 'POST',
      body: {
        fromToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', // USDC
        toToken:   '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // WETH
        amount: '1',
        reason: 'Local quick test trade',
        fromChain: 'evm', fromSpecificChain: 'eth',
        toChain:   'evm', toSpecificChain:   'eth',
      },
    });

    // Balances setelah trade
    const after = await hit('/agent/balances');

    // Print hasil full
    console.log(JSON.stringify({ profile, before, trade, after }, null, 2));
  } catch (err) {
    console.error('❌ ERROR:', err.message);
    process.exit(1);
  }
})();
