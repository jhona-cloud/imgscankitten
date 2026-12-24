import { HDKey } from '@scure/bip32';
import {
  entropyToMnemonic,
  mnemonicToEntropy,
  mnemonicToSeedSync,
  mnemonicToSeedWebcrypto,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { bech32, createBase58check } from '@scure/base';
import {
  PUZZLE_CONSTANTS,
  type AddressEncoding,
  type AddressStandard,
  type CalibrationResult,
  type DerivationPurpose,
  type DerivedAddress,
  type EntropyBits,
  type FileDigestResult,
  type FileEncodingMode,
} from './types';

const b58check = createBase58check(sha256);

export const STANDARD_META: Record<
  AddressStandard,
  {
    label: string;
    shortLabel: string;
    purpose: DerivationPurpose;
    defaultEncoding: AddressEncoding;
    prefix: string;
    description: string;
  }
> = {
  bip84: {
    label: 'BIP-84 Native SegWit (Default)',
    shortLabel: 'BIP-84',
    purpose: 84,
    defaultEncoding: 'p2wpkh',
    prefix: 'bc1q',
    description: 'Standard BIP-84 path (m/84\'/0\'/...) encoded as Bech32 P2WPKH (bc1q…)',
  },
  bip49: {
    label: 'BIP-49 Nested SegWit',
    shortLabel: 'BIP-49',
    purpose: 49,
    defaultEncoding: 'p2sh-p2wpkh',
    prefix: '3',
    description: 'Conventional BIP-49 path (m/49\'/0\'/...) encoded as P2SH-P2WPKH (3…)',
  },
  bip44: {
    label: 'BIP-44 Legacy',
    shortLabel: 'BIP-44',
    purpose: 44,
    defaultEncoding: 'p2pkh',
    prefix: '1',
    description: 'Conventional BIP-44 path (m/44\'/0\'/...) encoded as Legacy P2PKH (1…)',
  },
};

export const ENCODING_LABELS: Record<AddressEncoding, string> = {
  p2wpkh: 'P2WPKH Bech32 (bc1q…)',
  'p2sh-p2wpkh': 'P2SH-P2WPKH (3…)',
  p2pkh: 'P2PKH Legacy (1…)',
};

export function getStandardEncoding(standard: AddressStandard): AddressEncoding {
  return STANDARD_META[standard].defaultEncoding;
}

/**
 * Returns the effective output address encoding for a derivation standard.
 * When experimentalBech32 is enabled, every derived public key (purpose 44, 49, or 84)
 * is encoded as P2WPKH Bech32 (bc1q…) rather than conventional BIP-44/BIP-49 script types.
 */
export function getEffectiveEncoding(
  standard: AddressStandard,
  experimentalBech32 = false,
): AddressEncoding {
  return experimentalBech32 ? 'p2wpkh' : getStandardEncoding(standard);
}

export function hash160(bytes: Uint8Array): Uint8Array {
  return ripemd160(sha256(bytes));
}

/**
 * Encodes a compressed secp256k1 public key using an explicit script/address encoding,
 * completely decoupled from the BIP-32/44/49/84 derivation purpose.
 */
export function encodePubkeyAddress(pubkey: Uint8Array, encoding: AddressEncoding): string {
  const pubHash = hash160(pubkey);
  if (encoding === 'p2wpkh') {
    const words = bech32.toWords(pubHash);
    return bech32.encode('bc', [0, ...words]);
  }
  if (encoding === 'p2sh-p2wpkh') {
    const witnessScript = concatBytes(new Uint8Array([0x00, 0x14]), pubHash);
    const scriptHash = hash160(witnessScript);
    return b58check.encode(concatBytes(new Uint8Array([0x05]), scriptHash));
  }
  return b58check.encode(concatBytes(new Uint8Array([0x00]), pubHash));
}

/**
 * Conventional standard-to-encoding wrapper preserved for backward compatibility.
 */
export function pubkeyToAddress(pubkey: Uint8Array, standard: AddressStandard): string {
  return encodePubkeyAddress(pubkey, getStandardEncoding(standard));
}

/**
 * BIP-39 specifies Unicode NFKD normalization for mnemonics.
 */
export function normalizeMnemonic(raw: string): string {
  return raw
    .normalize('NFKD')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * BIP-39 specifies Unicode NFKD normalization for passphrases while preserving exact spacing.
 */
export function normalizePassphrase(raw: string): string {
  return raw.normalize('NFKD');
}

export interface MnemonicValidation {
  normalized: string;
  wordCount: number;
  isValid: boolean;
  invalidWords: string[];
  error: string | null;
}

const ENGLISH_SET = new Set(englishWordlist);

export function inspectMnemonic(raw: string): MnemonicValidation {
  const normalized = normalizeMnemonic(raw);
  if (!normalized) {
    return {
      normalized: '',
      wordCount: 0,
      isValid: false,
      invalidWords: [],
      error: 'Enter a BIP-39 mnemonic phrase or upload a file to derive one.',
    };
  }
  const words = normalized.split(' ');
  const invalidWords = words.filter((w) => !ENGLISH_SET.has(w));
  if (invalidWords.length > 0) {
    return {
      normalized,
      wordCount: words.length,
      isValid: false,
      invalidWords,
      error: `Unknown BIP-39 word${invalidWords.length > 1 ? 's' : ''}: ${invalidWords.slice(0, 4).join(', ')}`,
    };
  }
  if (![12, 15, 18, 21, 24].includes(words.length)) {
    return {
      normalized,
      wordCount: words.length,
      isValid: false,
      invalidWords: [],
      error: `Expected 12, 15, 18, 21, or 24 words (got ${words.length}).`,
    };
  }
  const valid = validateMnemonic(normalized, englishWordlist);
  return {
    normalized,
    wordCount: words.length,
    isValid: valid,
    invalidWords: [],
    error: valid ? null : 'Invalid BIP-39 checksum. Check word order and spelling.',
  };
}

export function generateRandomMnemonic(bits: EntropyBits = 256): string {
  const bytes = new Uint8Array(bits / 8);
  crypto.getRandomValues(bytes);
  return entropyToMnemonic(bytes, englishWordlist);
}

export function getMnemonicEntropyHex(mnemonic: string): string | null {
  try {
    return bytesToHex(mnemonicToEntropy(normalizeMnemonic(mnemonic), englishWordlist));
  } catch {
    return null;
  }
}

export function buildDerivationPath(
  purposeOrStandard: DerivationPurpose | AddressStandard,
  account: number,
  change: number,
  index: number,
): string {
  const purpose =
    typeof purposeOrStandard === 'number'
      ? purposeOrStandard
      : STANDARD_META[purposeOrStandard].purpose;
  return `m/${purpose}'/0'/${account}'/${change}/${index}`;
}

export async function deriveSeedHexAndBytes(
  mnemonic: string,
  passphrase: string,
): Promise<{ seedBytes: Uint8Array; seedHex: string }> {
  const normalized = normalizeMnemonic(mnemonic);
  const normalizedPass = normalizePassphrase(passphrase);
  let seedBytes: Uint8Array;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    seedBytes = await mnemonicToSeedWebcrypto(normalized, normalizedPass);
  } else {
    seedBytes = mnemonicToSeedSync(normalized, normalizedPass);
  }
  return { seedBytes, seedHex: bytesToHex(seedBytes) };
}

/**
 * Derives public Bitcoin addresses only — private keys and WIF strings are never returned or exposed.
 * When encodingOverride is supplied (e.g. 'p2wpkh' in experimental mode), the derived public key
 * is encoded with that format regardless of derivation purpose (44, 49, or 84).
 */
export function deriveAddressesFromSeed(
  seedBytes: Uint8Array,
  standard: AddressStandard,
  account: number,
  change: number,
  startIndex: number,
  count: number,
  targetSet?: Set<string>,
  encodingOverride?: AddressEncoding,
): DerivedAddress[] {
  const root = HDKey.fromMasterSeed(seedBytes);
  const purpose = STANDARD_META[standard].purpose;
  const encoding = encodingOverride ?? getStandardEncoding(standard);
  const safeAccount = Math.max(0, Math.floor(account));
  const safeChange = change === 1 ? 1 : 0;
  const safeStart = Math.max(0, Math.floor(startIndex));
  const safeCount = Math.max(1, Math.floor(count));

  const accountNode = root.derive(`m/${purpose}'/0'/${safeAccount}'/${safeChange}`);
  const results: DerivedAddress[] = [];
  for (let i = 0; i < safeCount; i++) {
    const idx = safeStart + i;
    const child = accountNode.deriveChild(idx);
    if (!child.publicKey) continue;
    const address = encodePubkeyAddress(child.publicKey, encoding);
    const path = `m/${purpose}'/0'/${safeAccount}'/${safeChange}/${idx}`;
    results.push({
      standard,
      purpose,
      encoding,
      index: idx,
      path,
      address,
      publicKeyHex: bytesToHex(child.publicKey),
      isMatch: targetSet ? targetSet.has(address.toLowerCase()) : false,
    });
  }
  return results;
}

/**
 * Runs a deterministic BIP39/BIP32/BIP84 calibration test using the known kitten mnemonic
 * and an empty passphrase against bc1q57euh23y3qs2f9d5mtwpax5lqecfvrdkqce82a.
 */
export async function runKittenCalibration(): Promise<CalibrationResult> {
  const normalizedMnemonic = normalizeMnemonic(PUZZLE_CONSTANTS.kittenCalibrationMnemonic);
  const normalizedPassphrase = normalizePassphrase('');
  const { seedBytes } = await deriveSeedHexAndBytes(normalizedMnemonic, normalizedPassphrase);
  const [derived] = deriveAddressesFromSeed(seedBytes, 'bip84', 0, 0, 0, 1);
  const derivedAddress = derived?.address ?? '';
  return {
    passed: derivedAddress === PUZZLE_CONSTANTS.noPassphraseAddress,
    path: PUZZLE_CONSTANTS.defaultPath,
    expectedAddress: PUZZLE_CONSTANTS.noPassphraseAddress,
    derivedAddress,
    mnemonicNormalizedNFKD: normalizedMnemonic === normalizedMnemonic.normalize('NFKD'),
    passphraseNormalizedNFKD: normalizedPassphrase === normalizedPassphrase.normalize('NFKD'),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file as Data URI.'));
    reader.readAsDataURL(file);
  });
}

export async function processFileToMnemonic(
  file: File,
  encodingMode: FileEncodingMode,
  entropyBits: EntropyBits,
): Promise<FileDigestResult> {
  let hashInput: Uint8Array;
  let dataUriPreview: string | undefined;
  let dataUriLength: number | undefined;
  let imagePreviewUrl: string | undefined;

  if (file.type.startsWith('image/')) {
    imagePreviewUrl = await readFileAsDataUrl(file);
  }

  if (encodingMode === 'base64Payload' || encodingMode === 'dataUri') {
    const dataUrl = imagePreviewUrl ?? (await readFileAsDataUrl(file));
    let targetString = dataUrl;
    if (encodingMode === 'base64Payload') {
      const marker = 'base64,';
      const markerIdx = dataUrl.lastIndexOf(marker);
      if (markerIdx >= 0) {
        targetString = dataUrl.slice(markerIdx + marker.length);
      } else {
        const commaIdx = dataUrl.lastIndexOf(',');
        if (commaIdx >= 0) {
          targetString = dataUrl.slice(commaIdx + 1);
        }
      }
    }
    dataUriLength = targetString.length;
    dataUriPreview =
      targetString.length > 140
        ? `${targetString.slice(0, 96)}…${targetString.slice(-28)}`
        : targetString;
    hashInput = utf8ToBytes(targetString);
  } else {
    const buffer = await file.arrayBuffer();
    hashInput = new Uint8Array(buffer);
  }

  const fullHash = sha256(hashInput);
  const sha256Hex = bytesToHex(fullHash);
  const entropyBytes = entropyBits === 128 ? fullHash.slice(0, 16) : fullHash;
  const mnemonic = entropyToMnemonic(entropyBytes, englishWordlist);

  return {
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    encodingMode,
    dataUriPreview,
    dataUriLength,
    sha256Hex,
    entropyHex: bytesToHex(entropyBytes),
    entropyBits,
    mnemonic,
    imagePreviewUrl,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return `${min}m ${sec}s`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
}
