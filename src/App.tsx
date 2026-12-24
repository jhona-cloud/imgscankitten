import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { DeriveView } from './components/DeriveView';
import { SearchView } from './components/SearchView';
import { SpecView } from './components/SpecView';
import { WordlistBuilderView } from './components/WordlistBuilderView';
import { runKittenCalibration } from './lib/crypto';
import {
  PUZZLE_CONSTANTS,
  type AddressStandard,
  type AppTab,
  type CalibrationResult,
  type FileDigestResult,
  type SearchSessionRecord,
} from './lib/types';

const STORAGE_KEYS = {
  mnemonic: 'bitimage_wb_mnemonic_v1',
  target: 'bitimage_wb_target_v1',
  wordlist: 'bitimage_wb_wordlist_v1',
  history: 'bitimage_wb_history_v1',
};

const DEFAULT_CANDIDATES = `kitten
Kitten
kitty
cat
cats
bitcoin
bitimage
satoshi
coreyphillips`;

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'derive', label: 'Start Here' },
  { id: 'search', label: 'Search Passphrases' },
  { id: 'wordlist', label: 'Wordlist Maker' },
  { id: 'spec', label: 'How It Works' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('derive');
  const [mnemonic, setMnemonic] = useState<string>(() => loadStorage(STORAGE_KEYS.mnemonic, ''));
  const [targetAddress, setTargetAddress] = useState<string>(() =>
    loadStorage(STORAGE_KEYS.target, PUZZLE_CONSTANTS.targetAddress),
  );
  const [standard, setStandard] = useState<AddressStandard>(PUZZLE_CONSTANTS.defaultStandard);
  const [experimentalBech32, setExperimentalBech32] = useState(false);
  const [account, setAccount] = useState(0);
  const [changeIndex, setChangeIndex] = useState(0);
  const [startIndex, setStartIndex] = useState(0);
  const [addressCount, setAddressCount] = useState(5);
  const [fileDigest, setFileDigest] = useState<FileDigestResult | null>(null);
  const [candidateListText, setCandidateListText] = useState<string>(() =>
    loadStorage(STORAGE_KEYS.wordlist, DEFAULT_CANDIDATES),
  );
  const [history, setHistory] = useState<SearchSessionRecord[]>(() =>
    loadStorage(STORAGE_KEYS.history, []),
  );
  const [calibration, setCalibration] = useState<CalibrationResult | null>(null);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [exactModeSignal, setExactModeSignal] = useState(0);
  const [autoStartSignal, setAutoStartSignal] = useState(0);

  const executeCalibration = useCallback(async () => {
    setIsCalibrating(true);
    try {
      const result = await runKittenCalibration();
      setCalibration(result);
    } catch {
      setCalibration({
        passed: false,
        path: PUZZLE_CONSTANTS.defaultPath,
        expectedAddress: PUZZLE_CONSTANTS.noPassphraseAddress,
        derivedAddress: '',
        mnemonicNormalizedNFKD: false,
        passphraseNormalizedNFKD: false,
      });
    } finally {
      setIsCalibrating(false);
    }
  }, []);

  useEffect(() => {
    void executeCalibration();
  }, [executeCalibration]);

  useEffect(() => {
    saveStorage(STORAGE_KEYS.mnemonic, mnemonic);
  }, [mnemonic]);

  useEffect(() => {
    saveStorage(STORAGE_KEYS.target, targetAddress);
  }, [targetAddress]);

  useEffect(() => {
    saveStorage(STORAGE_KEYS.wordlist, candidateListText);
  }, [candidateListText]);

  useEffect(() => {
    saveStorage(STORAGE_KEYS.history, history.slice(0, 30));
  }, [history]);

  const handleClearAndReset = () => {
    setFileDigest(null);
    setMnemonic('');
    setTargetAddress(PUZZLE_CONSTANTS.targetAddress);
    setStandard(PUZZLE_CONSTANTS.defaultStandard);
    setExperimentalBech32(false);
    setAccount(0);
    setChangeIndex(0);
    setStartIndex(0);
    setAddressCount(5);
    setCandidateListText(DEFAULT_CANDIDATES);
    setActiveTab('derive');
    try {
      localStorage.removeItem(STORAGE_KEYS.mnemonic);
    } catch {
      // Ignore storage errors
    }
  };

  const handleRecordHistory = (record: SearchSessionRecord) => {
    setHistory((prev) => [record, ...prev].slice(0, 30));
  };

  const handleClearHistory = () => {
    setHistory([]);
  };

  const handleSendToSearch = (
    candidates: string[],
    options?: { exactMode?: boolean; autoStart?: boolean },
  ) => {
    setCandidateListText(candidates.join('\n'));
    if (options?.exactMode) {
      setExactModeSignal((n) => n + 1);
    }
    if (options?.autoStart) {
      setAutoStartSignal((n) => n + 1);
    }
    setActiveTab('search');
  };

  const shortTarget =
    targetAddress.trim().length > 22
      ? `${targetAddress.trim().slice(0, 10)}…${targetAddress.trim().slice(-6)}`
      : targetAddress.trim() || 'No target set';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Clean 3-zone single-row top bar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('derive')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Bitimage Workbench
          </button>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#C2410C] text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleClearAndReset}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear &amp; Reset
          </button>
        </div>

        {/* Mobile single-row scrollable tab strip */}
        <nav
          aria-label="Mobile sections"
          className="md:hidden border-t border-slate-100 px-4 flex items-center gap-5 overflow-x-auto h-11 text-xs font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#C2410C] text-slate-900'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main workspace */}
      <main className="flex-1 max-w-[1160px] w-full mx-auto px-6 py-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            {activeTab === 'derive' && 'Upload Your Image & Test a Passphrase'}
            {activeTab === 'search' && 'Search a List of Passphrases'}
            {activeTab === 'wordlist' && 'Create a Passphrase List'}
            {activeTab === 'spec' && 'How the Kitten Puzzle Works'}
          </h1>
          <p className="text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>Prize target</span>
            <span className="font-mono text-xs text-slate-800 tabular-nums">{shortTarget}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Everything runs privately in your browser</span>
          </p>
        </div>

        {/* Always-visible automatic BIP-39 / BIP-32 / BIP-84 calibration check */}
        <section
          aria-label="Kitten calibration status"
          className={`rounded-xl border px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
            calibration === null
              ? 'bg-white border-slate-200 text-slate-700'
              : calibration.passed
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 font-semibold">
              {calibration === null ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500 shrink-0" aria-hidden="true" />
              ) : calibration.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
              )}
              <span>
                {calibration === null
                  ? 'Running BIP-84 kitten calibration check…'
                  : calibration.passed
                    ? `Calibration Passed (${calibration.path})`
                    : `Calibration Failed (${calibration.path})`}
              </span>
            </div>
            {calibration ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-700">
                <span>
                  Expected:{' '}
                  <span className="text-slate-900 break-all">{calibration.expectedAddress}</span>
                </span>
                <span>
                  Derived:{' '}
                  <span className="text-slate-900 break-all">{calibration.derivedAddress || '—'}</span>
                </span>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            disabled={isCalibrating}
            onClick={() => void executeCalibration()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCalibrating ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isCalibrating ? 'Checking…' : 'Run Calibration'}
          </button>
        </section>

        {activeTab === 'derive' ? (
          <DeriveView
            mnemonic={mnemonic}
            onMnemonicChange={setMnemonic}
            targetAddress={targetAddress}
            onTargetAddressChange={setTargetAddress}
            standard={standard}
            onStandardChange={setStandard}
            experimentalBech32={experimentalBech32}
            onExperimentalBech32Change={setExperimentalBech32}
            account={account}
            onAccountChange={setAccount}
            changeIndex={changeIndex}
            onChangeIndexChange={setChangeIndex}
            startIndex={startIndex}
            onStartIndexChange={setStartIndex}
            addressCount={addressCount}
            onAddressCountChange={setAddressCount}
            fileDigest={fileDigest}
            onFileDigestChange={setFileDigest}
            onJumpToSearch={() => setActiveTab('search')}
          />
        ) : null}

        {activeTab === 'search' ? (
          <SearchView
            mnemonic={mnemonic}
            targetAddress={targetAddress}
            onTargetAddressChange={setTargetAddress}
            defaultStandard={standard}
            experimentalBech32={experimentalBech32}
            onExperimentalBech32Change={setExperimentalBech32}
            account={account}
            changeIndex={changeIndex}
            defaultStartIndex={startIndex}
            candidateListText={candidateListText}
            onCandidateListTextChange={setCandidateListText}
            history={history}
            onRecordHistory={handleRecordHistory}
            onClearHistory={handleClearHistory}
            onOpenDerive={() => setActiveTab('derive')}
            exactModeSignal={exactModeSignal}
            autoStartSignal={autoStartSignal}
          />
        ) : null}

        {activeTab === 'wordlist' ? <WordlistBuilderView onSendToSearch={handleSendToSearch} /> : null}

        {activeTab === 'spec' ? (
          <SpecView
            mnemonic={mnemonic}
            targetAddress={targetAddress}
            standard={standard}
            experimentalBech32={experimentalBech32}
            onExperimentalBech32Change={setExperimentalBech32}
            account={account}
            changeIndex={changeIndex}
            startIndex={startIndex}
            addressCount={addressCount}
          />
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1160px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>Bitimage Workbench</span>
          <span>All files, phrases, and passphrases stay inside your browser.</span>
        </div>
      </footer>
    </div>
  );
}
