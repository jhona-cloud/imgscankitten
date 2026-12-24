import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileImage,
  Upload,
  X,
} from 'lucide-react';
import {
  deriveAddressesFromSeed,
  deriveSeedHexAndBytes,
  ENCODING_LABELS,
  formatBytes,
  generateRandomMnemonic,
  getEffectiveEncoding,
  inspectMnemonic,
  processFileToMnemonic,
  STANDARD_META,
} from '../lib/crypto';
import {
  PUZZLE_CONSTANTS,
  type AddressStandard,
  type DerivedAddress,
  type EntropyBits,
  type FileDigestResult,
  type FileEncodingMode,
} from '../lib/types';
import { CopyButton } from './CopyButton';

interface DeriveViewProps {
  mnemonic: string;
  onMnemonicChange: (value: string) => void;
  targetAddress: string;
  onTargetAddressChange: (value: string) => void;
  standard: AddressStandard;
  onStandardChange: (value: AddressStandard) => void;
  experimentalBech32: boolean;
  onExperimentalBech32Change: (value: boolean) => void;
  account: number;
  onAccountChange: (value: number) => void;
  changeIndex: number;
  onChangeIndexChange: (value: number) => void;
  startIndex: number;
  onStartIndexChange: (value: number) => void;
  addressCount: number;
  onAddressCountChange: (value: number) => void;
  fileDigest: FileDigestResult | null;
  onFileDigestChange: (digest: FileDigestResult | null) => void;
  onJumpToSearch: () => void;
}

export function DeriveView({
  mnemonic,
  onMnemonicChange,
  targetAddress,
  onTargetAddressChange,
  standard,
  onStandardChange,
  experimentalBech32,
  onExperimentalBech32Change,
  account,
  onAccountChange,
  changeIndex,
  onChangeIndexChange,
  startIndex,
  onStartIndexChange,
  addressCount,
  onAddressCountChange,
  fileDigest,
  onFileDigestChange,
  onJumpToSearch,
}: DeriveViewProps) {
  const [sourceMode, setSourceMode] = useState<'file' | 'mnemonic'>('file');
  const [encodingMode, setEncodingMode] = useState<FileEncodingMode>(
    fileDigest?.encodingMode ?? 'base64Payload',
  );
  const [entropyBits, setEntropyBits] = useState<EntropyBits>(fileDigest?.entropyBits ?? 256);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isHashing, setIsHashing] = useState(false);
  const [showFileAdvanced, setShowFileAdvanced] = useState(false);
  const [showMoreAddresses, setShowMoreAddresses] = useState(false);

  const lastFileRef = useRef<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [seedHex, setSeedHex] = useState<string>('');
  const [addresses, setAddresses] = useState<DerivedAddress[]>([]);
  const [baseAddressNoPass, setBaseAddressNoPass] = useState<string>('');
  const [isDeriving, setIsDeriving] = useState(false);

  const validation = useMemo(() => inspectMnemonic(mnemonic), [mnemonic]);

  const handleProcessFile = async (file: File, mode: FileEncodingMode, bits: EntropyBits) => {
    setFileError(null);
    setIsHashing(true);
    lastFileRef.current = file;
    try {
      const digest = await processFileToMnemonic(file, mode, bits);
      onFileDigestChange(digest);
      onMnemonicChange(digest.mnemonic);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to read this file.');
    } finally {
      setIsHashing(false);
    }
  };

  useEffect(() => {
    if (lastFileRef.current && sourceMode === 'file') {
      void handleProcessFile(lastFileRef.current, encodingMode, entropyBits);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encodingMode, entropyBits]);

  // Compute the blank-passphrase address so we can automatically verify kitten.jpeg
  useEffect(() => {
    let cancelled = false;
    if (!validation.isValid) {
      setBaseAddressNoPass('');
      return;
    }
    deriveSeedHexAndBytes(validation.normalized, '').then(({ seedBytes }) => {
      if (cancelled) return;
      const first = deriveAddressesFromSeed(seedBytes, 'bip84', 0, 0, 0, 1)[0];
      setBaseAddressNoPass(first?.address ?? '');
    });
    return () => {
      cancelled = true;
    };
  }, [validation.isValid, validation.normalized]);

  // Compute derived public addresses for the active passphrase
  useEffect(() => {
    let cancelled = false;
    if (!validation.isValid) {
      setSeedHex('');
      setAddresses([]);
      return;
    }

    setIsDeriving(true);
    const trimmedTarget = targetAddress.trim().toLowerCase();
    const targetSet = trimmedTarget ? new Set([trimmedTarget]) : undefined;

    deriveSeedHexAndBytes(validation.normalized, passphrase)
      .then(({ seedBytes, seedHex: computedHex }) => {
        if (cancelled) return;
        setSeedHex(computedHex);
        const encodingOverride = experimentalBech32 ? 'p2wpkh' : undefined;
        const derived = deriveAddressesFromSeed(
          seedBytes,
          standard,
          account,
          changeIndex,
          startIndex,
          Math.max(1, Math.min(20, addressCount)),
          targetSet,
          encodingOverride,
        );
        setAddresses(derived);
      })
      .finally(() => {
        if (!cancelled) setIsDeriving(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    validation.isValid,
    validation.normalized,
    passphrase,
    standard,
    experimentalBech32,
    account,
    changeIndex,
    startIndex,
    addressCount,
    targetAddress,
  ]);

  const primaryAddress = addresses[0];
  const isVerifiedKittenImage =
    baseAddressNoPass.toLowerCase() === PUZZLE_CONSTANTS.noPassphraseAddress.toLowerCase();
  const matchesPrize =
    primaryAddress &&
    primaryAddress.address.toLowerCase() === PUZZLE_CONSTANTS.targetAddress.toLowerCase();
  const matchesCustomTarget = addresses.some((a) => a.isMatch);

  return (
    <div className="space-y-6 max-w-[920px]">
      {/* Step 1: Upload Image or Paste Phrase */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Upload your image (or enter a 24-word phrase)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Drop the original <span className="font-mono text-slate-700">kitten.jpeg</span> to verify it automatically.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'file'}
              onClick={() => setSourceMode('file')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sourceMode === 'file'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Image File
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'mnemonic'}
              onClick={() => setSourceMode('mnemonic')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sourceMode === 'mnemonic'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              24-Word Phrase
            </button>
          </div>
        </div>

        {sourceMode === 'file' ? (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleProcessFile(dropped, encodingMode, entropyBits);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl px-6 py-8 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#C2410C] bg-[#FFF7ED]'
                  : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleProcessFile(chosen, encodingMode, entropyBits);
                  e.target.value = '';
                }}
              />
              <Upload className="w-6 h-6 mx-auto text-slate-400 mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                {isHashing ? 'Reading image…' : 'Click to choose kitten.jpeg or drop it here'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Stays on your device · Nothing is uploaded online</p>
            </div>

            {fileError ? (
              <div className="flex items-start gap-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fileError}</span>
              </div>
            ) : null}

            {fileDigest ? (
              <div className="flex items-start gap-4 border-t border-slate-100 pt-4">
                {fileDigest.imagePreviewUrl ? (
                  <img
                    src={fileDigest.imagePreviewUrl}
                    alt={fileDigest.fileName}
                    className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                    <FileImage className="w-6 h-6 text-slate-400" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{fileDigest.fileName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatBytes(fileDigest.fileSize)} · 24-word phrase created
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFileDigestChange(null);
                        onMnemonicChange('');
                        lastFileRef.current = null;
                      }}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>

                  {isVerifiedKittenImage ? (
                    <div className="flex items-start gap-2 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Exact match for the puzzle&apos;s <span className="font-mono">kitten.jpeg</span>! Its
                        blank-passphrase address is{' '}
                        <span className="font-mono">{PUZZLE_CONSTANTS.noPassphraseAddress}</span>.
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-600 leading-relaxed">
                      Loaded your file. Its blank-passphrase address is{' '}
                      <span className="font-mono text-slate-900">{baseAddressNoPass}</span>. (For the official
                      puzzle, the unmodified <span className="font-mono">kitten.jpeg</span> produces{' '}
                      <span className="font-mono">{PUZZLE_CONSTANTS.noPassphraseAddress.slice(0, 12)}…</span>.)
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setShowFileAdvanced((s) => !s)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
            >
              {showFileAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Advanced file options
            </button>

            {showFileAdvanced ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Hash Input Mode</label>
                  <select
                    value={encodingMode}
                    onChange={(e) => setEncodingMode(e.target.value as FileEncodingMode)}
                    className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  >
                    <option value="base64Payload">Base64 Only (Bitimage Exact — default)</option>
                    <option value="dataUri">Full Data URI (with header)</option>
                    <option value="rawBytes">Raw File Bytes</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Phrase Length</label>
                  <select
                    value={entropyBits}
                    onChange={(e) => setEntropyBits(Number(e.target.value) as EntropyBits)}
                    className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  >
                    <option value={256}>24 words (standard)</option>
                    <option value={128}>12 words</option>
                  </select>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              rows={3}
              value={mnemonic}
              onChange={(e) => {
                onMnemonicChange(e.target.value);
                onFileDigestChange(null);
              }}
              placeholder="Paste a 12 or 24-word English BIP-39 phrase here…"
              spellCheck={false}
              className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-4 flex-wrap">
              {validation.isValid ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Valid {validation.wordCount}-word phrase (NFKD normalized)
                </span>
              ) : (
                <span className="text-xs text-slate-500">{validation.error}</span>
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onMnemonicChange(generateRandomMnemonic(256));
                    onFileDigestChange(null);
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Random example
                </button>
                {mnemonic ? <CopyButton value={validation.normalized || mnemonic} label="Copy" /> : null}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Guess a Single Passphrase */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">2. Try a secret passphrase</h2>
          <p className="text-xs text-slate-500 mt-1">
            Leave it blank to verify the base image address, or type a guess to test against{' '}
            <span className="font-mono text-slate-700">{PUZZLE_CONSTANTS.targetAddress.slice(0, 12)}…</span> (BIP-84
            primary).
          </p>
        </div>

        <div className="relative max-w-md">
          <input
            type={showPassphrase ? 'text' : 'password'}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Type a passphrase guess (optional)"
            autoComplete="off"
            spellCheck={false}
            disabled={!validation.isValid}
            className="w-full h-11 pl-4 pr-11 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-[#C2410C] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
          />
          <button
            type="button"
            onClick={() => setShowPassphrase((s) => !s)}
            aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {!validation.isValid ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            Complete Step 1 first by uploading your image or pasting a valid phrase.
          </p>
        ) : isDeriving && !primaryAddress ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">Calculating address…</p>
        ) : primaryAddress ? (
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-xs text-slate-500">
                  Resulting {STANDARD_META[standard].shortLabel} path ·{' '}
                  {ENCODING_LABELS[getEffectiveEncoding(standard, experimentalBech32)]} (
                  {passphrase === '' ? 'blank passphrase' : 'with your guess'})
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <p className="font-mono text-sm sm:text-base font-semibold text-slate-900 break-all">
                    {primaryAddress.address}
                  </p>
                  <CopyButton value={primaryAddress.address} title="Copy address" />
                </div>
              </div>
            </div>

            {matchesPrize || matchesCustomTarget ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>
                    {matchesPrize
                      ? 'Match found! This passphrase reproduces the 0.01 BTC prize address.'
                      : 'Match found! Your target address was reproduced.'}
                  </span>
                </div>
                {(() => {
                  const matchedRow = addresses.find((a) => a.isMatch) ?? primaryAddress;
                  return (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-emerald-900 font-medium">Matching Passphrase</p>
                          <p className="font-mono text-sm font-semibold text-slate-900 break-all mt-0.5">
                            {passphrase === '' ? '(blank)' : passphrase}
                          </p>
                        </div>
                        <CopyButton value={passphrase} label="Copy" />
                      </div>
                      <div className="border-t border-emerald-200/80 pt-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-emerald-900 font-medium">
                            Derived Address · {STANDARD_META[matchedRow.standard].shortLabel} ({matchedRow.path})
                          </p>
                          <p className="font-mono text-xs text-slate-900 break-all mt-0.5">
                            {matchedRow.address}
                          </p>
                        </div>
                        <CopyButton value={matchedRow.address} label="Copy" />
                      </div>
                      <div className="border-t border-emerald-200/80 pt-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-emerald-900 font-medium">24-Word Mnemonic Phrase</p>
                          <p className="font-mono text-xs text-slate-900 break-words leading-relaxed mt-0.5">
                            {validation.normalized}
                          </p>
                        </div>
                        <CopyButton value={validation.normalized} label="Copy" />
                      </div>
                      <p className="text-[11px] text-emerald-900/80 border-t border-emerald-200/80 pt-2">
                        For safety, private keys and WIF strings are never displayed, stored, or logged by this tool.
                      </p>
                    </div>
                  );
                })()}
              </div>
            ) : passphrase === '' && isVerifiedKittenImage ? (
              <p className="text-xs text-slate-600">
                This matches the public no-passphrase wallet. Now type a guess above—or move to Step 3 to test many
                guesses automatically.
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Not a match for <span className="font-mono">{targetAddress.trim()}</span> yet.
              </p>
            )}
          </div>
        ) : null}
      </section>

      {/* Step 3: Call to Action to Test a Whole List */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">3. Test many passphrases automatically</h2>
          <p className="text-xs text-slate-500 mt-1">
            Paste a list of words or upload a <span className="font-mono">.txt</span> dictionary and let the tool
            check them all for you.
          </p>
        </div>
        <button
          type="button"
          onClick={onJumpToSearch}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Search Passphrases
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </section>

      {/* Collapsible Advanced Details */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMoreAddresses((s) => !s)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <span className="text-sm font-medium text-slate-700">
            Advanced details (more public addresses &amp; derivation path)
          </span>
          {showMoreAddresses ? (
            <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
          )}
        </button>

        {showMoreAddresses ? (
          <div className="border-t border-slate-200 p-6 space-y-5">
            {validation.isValid ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">24-word recovery phrase (NFKD)</span>
                  <CopyButton value={validation.normalized} label="Copy phrase" />
                </div>
                <p className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                  {validation.normalized}
                </p>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Target address</label>
                <input
                  type="text"
                  value={targetAddress}
                  onChange={(e) => onTargetAddressChange(e.target.value)}
                  spellCheck={false}
                  className="w-full h-9 px-3 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Format</label>
                  <select
                    value={standard}
                    onChange={(e) => onStandardChange(e.target.value as AddressStandard)}
                    className="w-full h-9 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  >
                    <option value="bip84">BIP-84 (Default)</option>
                    <option value="bip49">Purpose 49&apos;</option>
                    <option value="bip44">Purpose 44&apos;</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Start #</label>
                  <input
                    type="number"
                    min={0}
                    value={startIndex}
                    onChange={(e) => onStartIndexChange(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Count</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={addressCount}
                    onChange={(e) =>
                      onAddressCountChange(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                    }
                    className="w-full h-9 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5 space-y-1.5 text-xs">
              <label className="inline-flex items-start gap-2 font-medium text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={experimentalBech32}
                  onChange={(e) => onExperimentalBech32Change(e.target.checked)}
                  className="mt-0.5 accent-[#C2410C]"
                />
                <span>
                  Experimental: encode alternative HD paths (44&apos;, 49&apos;, 84&apos;) as P2WPKH Bech32
                  (bc1q…)
                </span>
              </label>
              <p className="text-[11px] text-amber-900/90 pl-5 leading-relaxed">
                Not conventional BIP-44/BIP-49 derivation. Tests alternative derivation purposes using the
                target&apos;s P2WPKH Bech32 script format.
              </p>
            </div>

            {seedHex ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-600">Master Seed (Hex · 64 bytes)</span>
                  <CopyButton value={seedHex} label="Copy" />
                </div>
                <p className="font-mono text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all tabular-nums">
                  {seedHex}
                </p>
              </div>
            ) : null}

            {addresses.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                      <th className="py-2 pl-4 pr-3 whitespace-nowrap">
                        Path ({STANDARD_META[standard].shortLabel})
                      </th>
                      <th className="py-2 px-3 whitespace-nowrap">Address</th>
                      <th className="py-2 pl-3 pr-4 whitespace-nowrap">Compressed Public Key</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {addresses.map((row) => (
                      <tr key={row.path} className={row.isMatch ? 'bg-emerald-50/60' : ''}>
                        <td className="py-2.5 pl-4 pr-3 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                          {row.path}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-900 break-all">{row.address}</span>
                            <CopyButton value={row.address} />
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-600 tabular-nums">
                              {row.publicKeyHex.slice(0, 12)}…{row.publicKeyHex.slice(-8)}
                            </span>
                            <CopyButton value={row.publicKeyHex} title="Copy public key" />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="block text-slate-500 mb-1">Account index</label>
                <input
                  type="number"
                  min={0}
                  value={account}
                  onChange={(e) => onAccountChange(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 h-8 px-2 font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Change chain</label>
                <select
                  value={changeIndex}
                  onChange={(e) => onChangeIndexChange(Number(e.target.value))}
                  className="h-8 px-2 font-mono bg-white border border-slate-200 rounded-md"
                >
                  <option value={0}>0 (receiving)</option>
                  <option value={1}>1 (change)</option>
                </select>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
