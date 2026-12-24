/// <reference lib="webworker" />
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, mnemonicToSeedWebcrypto } from '@scure/bip39';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes } from '@noble/hashes/utils.js';
import { bech32, createBase58check } from '@scure/base';
import type { AddressEncoding, AddressStandard, DerivationPurpose } from '../lib/types';
import { runInterruptibleBatch, type BatchControlState } from '../lib/workerPause';

const b58check = createBase58check(sha256);

const PURPOSE_MAP: Record<AddressStandard, DerivationPurpose> = {
  bip84: 84,
  bip49: 49,
  bip44: 44,
};

const DEFAULT_ENCODING_MAP: Record<AddressStandard, AddressEncoding> = {
  bip84: 'p2wpkh',
  bip49: 'p2sh-p2wpkh',
  bip44: 'p2pkh',
};

function hash160(bytes: Uint8Array): Uint8Array {
  return ripemd160(sha256(bytes));
}

function encodePubkeyAddress(pubkey: Uint8Array, encoding: AddressEncoding): string {
  const pubHash = hash160(pubkey);
  if (encoding === 'p2wpkh') {
    return bech32.encode('bc', [0, ...bech32.toWords(pubHash)]);
  }
  if (encoding === 'p2sh-p2wpkh') {
    const witnessScript = concatBytes(new Uint8Array([0x00, 0x14]), pubHash);
    return b58check.encode(concatBytes(new Uint8Array([0x05]), hash160(witnessScript)));
  }
  return b58check.encode(concatBytes(new Uint8Array([0x00]), pubHash));
}

function normalizeMnemonicNFKD(raw: string): string {
  return raw.normalize('NFKD').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizePassphraseNFKD(raw: string): string {
  return raw.normalize('NFKD');
}

export interface WorkerRequestMessage {
  type: 'batch';
  batchId: number;
  mnemonic: string;
  candidates: string[];
  targets: string[];
  standards: AddressStandard[];
  experimentalBech32?: boolean;
  account: number;
  change: number;
  startIndex: number;
  addressCount: number;
}

export interface WorkerPauseMessage {
  type: 'pause';
}

export interface WorkerStopMessage {
  type: 'stop';
}

export type WorkerIncoming = WorkerRequestMessage | WorkerPauseMessage | WorkerStopMessage;

export interface WorkerProgressResponse {
  type: 'progress';
  batchId: number;
  testedInBatch: number;
  sample: string[];
}

export interface WorkerPausedResponse {
  type: 'paused';
  batchId: number;
  testedInBatch: number;
  nextOffset: number;
  lastSample: string[];
}

export interface WorkerMatchResponse {
  type: 'match';
  batchId: number;
  passphrase: string;
  standard: AddressStandard;
  purpose: DerivationPurpose;
  encoding: AddressEncoding;
  experimentalBech32: boolean;
  path: string;
  address: string;
  publicKeyHex: string;
  testedInBatch: number;
}

export interface WorkerDoneResponse {
  type: 'done';
  batchId: number;
  testedInBatch: number;
  lastSample: string[];
}

export interface WorkerErrorResponse {
  type: 'error';
  message: string;
}

const control: BatchControlState = {
  paused: false,
  stopped: false,
};

self.onmessage = async (event: MessageEvent<WorkerIncoming>) => {
  const msg = event.data;
  if (msg.type === 'stop') {
    control.stopped = true;
    control.paused = false;
    return;
  }
  if (msg.type === 'pause') {
    control.paused = true;
    return;
  }

  if (msg.type !== 'batch') return;
  control.paused = false;
  control.stopped = false;

  const {
    batchId,
    mnemonic,
    candidates,
    targets,
    standards,
    experimentalBech32 = false,
    account,
    change,
    startIndex,
    addressCount,
  } = msg;

  const normalizedMnemonic = normalizeMnemonicNFKD(mnemonic);
  const safeAccount = Math.max(0, Math.floor(account));
  const safeChange = change === 1 ? 1 : 0;
  const safeStartIndex = Math.max(0, Math.floor(startIndex));
  const safeCount = Math.max(1, Math.floor(addressCount));

  const targetSet = new Set(targets.map((t) => t.trim().toLowerCase()).filter(Boolean));
  const useWebCrypto = typeof globalThis.crypto !== 'undefined' && Boolean(globalThis.crypto.subtle);

  const resultHolder: { match: Omit<WorkerMatchResponse, 'testedInBatch'> | null } = {
    match: null,
  };

  try {
    const outcome = await runInterruptibleBatch(
      candidates,
      control,
      async (passphrase) => {
        const normalizedPass = normalizePassphraseNFKD(passphrase);
        const seedBytes = useWebCrypto
          ? await mnemonicToSeedWebcrypto(normalizedMnemonic, normalizedPass)
          : mnemonicToSeedSync(normalizedMnemonic, normalizedPass);

        const root = HDKey.fromMasterSeed(seedBytes);

        for (let s = 0; s < standards.length; s++) {
          const std = standards[s];
          const purpose = PURPOSE_MAP[std];
          const encoding: AddressEncoding = experimentalBech32
            ? 'p2wpkh'
            : DEFAULT_ENCODING_MAP[std];
          const acctNode = root.derive(`m/${purpose}'/0'/${safeAccount}'/${safeChange}`);

          for (let offset = 0; offset < safeCount; offset++) {
            const idx = safeStartIndex + offset;
            const child = acctNode.deriveChild(idx);
            if (!child.publicKey) continue;
            const address = encodePubkeyAddress(child.publicKey, encoding);
            if (targetSet.has(address.toLowerCase())) {
              resultHolder.match = {
                type: 'match',
                batchId,
                passphrase,
                standard: std,
                purpose,
                encoding,
                experimentalBech32,
                path: `m/${purpose}'/0'/${safeAccount}'/${safeChange}/${idx}`,
                address,
                publicKeyHex: bytesToHex(child.publicKey),
              };
              return true;
            }
          }
        }
        return false;
      },
      (delta, sample) => {
        const progress: WorkerProgressResponse = {
          type: 'progress',
          batchId,
          testedInBatch: delta,
          sample,
        };
        self.postMessage(progress);
      },
      10,
    );

    if (outcome.status === 'matched' && resultHolder.match) {
      const payload: WorkerMatchResponse = {
        ...resultHolder.match,
        testedInBatch: outcome.testedCount,
      };
      self.postMessage(payload);
      return;
    }

    if (outcome.status === 'paused') {
      const pausedPayload: WorkerPausedResponse = {
        type: 'paused',
        batchId,
        testedInBatch: outcome.testedCount,
        nextOffset: outcome.nextOffset,
        lastSample: outcome.sample,
      };
      self.postMessage(pausedPayload);
      return;
    }

    if (outcome.status === 'done') {
      const donePayload: WorkerDoneResponse = {
        type: 'done',
        batchId,
        testedInBatch: outcome.testedCount,
        lastSample: outcome.sample,
      };
      self.postMessage(donePayload);
    }
  } catch (err) {
    const errorPayload: WorkerErrorResponse = {
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(errorPayload);
  }
};
