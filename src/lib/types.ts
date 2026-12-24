export type AddressStandard = 'bip84' | 'bip49' | 'bip44';

export type AddressEncoding = 'p2wpkh' | 'p2sh-p2wpkh' | 'p2pkh';

export type DerivationPurpose = 84 | 49 | 44;

export type FileEncodingMode = 'base64Payload' | 'dataUri' | 'rawBytes';

export type EntropyBits = 256 | 128;

export type AppTab = 'derive' | 'search' | 'wordlist' | 'spec';

export interface DerivedAddress {
  standard: AddressStandard;
  purpose: DerivationPurpose;
  encoding: AddressEncoding;
  index: number;
  path: string;
  address: string;
  publicKeyHex: string;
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
  purpose: DerivationPurpose;
  encoding: AddressEncoding;
  experimentalBech32: boolean;
  path: string;
  address: string;
  publicKeyHex: string;
  testedCount: number;
  elapsedMs: number;
  foundAt: string;
}

export interface CalibrationResult {
  passed: boolean;
  path: string;
  expectedAddress: string;
  derivedAddress: string;
  mnemonicNormalizedNFKD: boolean;
  passphraseNormalizedNFKD: boolean;
}

export interface SearchSessionRecord {
  id: string;
  timestamp: string;
  mnemonicPreview: string;
  targetAddresses: string[];
  standards: AddressStandard[];
  experimentalBech32?: boolean;
  tested: number;
  total: number;
  elapsedMs: number;
  foundPassphrase: string | null;
  status: 'matched' | 'completed' | 'stopped';
}

export const PUZZLE_CONSTANTS = {
  targetAddress: 'bc1qcyrndzgy036f6ax370g8zyvlw86ulawgt0246r',
  noPassphraseAddress: 'bc1q57euh23y3qs2f9d5mtwpax5lqecfvrdkqce82a',
  kittenEntropyHex: '1808d35318ac7cb98b69ff9779b699d6a631f15e0b353ac89b7c4020774832ed',
  kittenCalibrationMnemonic:
    'blossom educate state course sick fresh color divide number soap please pull glide weather join grit depart dynamic tenant leopard alter piano slight room',
  prizeBtc: '0.01 BTC',
  creator: 'Corey Phillips',
  project: 'bitimage',
  repoReference: 'Schum-io/BTC-Puzzle-by-Corey-Phillips',
  defaultPath: "m/84'/0'/0'/0/0",
  defaultStandard: 'bip84' as AddressStandard,
  sampleMnemonic:
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
};
