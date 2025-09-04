import { createTool } from "@mastra/core/tools";
import axios, { AxiosError } from "axios";
import { z } from "zod";

/**
 * Env & base URL
 */
const RAW_API = process.env.RECALL_API_URL || "https://api.sandbox.competitions.recall.network";
// normalisasi: hilangin trailing "/" lalu tambahin "/api"
const API = `${RAW_API.replace(/\/$/, "")}/api`;
const KEY = process.env.RECALL_API_KEY;

const HeadersAuth = {
  Authorization: `Bearer ${KEY}`,
};

/**
 * Input schema
 * - Tambah chain params biar eksplisit (default EVM/ETH)
 * - amount dikirim sebagai string (sesuai spec)
 * - reason tetap optional tapi akan di-autofill di runtime kalau kosong
 */
export const RecallTradeInput = z.object({
  fromToken: z.string().min(4, "fromToken (ERC-20 address) is required"),
  toToken: z.string().min(4, "toToken (ERC-20 address) is required"),
  amount: z.union([z.string(), z.number()]).transform(String),
  reason: z.string().optional(),

  fromChain: z.enum(["evm"]).default("evm"),
  toChain: z.enum(["evm"]).default("evm"),
  fromSpecificChain: z.enum(["eth"]).default("eth"),
  toSpecificChain: z.enum(["eth"]).default("eth"),

  // optional: ambil snapshot harga toToken sebelum trade (buat audit log)
  checkPrice: z.boolean().default(true),
});

export type RecallTradeInputType = z.infer<typeof RecallTradeInput>;

export const recallTrade = createTool({
  id: "recall-trade",
  description: "Execute a spot trade on the Recall Competitions API with audit trail",
  inputSchema: RecallTradeInput,
  outputSchema: z.any(), // biarkan fleksibel (kita return detail lengkap)

  /**
   * Mastra execute signature seringnya { input, context, logger }
   * Versi lama kamu pakai { context }. Kita handle keduanya biar backward-compatible.
   */
  execute: async (args: any) => {
    const input: RecallTradeInputType = RecallTradeInput.parse(
      (args?.input ?? args?.context ?? {}) as Record<string, unknown>,
    );

    if (!KEY) {
      throw new Error("[recall-trade] Missing RECALL_API_KEY in environment");
    }

    const reason =
      input.reason?.trim() ||
      `Auto trade: ${input.amount} from ${short(input.fromToken)} -> ${short(input.toToken)} (${input.fromSpecificChain})`;

    const startedAt = new Date().toISOString();

    try {
      // 1) Preflight (profil & balances sebelum trade)
      const [profileRes, balancesBeforeRes] = await Promise.all([
        axios.get(`${API}/agent/profile`, { headers: HeadersAuth, timeout: 30_000 }),
        axios.get(`${API}/agent/balances`, { headers: HeadersAuth, timeout: 30_000 }),
      ]);

      // 2) (Opsional) Price snapshot token tujuan
      const priceSnap = input.checkPrice
        ? await axios
            .get(
              `${API}/price?token=${input.toToken}&chain=${input.toChain}&specificChain=${input.toSpecificChain}`,
              { headers: HeadersAuth, timeout: 30_000 },
            )
            .then((r) => r.data)
            .catch(() => null)
        : null;

      // 3) Eksekusi trade
      const tradeBody = {
        fromToken: input.fromToken,
        toToken: input.toToken,
        amount: input.amount, // string
        reason,
        fromChain: input.fromChain,
        fromSpecificChain: input.fromSpecificChain,
        toChain: input.toChain,
        toSpecificChain: input.toSpecificChain,
      };

      const tradeRes = await axios.post(`${API}/trade/execute`, tradeBody, {
        headers: { ...HeadersAuth, "Content-Type": "application/json" },
        timeout: 45_000,
      });

      // 4) Balances setelah trade
      const balancesAfterRes = await axios.get(`${API}/agent/balances`, {
        headers: HeadersAuth,
        timeout: 30_000,
      });

      // 5) Return paket lengkap buat audit/debug
      return {
        success: Boolean(tradeRes.data?.success ?? true),
        transaction: tradeRes.data?.transaction ?? tradeRes.data,
        profile: profileRes.data,
        balancesBefore: balancesBeforeRes.data,
        balancesAfter: balancesAfterRes.data,
        priceSnap,
        meta: {
          reason,
          apiBase: API,
          startedAt,
          finishedAt: new Date().toISOString(),
        },
      };
    } catch (e) {
      const err = e as AxiosError;
      const status = err.response?.status;
      const data = (err.response?.data as any) ?? err.message;

      throw new Error(
        `[recall-trade] API error${status ? ` (${status})` : ""}: ${typeof data === "string" ? data : JSON.stringify(data)}`,
      );
    }
  },
});

/** Utils */
function short(addr: string) {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}
