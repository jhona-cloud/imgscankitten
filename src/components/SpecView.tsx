import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, ShieldCheck } from 'lucide-react';
import { buildPythonRunnerScript, downloadTextFile } from '../lib/generators';
import { inspectMnemonic, runKittenCalibration } from '../lib/crypto';
import { PUZZLE_CONSTANTS, type AddressStandard, type CalibrationResult } from '../lib/types';
import { CopyButton } from './CopyButton';

interface SpecViewProps {
  mnemonic: string;
  targetAddress: string;
  standard: AddressStandard;
  experimentalBech32: boolean;
  onExperimentalBech32Change: (value: boolean) => void;
  account: number;
  changeIndex: number;
  startIndex: number;
  addressCount: number;
}

export function SpecView({
  mnemonic,
  targetAddress,
  standard,
  experimentalBech32,
  onExperimentalBech32Change,
  account,
  changeIndex,
  startIndex,
  addressCount,
}: SpecViewProps) {
  const [calibration, setCalibration] = useState<CalibrationResult | null>(null);
  const [isCalibrating, setIsCalibrating] = useState(false);

  const validation = useMemo(() => inspectMnemonic(mnemonic), [mnemonic]);
  const targets = useMemo(
    () =>
      targetAddress
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean),
    [targetAddress],
  );

  const pythonScript = useMemo(
    () =>
      buildPythonRunnerScript({
        mnemonic: validation.normalized || PUZZLE_CONSTANTS.kittenCalibrationMnemonic,
        targets: targets.length > 0 ? targets : [PUZZLE_CONSTANTS.targetAddress],
        standards: experimentalBech32 ? ['bip84', 'bip49', 'bip44'] : [standard],
        experimentalBech32,
        account,
        change: changeIndex,
        startIndex,
        addressCount: Math.max(1, addressCount),
      }),
    [validation.normalized, targets, standard, experimentalBech32, account, changeIndex, startIndex, addressCount],
  );

  const handleRunCalibration = async () => {
    setIsCalibrating(true);
    try {
      const res = await runKittenCalibration();
      setCalibration(res);
    } finally {
      setIsCalibrating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-[920px]">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">BIP-39 / BIP-32 / BIP-84 Calibration Check</h2>
            <p className="text-xs text-slate-500 mt-1">
              Independently verifies derivation and NFKD normalization using the known kitten mnemonic and an empty
              passphrase on <span className="font-mono text-slate-700">m/84&apos;/0&apos;/0&apos;/0/0</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={isCalibrating}
            onClick={() => void handleRunCalibration()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            {isCalibrating ? 'Running…' : 'Run Calibration Test'}
          </button>
        </div>

        {calibration ? (
          <div
            className={`border rounded-lg p-4 space-y-2 text-xs ${
              calibration.passed
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {calibration.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
              )}
              <span>
                {calibration.passed
                  ? 'Calibration passed — derived address matches expected vector.'
                  : 'Calibration mismatch — derived address does not match expected vector.'}
              </span>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
              <div>
                <dt className="text-slate-500 font-sans">Expected ({calibration.path})</dt>
                <dd className="text-slate-900 break-all">{calibration.expectedAddress}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-sans">Derived ({calibration.path})</dt>
                <dd className="text-slate-900 break-all">{calibration.derivedAddress}</dd>
              </div>
            </dl>
            <p className="text-[11px] text-slate-600">
              NFKD normalization verified: mnemonic ({calibration.mnemonicNormalizedNFKD ? 'yes' : 'no'}) · passphrase (
              {calibration.passphraseNormalizedNFKD ? 'yes' : 'no'})
            </p>
          </div>
        ) : null}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Two addresses — why they are different</h2>
        <dl className="divide-y divide-slate-100 text-sm">
          <div className="py-3 first:pt-0">
            <dt className="text-xs text-slate-500">1. kitten.jpeg with NO passphrase (calibration address)</dt>
            <dd className="mt-1 flex items-center justify-between gap-3">
              <span className="font-mono text-xs sm:text-sm text-slate-900 break-all">
                {PUZZLE_CONSTANTS.noPassphraseAddress}
              </span>
              <CopyButton value={PUZZLE_CONSTANTS.noPassphraseAddress} label="Copy" />
            </dd>
          </div>
          <div className="py-3 last:pb-0">
            <dt className="text-xs text-slate-500">
              2. kitten.jpeg + SECRET passphrase (the 0.01 BTC puzzle prize — unsolved)
            </dt>
            <dd className="mt-1 flex items-center justify-between gap-3">
              <span className="font-mono text-xs sm:text-sm font-semibold text-[#C2410C] break-all">
                {PUZZLE_CONSTANTS.targetAddress}
              </span>
              <CopyButton value={PUZZLE_CONSTANTS.targetAddress} label="Copy" />
            </dd>
          </div>
        </dl>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">How to use this tool in 3 steps</h2>
        <ol className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <li className="flex gap-3">
            <span className="font-mono text-xs font-semibold text-[#C2410C] mt-0.5 shrink-0">01.</span>
            <span>
              Go to <strong>Start Here</strong> and upload the original unmodified{' '}
              <span className="font-mono text-xs text-slate-900">kitten.jpeg</span>. The tool will confirm it gives{' '}
              <span className="font-mono text-xs text-slate-900">bc1q57euh…ce82a</span> when the passphrase is blank.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-semibold text-[#C2410C] mt-0.5 shrink-0">02.</span>
            <span>
              Type a single guess in the passphrase box to check immediately—or click{' '}
              <strong>Search Passphrases</strong> to test wordlists automatically with BIP-84 as the primary format.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-semibold text-[#C2410C] mt-0.5 shrink-0">03.</span>
            <span>
              Use <strong>Wordlist Maker</strong> for controlled two-word and three-word combinations, or download the
              Python script below for local runs. Private keys and WIF strings are never printed or exposed.
            </span>
          </li>
        </ol>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 flex-wrap">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900">Download Python Script (Optional)</h2>
            <p className="text-xs text-slate-500">
              For testing large <span className="font-mono">.txt</span> wordlists on your own PC (never prints WIF or
              private keys).
            </p>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={experimentalBech32}
                onChange={(e) => onExperimentalBech32Change(e.target.checked)}
                className="accent-[#C2410C]"
              />
              <span>
                Experimental: include alternative HD paths (44&apos;, 49&apos;, 84&apos;) encoded as P2WPKH Bech32
                (not conventional BIP-44/49)
              </span>
            </label>
          </div>
          <div className="flex items-center gap-3">
            <CopyButton value={pythonScript} label="Copy" />
            <button
              type="button"
              onClick={() => downloadTextFile('bip39_search.py', pythonScript, 'text/x-python;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download .py
            </button>
          </div>
        </div>
        <pre className="p-5 text-[11px] leading-relaxed font-mono text-slate-700 bg-slate-50/70 overflow-x-auto max-h-[320px]">
          <code>{pythonScript}</code>
        </pre>
      </section>
    </div>
  );
}
