import {
  connect as freighterConnect,
  getConnectedAddress as freighterGetConnectedAddress,
  getWalletNetwork as freighterGetWalletNetwork,
  isFreighterInstalled,
  signTx as freighterSignTx,
  watchWallet as freighterWatchWallet,
} from "../freighter";
import type { Network } from "@/types";

export type WalletId = "freighter" | "xbull" | "albedo";

export const DEFAULT_WALLET_ID: WalletId = "freighter";

export interface WalletAdapter {
  id: WalletId;
  name: string;
  isInstalled: () => Promise<boolean>;
  connect: () => Promise<string>;
  getConnectedAddress: () => Promise<string | null>;
  getWalletNetwork: () => Promise<Network | null>;
  signTx: (xdr: string, networkPassphrase: string, address: string) => Promise<string>;
  watchWallet: (cb: (info: { address: string; network: string }) => void) => () => void;
}

function normalizeNetworkLabel(label: string | null | undefined): Network | null {
  if (!label) return null;
  return label.toUpperCase() === "PUBLIC" ? "mainnet" : "testnet";
}

/* -------------------------------------------------------------------------- */
/*                                  Freighter                                 */
/* -------------------------------------------------------------------------- */

export const freighterAdapter: WalletAdapter = {
  id: "freighter",
  name: "Freighter",
  isInstalled: () => isFreighterInstalled(),
  connect: () => freighterConnect(),
  getConnectedAddress: () => freighterGetConnectedAddress(),
  getWalletNetwork: () => freighterGetWalletNetwork(),
  signTx: (xdr, networkPassphrase, address) => freighterSignTx(xdr, networkPassphrase, address),
  watchWallet: (cb) => freighterWatchWallet(cb),
};

/* -------------------------------------------------------------------------- */
/*                                    xBull                                   */
/* -------------------------------------------------------------------------- */

interface XBullSDK {
  connect: () => Promise<{ publicKey: string }>;
  getPublicKey: () => Promise<{ publicKey: string }>;
  getNetwork: () => Promise<{ network: string }>;
  sign: (params: { xdr: string; network?: string }) => Promise<{ signedXDR: string }>;
}

function getXBullSDK(): XBullSDK | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { xBullSDK?: XBullSDK };
  return w.xBullSDK ?? null;
}

export const xbullAdapter: WalletAdapter = {
  id: "xbull",
  name: "xBull",
  isInstalled: async () => getXBullSDK() !== null,
  connect: async () => {
    const sdk = getXBullSDK();
    if (!sdk) throw new Error("xBull wallet is not installed");
    const { publicKey } = await sdk.connect();
    return publicKey;
  },
  getConnectedAddress: async () => {
    const sdk = getXBullSDK();
    if (!sdk) return null;
    try {
      const { publicKey } = await sdk.getPublicKey();
      return publicKey ?? null;
    } catch {
      return null;
    }
  },
  getWalletNetwork: async () => {
    const sdk = getXBullSDK();
    if (!sdk) return null;
    try {
      const { network } = await sdk.getNetwork();
      return normalizeNetworkLabel(network);
    } catch {
      return null;
    }
  },
  signTx: async (xdr, networkPassphrase) => {
    const sdk = getXBullSDK();
    if (!sdk) throw new Error("xBull wallet is not installed");
    const { signedXDR } = await sdk.sign({ xdr, network: networkPassphrase });
    return signedXDR;
  },
  // xBull has no push-based change event in this integration; nothing to watch.
  watchWallet: () => () => {},
};

/* -------------------------------------------------------------------------- */
/*                                   Albedo                                   */
/* -------------------------------------------------------------------------- */

interface AlbedoApi {
  publicKey: (params?: Record<string, unknown>) => Promise<{ pubkey: string }>;
  signTransaction: (params: {
    xdr: string;
    network?: string;
    pubkey?: string;
  }) => Promise<{ signed_envelope_xdr: string }>;
}

function getAlbedo(): AlbedoApi | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { albedo?: AlbedoApi };
  return w.albedo ?? null;
}

const ALBEDO_NETWORK_MAP: Record<string, string> = {
  PUBLIC: "public",
  TESTNET: "testnet",
  FUTURENET: "futurenet",
};

export const albedoAdapter: WalletAdapter = {
  id: "albedo",
  name: "Albedo",
  isInstalled: async () => getAlbedo() !== null,
  connect: async () => {
    const albedo = getAlbedo();
    if (!albedo) throw new Error("Albedo wallet is not available");
    const { pubkey } = await albedo.publicKey({});
    return pubkey;
  },
  getConnectedAddress: async () => {
    const albedo = getAlbedo();
    if (!albedo) return null;
    try {
      const { pubkey } = await albedo.publicKey({});
      return pubkey ?? null;
    } catch {
      return null;
    }
  },
  // Albedo does not expose a network getter; the app's own network is used.
  getWalletNetwork: async () => null,
  signTx: async (xdr, networkPassphrase) => {
    const albedo = getAlbedo();
    if (!albedo) throw new Error("Albedo wallet is not available");
    const network = ALBEDO_NETWORK_MAP[networkPassphrase.toUpperCase()] ?? networkPassphrase.toLowerCase();
    const { signed_envelope_xdr } = await albedo.signTransaction({ xdr, network });
    return signed_envelope_xdr;
  },
  // Albedo is a popup-based signer without a persistent connection to watch.
  watchWallet: () => () => {},
};

/* -------------------------------------------------------------------------- */
/*                                   Registry                                 */
/* -------------------------------------------------------------------------- */

export const walletAdapters: WalletAdapter[] = [freighterAdapter, xbullAdapter, albedoAdapter];

export function isWalletId(value: string | null | undefined): value is WalletId {
  return walletAdapters.some((adapter) => adapter.id === value);
}

export function getWalletAdapter(id: WalletId): WalletAdapter {
  return walletAdapters.find((adapter) => adapter.id === id) ?? freighterAdapter;
}

export function listWalletAdapters(): WalletAdapter[] {
  return walletAdapters;
}

export default walletAdapters;
