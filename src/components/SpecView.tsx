import { useMemo } from 'react';
import { Download } from 'lucide-react';
import { buildPythonRunnerScript, downloadTextFile } from '../lib/generators';
import { inspectMnemonic } from '../lib/crypto';
import { PUZZLE_CONSTANTS, type AddressStandard } from '../lib/types';
import { CopyButton } from './CopyButton';

interface SpecViewProps {
  mnemonic: string;
  targetAddress: string;
  standard: AddressStandard;
  account: number;
  changeIndex: number;
  addressCount: number;
}

export function SpecView({
  mnemonic,
  targetAddress,
  standard,
  account,
  changeIndex,
  addressCount,
}: SpecViewProps) {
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
        mnemonic: validation.normalized || PUZZLE_CONSTANTS.sampleMnemonic,
        targets: targets.length > 0 ? targets : [PUZZLE_CONSTANTS.targetAddress],
        standards: [standard],
        account,
        change: changeIndex,
        addressCount: Math.max(1, addressCount),
      }),
    [validation.normalized, targets, standard, account, changeIndex, addressCount],
  );

  return (
    <div className="space-y-6 max-w-[920px]">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Two addresses — why they are different</h2>
        <dl className="divide-y divide-slate-100 text-sm">
          <div className="py-3 first:pt-0">
            <dt className="text-xs text-slate-500">1. kitten.jpeg with NO passphrase (verification only)</dt>
            <dd className="mt-1 flex items-center justify-between gap-3">
              <span className="font-mono text-xs sm:text-sm text-slate-900 break-all">
                {PUZZLE_CONSTANTS.noPassphraseAddress}
              </span>
              <CopyButton value={PUZZLE_CONSTANTS.noPassphraseAddress} label="Copy" />
            </dd>
          </div>
          <div className="py-3 last:pb-0">
            <dt className="text-xs text-slate-500">
              2. kitten.jpeg + SECRET passphrase (the 0.01 BTC puzzle prize)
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
              <strong>Search Passphrases</strong> to test hundreds or thousands of guesses automatically.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-semibold text-[#C2410C] mt-0.5 shrink-0">03.</span>
            <span>
              For huge wordlists, download the Python script below to run much faster on your own computer.
            </span>
          </li>
        </ol>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Download Python Script (Optional)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              For testing large <span className="font-mono">.txt</span> wordlists on your own PC.
            </p>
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
