import { wrapScheduledLambda } from "../utils/wrap";
import adapter, {
	fetchWormholeEvents,
	normalizeChainName,
} from "../adapters/wormhole";
import { sql } from "../utils/db";
import { insertTransactionRows } from "../utils/wrappa/postgres/write";
import { getBridgeID } from "../utils/wrappa/postgres/query";
import dayjs from "dayjs";
import { insertConfigEntriesForAdapter } from "../utils/adapter";
import { setCache } from "../utils/cache";

const END_TS_KEY = "24h_wormhole_volume";

export const handler = async () => {
	try {
		await insertConfigEntriesForAdapter(adapter, "wormhole");
		const startTsOverride = process.env.WORMHOLE_START_TS
			? Number(process.env.WORMHOLE_START_TS)
			: undefined;
		const endTsOverride = process.env.WORMHOLE_END_TS
			? Number(process.env.WORMHOLE_END_TS)
			: undefined;
		const startTs = startTsOverride ?? dayjs().subtract(24, "hour").unix();
		const endTs = endTsOverride ?? dayjs().unix();
		const bridgeIds = Object.fromEntries(
			await Promise.all(
				Object.keys(adapter).map(async (chain) => {
					chain = chain.toLowerCase();
					const bridgeId = await getBridgeID("wormhole", chain);
					return [chain, bridgeId?.id];
				}),
			),
		);
		console.log(
			`Running Wormhole adapter for ${startTs} (${dayjs
				.unix(startTs)
				.format(
					"YYYY-MM-DD HH:mm:ss",
				)}) to ${endTs} (${dayjs.unix(endTs).format("YYYY-MM-DD HH:mm:ss")})`,
		);
		const events = await fetchWormholeEvents(startTs, endTs);
		const BATCH_SIZE = 500;
		let bathesInserted = 1;

		const processBatch = async (sql: any, batch: any[]) => {
			const start = dayjs().unix();
			const sourceTransactions = [];
			const destinationTransactions = [];

			const normalizeHex = (value?: string | null) => {
				if (!value) return null;
				return value.startsWith("0x") ? value : `0x${value}`;
			};

			for (const event of batch) {
				const {
					block_timestamp,
					source_tx_hash,
					destination_tx_hash,
					source_token_address,
					destination_token_address,
					source_token_usd_amount,
					destination_token_usd_amount,
					source_token_amount,
					destination_token_amount,
					source_token_amount_decimal,
					destination_token_amount_decimal,
					source_tx_from_address,
					source_tx_to_address,
					destination_tx_from_address,
					destination_tx_to_address,
					source_chain,
					destination_chain,
				} = event;

				const sourceChain = normalizeChainName(source_chain);
				const destinationChain = normalizeChainName(destination_chain);

				if (bridgeIds[sourceChain]) {
					sourceTransactions.push({
						bridge_id: bridgeIds[sourceChain],
						chain: sourceChain,
						tx_hash:
							normalizeHex(source_tx_hash) ??
							source_tx_hash ??
							normalizeHex(destination_tx_hash) ??
							destination_tx_hash ??
							"",

						ts: parseInt(block_timestamp) * 1000,
						tx_block: null,
						tx_from: normalizeHex(source_tx_from_address),
						tx_to: normalizeHex(source_tx_to_address),
						token:
							normalizeHex(source_token_address) ??
							"0x0000000000000000000000000000000000000000",
						amount: source_token_amount_decimal || "0",
						is_deposit: true,
						is_usd_volume: false,
						txs_counted_as: 1,
						origin_chain: null,
					});
				}

				if (bridgeIds[destinationChain]) {
					destinationTransactions.push({
						bridge_id: bridgeIds[destinationChain],
						chain: destinationChain,
						tx_hash:
							normalizeHex(destination_tx_hash) ??
							destination_tx_hash ??
							normalizeHex(source_tx_hash) ??
							source_tx_hash ??
							"",

						ts: parseInt(block_timestamp) * 1000,
						tx_block: null,
						tx_from: normalizeHex(destination_tx_from_address),
						tx_to: normalizeHex(destination_tx_to_address),
						token:
							normalizeHex(destination_token_address) ??
							"0x0000000000000000000000000000000000000000",
						amount: destination_token_amount_decimal || "0",
						is_deposit: false,
						is_usd_volume: false,
						txs_counted_as: 1,
						origin_chain: null,
					});
				}
			}

			try {
				if (sourceTransactions.length > 0) {
					await insertTransactionRows(sql, true, sourceTransactions, "upsert");
				}
				if (destinationTransactions.length > 0) {
					await insertTransactionRows(
						sql,
						true,
						destinationTransactions,
						"upsert",
					);
				}
			} catch (error) {
				console.error(`Error inserting Wormhole batch:`, error);
				throw error;
			}

			console.log(
				`Inserted ${bathesInserted} of ${Math.ceil(events.length / BATCH_SIZE)} batches in ${
					dayjs().unix() - start
				} seconds`,
			);
			bathesInserted++;
		};

		let start = 0;
		const end = events.length;

		while (start < end) {
			const batchEnd = Math.min(start + BATCH_SIZE, end);
			await sql.begin(async (sql) => {
				await processBatch(sql, events.slice(start, batchEnd));
			});
			start += BATCH_SIZE;
		}
		const totalVolume = null;
		await setCache(END_TS_KEY, totalVolume, null);
	} catch (error) {
		throw error;
	}
};

export default wrapScheduledLambda(handler);

// handler();
