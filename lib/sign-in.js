// The sign-in message, shared by the browser (which asks the wallet to sign it) and the server (which checks it).
export const signInMessage = (roleLabel, account, signedAt) => `Sign in to Auction3 as ${roleLabel}.\n\nAccount: ${account}\nNetwork: Sepolia\nIssued at: ${signedAt}\n\nThis signature only proves you control this wallet. It sends no transaction and costs nothing.`;
export const OPERATOR_LABEL = 'Agent operator';
export const SIGN_IN_TTL_MS = 7 * 24 * 3600 * 1000;
