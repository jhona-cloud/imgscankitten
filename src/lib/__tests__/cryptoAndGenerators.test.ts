import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entropyToMnemonic } from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js';
import { hexToBytes } from '@noble/hashes/utils.js';
import {
  deriveAddressesFromSeed,
  deriveSeedHexAndBytes,
  normalizeMnemonic,
  normalizePassphrase,
  runKittenCalibration,
} from '../crypto.ts';
import { buildPythonRunnerScript, generateMultiwordCombinations } from '../generators.ts';
import { PUZZLE_CONSTANTS } from '../types.ts';

test('calibration: known kitten entropy maps to expected 24-word mnemonic', () => {
  const derivedMnemonic = entropyToMnemonic(
    hexToBytes(PUZZLE_CONSTANTS.kittenEntropyHex),
    englishWordlist,
  );
  assert.equal(derivedMnemonic, PUZZLE_CONSTANTS.kittenCalibrationMnemonic);
});

test('calibration: kitten mnemonic with empty passphrase derives bc1q57euh23y3qs2f9d5mtwpax5lqecfvrdkqce82a on BIP-84', async () => {
  const result = await runKittenCalibration();
  assert.equal(result.passed, true);
  assert.equal(result.path, "m/84'/0'/0'/0/0");
  assert.equal(result.derivedAddress, 'bc1q57euh23y3qs2f9d5mtwpax5lqecfvrdkqce82a');
  assert.equal(result.mnemonicNormalizedNFKD, true);
  assert.equal(result.passphraseNormalizedNFKD, true);
});

test('primary target format stays BIP-84 and private keys/WIF are never exposed', async () => {
  assert.equal(PUZZLE_CONSTANTS.defaultStandard, 'bip84');
  const { seedBytes } = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, '');
  const [bip84, bip49, bip44] = [
    deriveAddressesFromSeed(seedBytes, 'bip84', 0, 0, 0, 1)[0],
    deriveAddressesFromSeed(seedBytes, 'bip49', 0, 0, 0, 1)[0],
    deriveAddressesFromSeed(seedBytes, 'bip44', 0, 0, 0, 1)[0],
  ];
  assert.equal(bip84.address, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
  assert.equal(bip49.address, '37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf');
  assert.equal(bip44.address, '1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA');
  assert.equal('wif' in bip84, false);
  assert.equal('privateKey' in bip84, false);
});

test('derivation indexes are configurable (startIndex, count, account, change)', async () => {
  const { seedBytes } = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, '');
  const slice = deriveAddressesFromSeed(seedBytes, 'bip84', 2, 1, 5, 3);
  assert.equal(slice.length, 3);
  assert.deepEqual(
    slice.map((r) => r.path),
    ["m/84'/0'/2'/1/5", "m/84'/0'/2'/1/6", "m/84'/0'/2'/1/7"],
  );
  assert.deepEqual(
    slice.map((r) => r.index),
    [5, 6, 7],
  );
});

test('unicode NFKD normalization for both mnemonic and passphrase', async () => {
  // Composed NFC vs decomposed NFD passphrase produce identical BIP-39 seed & address
  const nfcPass = 'caf\u00e9  noir';
  const nfdPass = 'cafe\u0301  noir';
  assert.notEqual(nfcPass, nfdPass);
  assert.equal(normalizePassphrase(nfcPass), normalizePassphrase(nfdPass));

  // Internal double spacing in passphrase MUST be preserved
  const singleSpacePass = 'caf\u00e9 noir';
  assert.notEqual(normalizePassphrase(nfcPass), normalizePassphrase(singleSpacePass));

  const a = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, nfcPass);
  const b = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, nfdPass);
  const c = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, singleSpacePass);
  assert.equal(a.seedHex, b.seedHex);
  assert.notEqual(a.seedHex, c.seedHex);

  // Mnemonic NFKD + whitespace + case normalization
  const messyMnemonic = `  ${PUZZLE_CONSTANTS.sampleMnemonic.toUpperCase().replace(/ /g, '  ')}  `;
  const normalized = normalizeMnemonic(messyMnemonic);
  assert.equal(normalized, PUZZLE_CONSTANTS.sampleMnemonic);
  const d = await deriveSeedHexAndBytes(messyMnemonic, '');
  const e = await deriveSeedHexAndBytes(PUZZLE_CONSTANTS.sampleMnemonic, '');
  assert.equal(d.seedHex, e.seedHex);
});

test('multiword candidate generator: 2-word and 3-word combinations with exact spacing', () => {
  const twoWord = generateMultiwordCombinations({
    wordsText: 'alpha\nbeta\ngamma',
    minWords: 2,
    maxWords: 2,
    separator: ' ',
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(twoWord.uniqueWordCount, 3);
  assert.equal(twoWord.estimatedTotal, 6);
  assert.equal(twoWord.truncated, false);
  assert.deepEqual(twoWord.candidates, [
    'alpha beta',
    'alpha gamma',
    'beta alpha',
    'beta gamma',
    'gamma alpha',
    'gamma beta',
  ]);

  const threeWordDoubleSpace = generateMultiwordCombinations({
    wordsText: 'a\nb\nc',
    minWords: 3,
    maxWords: 3,
    separator: '  ',
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(threeWordDoubleSpace.candidates.length, 6);
  assert.equal(threeWordDoubleSpace.candidates[0], 'a  b  c');
  assert.ok(threeWordDoubleSpace.candidates.every((c) => c.includes('  ')));
});

test('multiword candidate generator: duplicate handling, reuse toggle, and candidate limit', () => {
  const deduped = generateMultiwordCombinations({
    wordsText: 'caf\u00e9\ncafe\u0301\ncat\ncat',
    minWords: 2,
    maxWords: 2,
    separator: '-',
    allowWordReuse: false,
    normalizeNFKD: true,
    maxResults: 100,
  });
  assert.equal(deduped.uniqueWordCount, 2);
  assert.equal(deduped.candidates.length, 2);
  assert.equal(new Set(deduped.candidates).size, 2);

  const capped = generateMultiwordCombinations({
    wordsText: 'one\ntwo\nthree\nfour',
    minWords: 2,
    maxWords: 3,
    separator: ' ',
    allowWordReuse: true,
    maxResults: 10,
  });
  assert.equal(capped.candidates.length, 10);
  assert.equal(capped.truncated, true);
  assert.equal(capped.estimatedTotal, 16 + 64);
});

test('exported Python runner script never exposes WIF or private keys', () => {
  const script = buildPythonRunnerScript({
    mnemonic: PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
    targets: [PUZZLE_CONSTANTS.targetAddress],
    standards: ['bip84'],
    account: 0,
    change: 0,
    startIndex: 2,
    addressCount: 4,
  });
  assert.equal(script.includes('ToWif'), false);
  assert.equal(script.includes('PrivateKey()'), false);
  assert.equal(script.includes('unicodedata.normalize("NFKD"'), true);
  assert.equal(script.includes('DEFAULT_START_INDEX = 2'), true);
});
