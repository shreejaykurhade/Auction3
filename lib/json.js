// JSON that round-trips bigints, for meta-transactions passed between the server and the browser.
export const toJson = (value) => JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? { $bigint: item.toString() } : item));
export const fromJson = (text) => JSON.parse(text, (_, item) => (item && typeof item === 'object' && typeof item.$bigint === 'string' ? BigInt(item.$bigint) : item));
