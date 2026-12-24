import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entropyToMnemonic } from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js';
import { hexToBytes } from '@noble/hashes/utils.js';
import {
  deriveAddressesFromSeed,
  deriveSeedHexAndBytes,
  encodePubkeyAddress,
  getEffectiveEncoding,
  getStandardEncoding,
  normalizeMnemonic,
  normalizePassphrase,
  runKittenCalibration,
} from '../crypto.ts';
import {
  buildPythonRunnerScript,
  formatThreeWordCandidate,
  generateMultiwordCombinations,
  generateThematicThreeWordCombinations,
  THEMATIC_JOIN_STYLES,
  THEMATIC_VOCABULARY,
} from '../generators.ts';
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

test('case 1: runKittenCalibration is wired to automatic startup check and button in App UI', async () => {
  const { readFileSync } = await import('node:fs');
  const appSource = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8');
  assert.equal(appSource.includes('runKittenCalibration()'), true);
  assert.equal(appSource.includes('calibration.expectedAddress'), true);
  assert.equal(appSource.includes('calibration.derivedAddress'), true);
  assert.equal(appSource.includes('Calibration Passed'), true);
  assert.equal(appSource.includes('Calibration Failed'), true);
  assert.equal(appSource.includes('Run Calibration'), true);
});

test('case 2: generateMultiwordCombinations and generateWordlist report truncation accurately at exact limit', async () => {
  const { generateWordlist } = await import('../generators.ts');

  // Exact limit (6 candidates, maxResults 6) MUST NOT report truncated
  const exact = generateMultiwordCombinations({
    wordsText: 'alpha\nbeta\ngamma',
    minWords: 2,
    maxWords: 2,
    separator: ' ',
    allowWordReuse: false,
    maxResults: 6,
  });
  assert.equal(exact.candidates.length, 6);
  assert.equal(exact.estimatedTotal, 6);
  assert.equal(exact.truncated, false);

  // Over limit by 1 (6 candidates, maxResults 5) MUST report truncated
  const over = generateMultiwordCombinations({
    wordsText: 'alpha\nbeta\ngamma',
    minWords: 2,
    maxWords: 2,
    separator: ' ',
    allowWordReuse: false,
    maxResults: 5,
  });
  assert.equal(over.candidates.length, 5);
  assert.equal(over.estimatedTotal, 6);
  assert.equal(over.truncated, true);

  // Duplicate inputs collapsing to exact limit MUST NOT report truncated
  const dedupExact = generateMultiwordCombinations({
    wordsText: 'cat\ncat\ndog',
    minWords: 2,
    maxWords: 2,
    separator: '-',
    allowWordReuse: false,
    maxResults: 2,
  });
  assert.equal(dedupExact.candidates.length, 2);
  assert.equal(dedupExact.truncated, false);

  // generateWordlist exact limit check (2 words * 1 prefix * 1 suffix * 1 num = 2)
  const wlExact = generateWordlist({
    baseWordsText: 'one\ntwo',
    prefixesText: '',
    suffixesText: '',
    separator: '',
    cases: { original: true, lower: false, title: false, upper: false, leet: false },
    useNumericRange: false,
    rangeStart: 0,
    rangeEnd: 0,
    zeroPad: false,
    maxResults: 2,
  });
  assert.equal(wlExact.candidates.length, 2);
  assert.equal(wlExact.truncated, false);
});

test('case 3: preserve intentional leading, trailing, and internal whitespace in source candidate tokens', async () => {
  const { generateWordlist } = await import('../generators.ts');

  const multi = generateMultiwordCombinations({
    wordsText: ' kitten\ncat \na  b',
    minWords: 2,
    maxWords: 2,
    separator: '|',
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(multi.uniqueWordCount, 3);
  assert.equal(multi.candidates.includes(' kitten|cat '), true);
  assert.equal(multi.candidates.includes('cat | kitten'), true);
  assert.equal(multi.candidates.includes(' kitten|a  b'), true);

  // Distinct whitespace-padded tokens must NOT collapse into the same word
  const distinct = generateMultiwordCombinations({
    wordsText: 'cat\n cat\ncat ',
    minWords: 2,
    maxWords: 2,
    separator: '-',
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(distinct.uniqueWordCount, 3);
  assert.equal(distinct.candidates.length, 6);

  // Affix wordlist preserves intentional whitespace on base, prefix, and suffix
  const wl = generateWordlist({
    baseWordsText: ' cat ',
    prefixesText: 'my ',
    suffixesText: ' !',
    separator: '',
    cases: { original: true, lower: false, title: false, upper: false, leet: false },
    useNumericRange: false,
    rangeStart: 0,
    rangeEnd: 0,
    zeroPad: false,
    maxResults: 100,
  });
  assert.equal(wl.candidates.includes('my  cat  !'), true);
});

test('case 4: worker batch pauses promptly mid-batch and resumes without skipping or duplicating candidates', async () => {
  const { runInterruptibleBatch } = await import('../workerPause.ts');

  const allCandidates = Array.from({ length: 12 }, (_, i) => `cand-${i}`);
  const visited: string[] = [];
  const control = { paused: false, stopped: false };

  const firstPass = await runInterruptibleBatch(
    allCandidates,
    control,
    async (candidate, offset) => {
      await Promise.resolve();
      visited.push(candidate);
      if (offset === 2) {
        // Simulate pause arriving while candidate index 2 is in flight
        control.paused = true;
      }
      return false;
    },
    undefined,
    10,
  );

  // Must halt immediately after offset 2 (processed only 3 of 12 candidates)
  assert.equal(firstPass.status, 'paused');
  assert.equal(firstPass.nextOffset, 3);
  assert.equal(firstPass.testedCount, 3);
  assert.deepEqual(visited, ['cand-0', 'cand-1', 'cand-2']);

  // Resume with exact unchecked slice
  control.paused = false;
  const remainder = allCandidates.slice(firstPass.nextOffset);
  const secondPass = await runInterruptibleBatch(
    remainder,
    control,
    async (candidate) => {
      await Promise.resolve();
      visited.push(candidate);
      return false;
    },
    undefined,
    10,
  );

  assert.equal(secondPass.status, 'done');
  assert.equal(secondPass.testedCount, 9);
  assert.deepEqual(visited, allCandidates);
  assert.equal(new Set(visited).size, allCandidates.length);
});

test('experimental mode: separates derivation purpose (44, 49, 84) from P2WPKH Bech32 address encoding', async () => {
  // Default conventional encodings remain unchanged
  assert.equal(getStandardEncoding('bip84'), 'p2wpkh');
  assert.equal(getStandardEncoding('bip49'), 'p2sh-p2wpkh');
  assert.equal(getStandardEncoding('bip44'), 'p2pkh');
  assert.equal(getEffectiveEncoding('bip84', false), 'p2wpkh');
  assert.equal(getEffectiveEncoding('bip49', false), 'p2sh-p2wpkh');
  assert.equal(getEffectiveEncoding('bip44', false), 'p2pkh');

  // Experimental mode forces P2WPKH Bech32 for every purpose
  assert.equal(getEffectiveEncoding('bip84', true), 'p2wpkh');
  assert.equal(getEffectiveEncoding('bip49', true), 'p2wpkh');
  assert.equal(getEffectiveEncoding('bip44', true), 'p2wpkh');

  const { seedBytes } = await deriveSeedHexAndBytes(
    PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
    '',
  );

  const conventional84 = deriveAddressesFromSeed(seedBytes, 'bip84', 0, 0, 0, 1)[0];
  const conventional49 = deriveAddressesFromSeed(seedBytes, 'bip49', 0, 0, 0, 1)[0];
  const conventional44 = deriveAddressesFromSeed(seedBytes, 'bip44', 0, 0, 0, 1)[0];

  assert.equal(conventional84.address, PUZZLE_CONSTANTS.noPassphraseAddress);
  assert.equal(conventional84.purpose, 84);
  assert.equal(conventional84.encoding, 'p2wpkh');
  assert.equal(conventional49.purpose, 49);
  assert.equal(conventional49.encoding, 'p2sh-p2wpkh');
  assert.ok(conventional49.address.startsWith('3'));
  assert.equal(conventional44.purpose, 44);
  assert.equal(conventional44.encoding, 'p2pkh');
  assert.ok(conventional44.address.startsWith('1'));

  const exp84 = deriveAddressesFromSeed(seedBytes, 'bip84', 0, 0, 0, 1, undefined, 'p2wpkh')[0];
  const exp49 = deriveAddressesFromSeed(seedBytes, 'bip49', 0, 0, 0, 1, undefined, 'p2wpkh')[0];
  const exp44 = deriveAddressesFromSeed(seedBytes, 'bip44', 0, 0, 0, 1, undefined, 'p2wpkh')[0];

  // Derivation paths are exact and distinct per purpose
  assert.equal(exp84.path, "m/84'/0'/0'/0/0");
  assert.equal(exp49.path, "m/49'/0'/0'/0/0");
  assert.equal(exp44.path, "m/44'/0'/0'/0/0");

  // All experimental modes emit Bech32 P2WPKH addresses from each purpose's derived pubkey
  for (const row of [exp84, exp49, exp44]) {
    assert.equal(row.encoding, 'p2wpkh');
    assert.ok(row.address.startsWith('bc1q'), `Expected bc1q prefix for ${row.path}, got ${row.address}`);
    assert.equal(row.address, encodePubkeyAddress(hexToBytes(row.publicKeyHex), 'p2wpkh'));
    assert.equal('wif' in row, false);
    assert.equal('privateKey' in row, false);
  }

  // Experimental purpose 84' matches standard BIP-84 calibration identically
  assert.equal(exp84.address, conventional84.address);
  // Experimental 44'/49' differ from conventional 1.../3... addresses and from each other
  assert.notEqual(exp49.address, conventional49.address);
  assert.notEqual(exp44.address, conventional44.address);
  assert.notEqual(exp49.address, exp84.address);
  assert.notEqual(exp44.address, exp84.address);
  assert.notEqual(exp49.address, exp44.address);
  // Same derived compressed public key for each purpose regardless of output encoding
  assert.equal(exp49.publicKeyHex, conventional49.publicKeyHex);
  assert.equal(exp44.publicKeyHex, conventional44.publicKeyHex);

  // Account, change, startIndex, and count remain configurable in experimental mode
  const slice = deriveAddressesFromSeed(seedBytes, 'bip44', 1, 1, 3, 2, undefined, 'p2wpkh');
  assert.deepEqual(
    slice.map((r) => r.path),
    ["m/44'/0'/1'/1/3", "m/44'/0'/1'/1/4"],
  );
  assert.ok(slice.every((r) => r.encoding === 'p2wpkh' && r.address.startsWith('bc1q')));
});

test('experimental mode: target comparison uses P2WPKH Bech32 uniformly across purposes 44, 49, and 84', async () => {
  const { seedBytes } = await deriveSeedHexAndBytes(
    PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
    '',
  );

  for (const standard of ['bip84', 'bip49', 'bip44'] as const) {
    const expRow = deriveAddressesFromSeed(seedBytes, standard, 0, 0, 0, 1, undefined, 'p2wpkh')[0];
    const targetSet = new Set([expRow.address]);

    const expMatched = deriveAddressesFromSeed(seedBytes, standard, 0, 0, 0, 1, targetSet, 'p2wpkh')[0];
    const convMatched = deriveAddressesFromSeed(seedBytes, standard, 0, 0, 0, 1, targetSet)[0];

    assert.equal(expMatched.isMatch, true, `Expected experimental ${standard} to match its bc1q target`);
    if (standard === 'bip84') {
      assert.equal(convMatched.isMatch, true);
    } else {
      assert.equal(convMatched.isMatch, false, `Conventional ${standard} must not match a bc1q target`);
    }
  }
});

test('experimental mode: generated Python runner and browser worker match decoupled P2WPKH behavior', async () => {
  const { readFileSync } = await import('node:fs');

  // Python runner with experimentalBech32 enabled
  const expScript = buildPythonRunnerScript({
    mnemonic: PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
    targets: [PUZZLE_CONSTANTS.targetAddress],
    standards: ['bip84', 'bip49', 'bip44'],
    account: 0,
    change: 0,
    startIndex: 2,
    addressCount: 4,
    experimentalBech32: true,
  });
  assert.equal(expScript.includes('EXPERIMENTAL_BECH32_ONLY = True'), true);
  assert.equal(expScript.includes('Bip32Slip10Secp256k1'), true);
  assert.equal(expScript.includes('P2WPKHAddrEncoder.EncodeKey(pubkey_bytes, hrp="bc")'), true);
  assert.equal(expScript.includes('--experimental-bech32'), true);
  assert.equal(expScript.includes('NOT conventional BIP-44/BIP-49'), true);
  assert.equal(expScript.includes('unicodedata.normalize("NFKD"'), true);
  assert.equal(expScript.includes('DEFAULT_START_INDEX = 2'), true);
  assert.equal(expScript.includes('ToWif'), false);
  assert.equal(expScript.includes('PrivateKey()'), false);

  // Python runner default mode preserves conventional encoding map and disables experimental flag
  const defaultScript = buildPythonRunnerScript({
    mnemonic: PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
    targets: [PUZZLE_CONSTANTS.targetAddress],
    standards: ['bip84'],
    account: 0,
    change: 0,
    startIndex: 0,
    addressCount: 1,
    experimentalBech32: false,
  });
  assert.equal(defaultScript.includes('EXPERIMENTAL_BECH32_ONLY = False'), true);
  assert.equal(defaultScript.includes('DEFAULT_ENCODING_MAP'), true);
  assert.equal(defaultScript.includes('ToWif'), false);
  assert.equal(defaultScript.includes('PrivateKey()'), false);

  // Browser worker uses identical decoupled encoding logic without private keys/WIF
  const workerSource = readFileSync(new URL('../../workers/passphraseWorker.ts', import.meta.url), 'utf8');
  assert.equal(workerSource.includes('experimentalBech32'), true);
  assert.equal(workerSource.includes('encodePubkeyAddress'), true);
  assert.equal(workerSource.includes('DEFAULT_ENCODING_MAP'), true);
  assert.equal(/privateKeyToWif|ToWif|PrivateKey\(|\bwif\b/i.test(workerSource), false);
});

test('thematic generator: curated 35-word vocabulary is exact and unique', () => {
  const expected = [
    'kitten',
    'kittens',
    'kitty',
    'cat',
    'cats',
    'bitcoin',
    'bitimage',
    'corey',
    'phillips',
    'andreas',
    'antonopoulos',
    'pixabay',
    'mallander',
    'photo',
    'photos',
    'image',
    'picture',
    'lawn',
    'litter',
    'grass',
    'base64',
    'sha256',
    'hash',
    'entropy',
    'mnemonic',
    'bip39',
    'bip32',
    'bip84',
    'passphrase',
    'wallet',
    'address',
    'steganography',
    'private',
    'key',
    'viability',
  ];
  assert.equal(THEMATIC_VOCABULARY.length, 35);
  assert.equal(new Set(THEMATIC_VOCABULARY).size, 35);
  assert.deepEqual([...THEMATIC_VOCABULARY], expected);
});

test('thematic generator: all six joining styles produce exact formatting', () => {
  const triple: readonly [string, string, string] = ['bitcoin', 'kitten', 'photo'];
  assert.equal(THEMATIC_JOIN_STYLES.length, 6);
  assert.equal(formatThreeWordCandidate(triple, 'space'), 'bitcoin kitten photo');
  assert.equal(formatThreeWordCandidate(triple, 'none'), 'bitcoinkittenphoto');
  assert.equal(formatThreeWordCandidate(triple, 'underscore'), 'bitcoin_kitten_photo');
  assert.equal(formatThreeWordCandidate(triple, 'hyphen'), 'bitcoin-kitten-photo');
  assert.equal(formatThreeWordCandidate(triple, 'camelCase'), 'bitcoinKittenPhoto');
  assert.equal(formatThreeWordCandidate(triple, 'PascalCase'), 'BitcoinKittenPhoto');
});

test('thematic generator: ordered three-word combinations, reverse ordering, and accurate limits', () => {
  const result = generateThematicThreeWordCombinations({
    wordsText: 'bitcoin\nkitten\nphoto',
    styles: ['space', 'none', 'underscore', 'hyphen', 'camelCase', 'PascalCase'],
    includeReversed: false,
    allowWordReuse: false,
    maxResults: 36,
  });

  // 3 words -> 3 * 2 * 1 = 6 ordered triples * 6 styles = 36 unique candidates
  assert.equal(result.uniqueWordCount, 3);
  assert.equal(result.tripleCount, 6);
  assert.equal(result.estimatedTotal, 36);
  assert.equal(result.candidates.length, 36);
  assert.equal(result.truncated, false);
  assert.equal(new Set(result.candidates).size, 36);

  // Verify exact expected strings appear
  for (const expected of [
    'bitcoin kitten photo',
    'bitcoinkittenphoto',
    'bitcoin_kitten_photo',
    'bitcoin-kitten-photo',
    'bitcoinKittenPhoto',
    'BitcoinKittenPhoto',
    'photo kitten bitcoin',
    'PhotoKittenBitcoin',
  ]) {
    assert.equal(result.candidates.includes(expected), true, `Missing ${expected}`);
  }

  // With reverse ordering enabled and a tight cap (12), reversed pair must appear right next to forward
  const reversedEarly = generateThematicThreeWordCombinations({
    wordsText: 'bitcoin\nkitten\nphoto',
    styles: ['space', 'none', 'underscore', 'hyphen', 'camelCase', 'PascalCase'],
    includeReversed: true,
    allowWordReuse: false,
    maxResults: 12,
  });
  assert.equal(reversedEarly.truncated, true);
  assert.equal(reversedEarly.candidates.length, 12);
  assert.equal(reversedEarly.candidates[0], 'bitcoin kitten photo');
  assert.equal(reversedEarly.candidates[1], 'photo kitten bitcoin');
  assert.equal(reversedEarly.candidates[8], 'bitcoinKittenPhoto');
  assert.equal(reversedEarly.candidates[9], 'photoKittenBitcoin');
  assert.equal(reversedEarly.candidates[10], 'BitcoinKittenPhoto');
  assert.equal(reversedEarly.candidates[11], 'PhotoKittenBitcoin');

  // Verify curated 35-word triple count matches 35 * 34 * 33 = 39,270
  const curatedCapped = generateThematicThreeWordCombinations({
    wordsText: THEMATIC_VOCABULARY.join('\n'),
    styles: ['space'],
    includeReversed: false,
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(curatedCapped.uniqueWordCount, 35);
  assert.equal(curatedCapped.tripleCount, 39270);
  assert.equal(curatedCapped.estimatedTotal, 39270);
  assert.equal(curatedCapped.truncated, true);
  assert.equal(curatedCapped.candidates.length, 100);
});

test('thematic generator: duplicate removal and Unicode NFKD normalization', () => {
  const result = generateThematicThreeWordCombinations({
    wordsText: 'caf\u00e9\ncafe\u0301\nkitten\nkitten\nphoto',
    styles: ['space', 'hyphen'],
    includeReversed: true,
    allowWordReuse: false,
    normalizeNFKD: true,
    maxResults: 100,
  });
  assert.equal(result.uniqueWordCount, 3);
  assert.equal(result.candidates.length, 12);
  assert.equal(new Set(result.candidates).size, 12);
  assert.ok(result.duplicatesRemoved > 0);
  assert.ok(result.candidates.every((c) => c === c.normalize('NFKD')));
  assert.equal(result.candidates.includes('cafe\u0301 kitten photo'), true);
});

test('thematic generator: preserves meaningful leading, trailing, and internal whitespace across all styles', () => {
  const result = generateThematicThreeWordCombinations({
    wordsText: ' bitcoin\nkitten \na  b',
    styles: ['space', 'none', 'underscore', 'hyphen', 'camelCase', 'PascalCase'],
    includeReversed: false,
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(result.candidates.includes(' bitcoin kitten  a  b'), true);
  assert.equal(result.candidates.includes(' bitcoinkitten a  b'), true);
  assert.equal(result.candidates.includes(' bitcoin_kitten _a  b'), true);
  assert.equal(result.candidates.includes(' bitcoin-kitten -a  b'), true);
  assert.equal(result.candidates.includes(' bitcoinKitten A  b'), true);
  assert.equal(result.candidates.includes(' BitcoinKitten A  b'), true);
});

test('thematic generator: pause/resume over generated candidates skips and repeats zero items', async () => {
  const { runInterruptibleBatch } = await import('../workerPause.ts');

  const generated = generateThematicThreeWordCombinations({
    wordsText: 'bitcoin\nkitten\nphoto',
    styles: ['space', 'camelCase', 'PascalCase'],
    includeReversed: true,
    allowWordReuse: false,
    maxResults: 100,
  });
  assert.equal(generated.candidates.length, 18);

  const visited: string[] = [];
  const control = { paused: false, stopped: false };

  const pass1 = await runInterruptibleBatch(
    generated.candidates,
    control,
    async (candidate, offset) => {
      await Promise.resolve();
      visited.push(candidate);
      if (offset === 5) control.paused = true;
      return false;
    },
    undefined,
    5,
  );
  assert.equal(pass1.status, 'paused');
  assert.equal(pass1.nextOffset, 6);
  assert.equal(pass1.testedCount, 6);

  control.paused = false;
  const pass2 = await runInterruptibleBatch(
    generated.candidates.slice(pass1.nextOffset),
    control,
    async (candidate) => {
      await Promise.resolve();
      visited.push(candidate);
      return false;
    },
    undefined,
    5,
  );
  assert.equal(pass2.status, 'done');
  assert.equal(pass2.testedCount, 12);
  assert.deepEqual(visited, generated.candidates);
  assert.equal(new Set(visited).size, generated.candidates.length);
});

test('thematic generator UI: exposes TXT export, truncation warning, exact counts, and keeps defaults safe', async () => {
  const { readFileSync } = await import('node:fs');
  const builderSource = readFileSync(new URL('../../components/WordlistBuilderView.tsx', import.meta.url), 'utf8');
  const searchSource = readFileSync(new URL('../../components/SearchView.tsx', import.meta.url), 'utf8');

  assert.equal(builderSource.includes('Three-Word Thematic Passphrase Generator'), true);
  assert.equal(builderSource.includes('three-word-thematic-wordlist.txt'), true);
  assert.equal(builderSource.includes('Candidate-generation limit reached'), true);
  assert.equal(builderSource.includes('exactMode: true'), true);
  assert.equal(searchSource.includes('Total generated'), true);
  assert.equal(searchSource.includes('Tested'), true);
  assert.equal(searchSource.includes('Remaining'), true);
  assert.equal(searchSource.includes("candidate.normalize('NFKD')"), true);
  assert.equal(searchSource.includes('Cancel'), true);
});


