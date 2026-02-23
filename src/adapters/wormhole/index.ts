import dayjs from "dayjs";
import { wormholeChainMap } from "../mayan";
type WormholeBridgeEvent = {
  block_timestamp: string;
  source_tx_hash: string | null;
  destination_tx_hash: string | null;
  source_token_address: string;
  destination_token_address: string;
  source_token_usd_amount: string;
  destination_token_usd_amount: string;
  source_token_amount: string;
  destination_token_amount: string;
  source_token_amount_decimal: string;
  destination_token_amount_decimal: string;
  source_tx_from_address: string | null;
  source_tx_to_address: string | null;
  destination_tx_from_address: string | null;
  destination_tx_to_address: string | null;
  source_chain: string;
  destination_chain: string;
};

const chains = [
  "ethereum",
  "avalanche",
  "avax",
  "bsc",
  "polygon",
  "arbitrum",
  "optimism",
  "base",
  "zksync",
  "scroll",
  "aptos",
  "sui",
  "solana",
  "sei",
  "mantle",
  "fantom",
  "injective",
  "moonbeam",
  "oasis",
  "celo",
  "kaia",
  "near",
  "algorand",
  "terra",
  "terra classic",
  "karura",
  "acala",
  "wormchain",
  "monad",
];

export const chainNameMapping: { [key: string]: string } = {
  ethereum: "Ethereum",
  avalanche: "Avalanche",
  avax: "Avalanche",
  polygon: "Polygon",
  arbitrum: "Arbitrum",
  optimism: "Optimism",
  fantom: "Fantom",
  base: "Base",
  solana: "Solana",
  sui: "Sui",
  aptos: "Aptos",
  celo: "Celo",
  mantle: "Mantle",
  scroll: "Scroll",
  algorand: "Algorand",
  sei: "Sei",
  moonbeam: "Moonbeam",
  injective: "Injective",
  kaia: "Kaia",
  oasis: "Oasis",
  BNB_Smart_Chain: "BSC",
  bnb_smart_chain: "BSC",
  terra: "Terra Classic",
  terra2: "Terra",
  "terra classic": "Terra Classic",
  near: "Near",
  karura: "Karura",
  acala: "Acala",
  wormchain: "Wormchain",
  xlayer: "xLayer",
  blast: "Blast",
  xpla: "XPLA",
  monad: "Monad",
};

export function normalizeChainName(chainName: string): string {
  const lowercaseChain = chainName.toLowerCase();

  const mapping = chainNameMapping[lowercaseChain] || chainNameMapping[chainName];

  if (mapping) {
    return mapping?.toLowerCase();
  }

  return chainName?.toLowerCase();
}

export const fetchWormholeEvents = async (
  fromTimestamp: number,
  toTimestamp: number
): Promise<WormholeBridgeEvent[]> => {
  let allResults: WormholeBridgeEvent[] = [];
  let offset = 0;
  const BATCH_SIZE = 1000;
  const API_BASE_URL = "http://localhost:3000";

  const fromIso = dayjs.unix(fromTimestamp).toISOString();
  const toIso = dayjs.unix(toTimestamp).toISOString();

  while (true) {
    const url = new URL("/transactions", API_BASE_URL);
    url.searchParams.set("from", fromIso);
    url.searchParams.set("to", toIso);
    url.searchParams.set("limit", String(BATCH_SIZE));
    url.searchParams.set("offset", String(offset));

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`API request failed with status: ${response.status}`);
    }

    const result = await response.json();
    const data = result?.data ?? [];
    const pagination = result?.pagination;

    if (data.length === 0) {
      break;
    }

    const normalizedBatch = data.map((row: any) => {
      const timestamp = row.timestamp ? dayjs(row.timestamp).unix() : dayjs().unix();
      const sourceChainId = row.sourceChainId !== undefined ? String(row.sourceChainId) : "unknown";
      const destinationChainId = row.destinationChainId !== undefined ? String(row.destinationChainId) : "unknown";
      const sourceChain = wormholeChainMap[sourceChainId] || sourceChainId;
      const destinationChain = wormholeChainMap[destinationChainId] || destinationChainId;
      const sourceUsdAmount = row.sourceTokenAmountUsd ?? 0;
      const destinationUsdAmount = row.destinationTokenAmountUsd ?? 0;
      const sourceTokenAmount = row.sourceTokenAmount ?? 0;
      const destinationTokenAmount = row.destinationTokenAmount ?? 0;
      const sourceTokenAmountDecimal = row.sourceTokenAmountDecimal ?? 0;
      const destinationTokenAmountDecimal = row.destinationTokenAmountDecimal ?? 0;
      const sourceTokenAddress = row.sourceToken || "";
      const destinationTokenAddress = row.destinationToken || "";
      const sourceTxHash = row.sourceTxHash ?? null;
      const destinationTxHash = row.destinationTxHash ?? null;

      return {
        block_timestamp: String(timestamp),
        source_tx_hash: sourceTxHash,
        destination_tx_hash: destinationTxHash,
        source_token_address: sourceTokenAddress,
        destination_token_address: destinationTokenAddress,
        source_token_usd_amount: String(sourceUsdAmount || 0),
        destination_token_usd_amount: String(destinationUsdAmount || 0),
        source_token_amount: String(sourceTokenAmount || 0),
        destination_token_amount: String(destinationTokenAmount || 0),
        source_token_amount_decimal: String(sourceTokenAmountDecimal || 0),
        destination_token_amount_decimal: String(destinationTokenAmountDecimal || 0),
        source_tx_from_address: row.sourceTxFrom ?? null,
        source_tx_to_address: row.sourceTxTo ?? null,
        destination_tx_from_address: row.destinationTxFrom ?? null,
        destination_tx_to_address: row.destinationTxTo ?? null,
        source_chain: sourceChain,
        destination_chain: destinationChain,
      };
    });

    allResults = [...allResults, ...normalizedBatch];
    console.log(`Fetched ${allResults.length} Wormhole events.`);

    const returned = pagination?.returned ?? normalizedBatch.length;
    const hasMore = pagination?.hasMore ?? returned === BATCH_SIZE;

    offset += returned;

    if (!hasMore || returned === 0) {
      break;
    }
  }

  return allResults;
};

const adapter = chains.reduce((acc: any, chain: string) => {
  acc[chain] = true;
  return acc;
}, {});

export default adapter;
