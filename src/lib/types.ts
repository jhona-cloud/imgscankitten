export type AddressStandard = 'bip84' | 'bip49' | 'bip44';

export type FileEncodingMode = 'base64Payload' | 'dataUri' | 'rawBytes';

export type EntropyBits = 256 | 128;

export type AppTab = 'derive' | 'search' | 'wordlist' | 'spec';

export interface DerivedAddress {
  standard: AddressStandard;
  index: number;
  path: string;
  address: string;
  publicKeyHex: string;
  wif: string;
  isMatch: boolean;
}

export interface FileDigestResult {
  fileName: string;
  fileSize: number;
  mimeType: string;
  encodingMode: FileEncodingMode;
  dataUriPreview?: string;
  dataUriLength?: number;
  sha256Hex: string;
  entropyHex: string;
  entropyBits: EntropyBits;
  mnemonic: string;
  imagePreviewUrl?: string;
}

export interface MatchResult {
  passphrase: string;
  standard: AddressStandard;
  path: string;
  address: string;
  publicKeyHex: string;
  wif: string;
  testedCount: number;
  elapsedMs: number;
  foundAt: string;
}

export interface SearchSessionRecord {
  id: string;
  timestamp: string;
  mnemonicPreview: string;
  targetAddresses: string[];
  standards: AddressStandard[];
  tested: number;
  total: number;
  elapsedMs: number;
  foundPassphrase: string | null;
  status: 'matched' | 'completed' | 'stopped';
}

export const PUZZLE_CONSTANTS = {
  targetAddress: 'bc1qcyrndzgy036f6ax370g8zyvlw86ulawgt0246r',
  noPassphraseAddress: 'bc1q57euh23y3qs2f9d5mtwpax5lqecfvrdkqce82a',
  prizeBtc: '0.01 BTC',
  creator: 'Corey Phillips',
  project: 'bitimage',
  repoReference: 'Schum-io/BTC-Puzzle-by-Corey-Phillips',
  defaultPath: "m/84'/0'/0'/0/0",
  defaultStandard: 'bip84' as AddressStandard,
  sampleMnemonic:
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
};
