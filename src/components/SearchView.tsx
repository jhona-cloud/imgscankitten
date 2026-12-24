import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { ENCODING_LABELS, formatDuration, inspectMnemonic, STANDARD_META } from '../lib/crypto';
import { downloadTextFile } from '../lib/generators';
import type { AddressStandard, MatchResult, SearchSessionRecord } from '../lib/types';
import type {
  WorkerDoneResponse,
  WorkerErrorResponse,
  WorkerMatchResponse,
  WorkerPausedResponse,
  WorkerProgressResponse,
  WorkerRequestMessage,
} from '../workers/passphraseWorker';
import { CopyButton } from './CopyButton';

interface SearchViewProps {
  mnemonic: string;
  targetAddress: string;
  onTargetAddressChange: (value: string) => void;
  defaultStandard: AddressStandard;
  experimentalBech32: boolean;
  onExperimentalBech32Change: (value: boolean) => void;
  account: number;
  changeIndex: number;
  defaultStartIndex: number;
  candidateListText: string;
  onCandidateListTextChange: (value: string) => void;
  history: SearchSessionRecord[];
  onRecordHistory: (record: SearchSessionRecord) => void;
  onClearHistory: () => void;
  onOpenDerive: () => void;
  exactModeSignal?: number;
  autoStartSignal?: number;
}

type RunStatus = 'idle' | 'running' | 'paused' | 'matched' | 'completed' | 'stopped';

const BATCH_SIZE = 120;

export function SearchView({
  mnemonic,
  targetAddress,
  onTargetAddressChange,
  defaultStandard,
  experimentalBech32,
  onExperimentalBech32Change,
  account,
  changeIndex,
  defaultStartIndex,
  candidateListText,
  onCandidateListTextChange,
  history,
  onRecordHistory,
  onClearHistory,
  onOpenDerive,
  exactModeSignal = 0,
  autoStartSignal = 0,
}: SearchViewProps) {
  const maxThreads = useMemo(() => {
    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    return Math.max(1, Math.min(16, hw));
  }, []);

  const [workerCount, setWorkerCount] = useState(Math.min(4, maxThreads));
  const [selectedStandards, setSelectedStandards] = useState<AddressStandard[]>([defaultStandard]);
  const [searchAccount, setSearchAccount] = useState(account);
  const [searchChange, setSearchChange] = useState(changeIndex);
  const [searchStartIndex, setSearchStartIndex] = useState(defaultStartIndex);
  const [checkCount, setCheckCount] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [mutateLower, setMutateLower] = useState(true);
  const [mutateTitle, setMutateTitle] = useState(true);
  const [mutateUpper, setMutateUpper] = useState(false);
  const [mutateDigits, setMutateDigits] = useState(false);
  const [mutateBang, setMutateBang] = useState(false);
  const [includeEmpty, setIncludeEmpty] = useState(false);

  const [status, setStatus] = useState<RunStatus>('idle');
  const [testedCount, setTestedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recentSamples, setRecentSamples] = useState<string[]>([]);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [exactModeNotice, setExactModeNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledExactSignalRef = useRef(0);
  const handledAutoStartSignalRef = useRef(0);

  const workersRef = useRef<Worker[]>([]);
  const queueRef = useRef<string[]>([]);
  const queueCursorRef = useRef(0);
  const pendingRemaindersRef = useRef<string[][]>([]);
  const inFlightBatchesRef = useRef<Map<number, string[]>>(new Map());
  const batchCounterRef = useRef(0);
  const activeWorkersRef = useRef(0);
  const testedRef = useRef(0);
  const totalRef = useRef(0);
  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);
  const startTimeRef = useRef(0);
  const accumElapsedRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const runConfigRef = useRef<{
    mnemonic: string;
    targets: string[];
    standards: AddressStandard[];
    experimentalBech32: boolean;
    account: number;
    change: number;
    startIndex: number;
    addressCount: number;
  } | null>(null);

  const validation = useMemo(() => inspectMnemonic(mnemonic), [mnemonic]);

  const targetLines = useMemo(
    () =>
      targetAddress
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean),
    [targetAddress],
  );

  const preparedCandidates = useMemo(() => {
    // Preserve exact leading, trailing, and internal whitespace; strip only CR from CRLF.
    const rawLines = candidateListText
      .split(/\r?\n/)
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.length > 0);
    const out: string[] = [];
    const seenNFKD = new Set<string>();
    const addCandidate = (candidate: string) => {
      const key = candidate.normalize('NFKD');
      if (seenNFKD.has(key)) return;
      seenNFKD.add(key);
      out.push(candidate);
    };

    if (includeEmpty) addCandidate('');
    for (const line of rawLines) {
      addCandidate(line);
      const variants = [line];
      if (mutateLower) {
        const v = line.toLowerCase();
        addCandidate(v);
        variants.push(v);
      }
      if (mutateTitle && line.length > 0) {
        const v = line[0].toUpperCase() + line.slice(1).toLowerCase();
        addCandidate(v);
        variants.push(v);
      }
      if (mutateUpper) {
        const v = line.toUpperCase();
        addCandidate(v);
        variants.push(v);
      }
      if (mutateBang) {
        for (const base of new Set(variants)) {
          addCandidate(`${base}!`);
        }
      }
      if (mutateDigits) {
        for (const base of new Set(variants)) {
          for (let d = 0; d <= 9; d++) {
            addCandidate(`${base}${d}`);
          }
        }
      }
    }
    return out;
  }, [candidateListText, includeEmpty, mutateLower, mutateTitle, mutateUpper, mutateDigits, mutateBang]);

  const terminateAllWorkers = () => {
    for (const w of workersRef.current) {
      try {
        w.postMessage({ type: 'stop' });
        w.terminate();
      } catch {
        // Ignore already-terminated workers
      }
    }
    workersRef.current = [];
    activeWorkersRef.current = 0;
    inFlightBatchesRef.current.clear();
    pendingRemaindersRef.current = [];
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      terminateAllWorkers();
    };
  }, []);

  const recordRun = (runStatus: 'matched' | 'completed' | 'stopped', foundPass: string | null) => {
    const cfg = runConfigRef.current;
    if (!cfg) return;
    const words = cfg.mnemonic.split(' ');
    onRecordHistory({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      mnemonicPreview:
        words.length > 4 ? `${words.slice(0, 2).join(' ')} … ${words.slice(-2).join(' ')}` : cfg.mnemonic,
      targetAddresses: cfg.targets,
      standards: cfg.standards,
      experimentalBech32: cfg.experimentalBech32,
      tested: testedRef.current,
      total: totalRef.current,
      elapsedMs: accumElapsedRef.current + (pausedRef.current ? 0 : performance.now() - startTimeRef.current),
      foundPassphrase: foundPass,
      status: runStatus,
    });
  };

  const dispatchNextBatch = (worker: Worker) => {
    if (pausedRef.current || stoppedRef.current || !runConfigRef.current) return;
    let batch: string[];
    const remainder = pendingRemaindersRef.current.shift();
    if (remainder && remainder.length > 0) {
      batch = remainder;
    } else {
      const start = queueCursorRef.current;
      if (start >= queueRef.current.length) {
        activeWorkersRef.current = Math.max(0, activeWorkersRef.current - 1);
        if (
          activeWorkersRef.current === 0 &&
          pendingRemaindersRef.current.length === 0 &&
          inFlightBatchesRef.current.size === 0 &&
          !stoppedRef.current
        ) {
          const finalElapsed = accumElapsedRef.current + (performance.now() - startTimeRef.current);
          setElapsedMs(finalElapsed);
          setStatus('completed');
          recordRun('completed', null);
          terminateAllWorkers();
        }
        return;
      }
      const end = Math.min(start + BATCH_SIZE, queueRef.current.length);
      queueCursorRef.current = end;
      batch = queueRef.current.slice(start, end);
    }

    const batchId = ++batchCounterRef.current;
    inFlightBatchesRef.current.set(batchId, batch);
    const req: WorkerRequestMessage = {
      type: 'batch',
      batchId,
      mnemonic: runConfigRef.current.mnemonic,
      candidates: batch,
      targets: runConfigRef.current.targets,
      standards: runConfigRef.current.standards,
      experimentalBech32: runConfigRef.current.experimentalBech32,
      account: runConfigRef.current.account,
      change: runConfigRef.current.change,
      startIndex: runConfigRef.current.startIndex,
      addressCount: runConfigRef.current.addressCount,
    };
    worker.postMessage(req);
  };

  const handleStart = () => {
    setErrorMsg(null);
    if (!validation.isValid) {
      setErrorMsg('Go to "Start Here" first and upload your image (like kitten.jpeg).');
      return;
    }
    if (targetLines.length === 0) {
      setErrorMsg('Enter a target Bitcoin address.');
      return;
    }
    if (selectedStandards.length === 0) {
      setErrorMsg('Select at least one address format under Advanced settings.');
      return;
    }
    if (preparedCandidates.length === 0) {
      setErrorMsg('Add at least one passphrase guess or upload a .txt file.');
      return;
    }

    terminateAllWorkers();
    queueRef.current = preparedCandidates;
    queueCursorRef.current = 0;
    testedRef.current = 0;
    totalRef.current = preparedCandidates.length;
    accumElapsedRef.current = 0;
    pausedRef.current = false;
    stoppedRef.current = false;
    startTimeRef.current = performance.now();

    runConfigRef.current = {
      mnemonic: validation.normalized,
      targets: targetLines,
      standards: selectedStandards,
      experimentalBech32,
      account: Math.max(0, Math.floor(searchAccount)),
      change: searchChange === 1 ? 1 : 0,
      startIndex: Math.max(0, Math.floor(searchStartIndex)),
      addressCount: Math.max(1, Math.min(50, Math.floor(checkCount))),
    };

    setMatch(null);
    setRecentSamples([]);
    setTestedCount(0);
    setTotalCount(preparedCandidates.length);
    setElapsedMs(0);
    setStatus('running');

    const count = Math.min(workerCount, Math.max(1, Math.ceil(preparedCandidates.length / 4)));
    activeWorkersRef.current = count;

    timerRef.current = window.setInterval(() => {
      if (!pausedRef.current && !stoppedRef.current) {
        setElapsedMs(accumElapsedRef.current + (performance.now() - startTimeRef.current));
      }
    }, 150);

    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('../workers/passphraseWorker.ts', import.meta.url), {
        type: 'module',
      });

      worker.onmessage = (
        ev: MessageEvent<
          | WorkerProgressResponse
          | WorkerPausedResponse
          | WorkerMatchResponse
          | WorkerDoneResponse
          | WorkerErrorResponse
        >,
      ) => {
        if (stoppedRef.current) return;
        const data = ev.data;
        if (data.type === 'progress') {
          testedRef.current += data.testedInBatch;
          setTestedCount(testedRef.current);
          if (data.sample.length > 0) setRecentSamples(data.sample);
        } else if (data.type === 'paused') {
          const batch = inFlightBatchesRef.current.get(data.batchId);
          inFlightBatchesRef.current.delete(data.batchId);
          testedRef.current += data.testedInBatch;
          setTestedCount(testedRef.current);
          if (data.lastSample.length > 0) setRecentSamples(data.lastSample);
          if (batch && data.nextOffset < batch.length) {
            pendingRemaindersRef.current.push(batch.slice(data.nextOffset));
          }
          activeWorkersRef.current = Math.max(0, activeWorkersRef.current - 1);
        } else if (data.type === 'match') {
          inFlightBatchesRef.current.delete(data.batchId);
          stoppedRef.current = true;
          testedRef.current += data.testedInBatch;
          const finalElapsed = accumElapsedRef.current + (performance.now() - startTimeRef.current);
          setTestedCount(testedRef.current);
          setElapsedMs(finalElapsed);
          setMatch({
            passphrase: data.passphrase,
            standard: data.standard,
            purpose: data.purpose,
            encoding: data.encoding,
            experimentalBech32: data.experimentalBech32,
            path: data.path,
            address: data.address,
            publicKeyHex: data.publicKeyHex,
            testedCount: testedRef.current,
            elapsedMs: finalElapsed,
            foundAt: new Date().toISOString(),
          });
          setStatus('matched');
          recordRun('matched', data.passphrase);
          terminateAllWorkers();
        } else if (data.type === 'done') {
          inFlightBatchesRef.current.delete(data.batchId);
          testedRef.current += data.testedInBatch;
          setTestedCount(testedRef.current);
          if (data.lastSample.length > 0) setRecentSamples(data.lastSample);
          if (!pausedRef.current) {
            dispatchNextBatch(worker);
          } else {
            activeWorkersRef.current = Math.max(0, activeWorkersRef.current - 1);
          }
        } else if (data.type === 'error') {
          stoppedRef.current = true;
          setErrorMsg(data.message);
          setStatus('stopped');
          terminateAllWorkers();
        }
      };

      worker.onerror = (err) => {
        if (stoppedRef.current) return;
        stoppedRef.current = true;
        setErrorMsg(err.message || 'Worker error occurred.');
        setStatus('stopped');
        terminateAllWorkers();
      };

      workersRef.current.push(worker);
      dispatchNextBatch(worker);
    }
  };

  const handlePauseToggle = () => {
    if (status === 'running') {
      pausedRef.current = true;
      accumElapsedRef.current += performance.now() - startTimeRef.current;
      setElapsedMs(accumElapsedRef.current);
      setStatus('paused');
      // Promptly signal every active worker to halt after its current in-flight candidate.
      for (const w of workersRef.current) {
        try {
          w.postMessage({ type: 'pause' });
        } catch {
          // Ignore terminated worker
        }
      }
    } else if (status === 'paused') {
      pausedRef.current = false;
      startTimeRef.current = performance.now();
      setStatus('running');
      activeWorkersRef.current = workersRef.current.length;
      for (const w of workersRef.current) {
        dispatchNextBatch(w);
      }
    }
  };

  const handleStop = () => {
    if (status !== 'running' && status !== 'paused') return;
    stoppedRef.current = true;
    const finalElapsed =
      accumElapsedRef.current + (pausedRef.current ? 0 : performance.now() - startTimeRef.current);
    setElapsedMs(finalElapsed);
    setStatus('stopped');
    recordRun('stopped', null);
    terminateAllWorkers();
  };

  const toggleStandard = (std: AddressStandard) => {
    setSelectedStandards((prev) =>
      prev.includes(std) ? prev.filter((s) => s !== std) : [...prev, std],
    );
  };

  const handleUploadWordlist = async (file: File) => {
    try {
      const text = await file.text();
      onCandidateListTextChange(text);
      setExactModeNotice(false);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Unable to read the selected text file.');
    }
  };

  useEffect(() => {
    if (exactModeSignal > 0 && exactModeSignal !== handledExactSignalRef.current) {
      handledExactSignalRef.current = exactModeSignal;
      setMutateLower(false);
      setMutateTitle(false);
      setMutateUpper(false);
      setMutateBang(false);
      setMutateDigits(false);
      setIncludeEmpty(false);
      setExactModeNotice(true);
      setErrorMsg(null);
    }
  }, [exactModeSignal]);

  useEffect(() => {
    const exactModeSettled =
      exactModeSignal === 0 ||
      (handledExactSignalRef.current === exactModeSignal &&
        !mutateLower &&
        !mutateTitle &&
        !mutateUpper &&
        !mutateBang &&
        !mutateDigits &&
        !includeEmpty);
    if (
      autoStartSignal > 0 &&
      autoStartSignal !== handledAutoStartSignalRef.current &&
      exactModeSettled &&
      preparedCandidates.length > 0 &&
      status !== 'running' &&
      status !== 'paused'
    ) {
      handledAutoStartSignalRef.current = autoStartSignal;
      handleStart();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoStartSignal,
    exactModeSignal,
    mutateLower,
    mutateTitle,
    mutateUpper,
    mutateBang,
    mutateDigits,
    includeEmpty,
    preparedCandidates.length,
  ]);

  const progressPct = totalCount > 0 ? Math.min(100, (testedCount / totalCount) * 100) : 0;
  const speed = elapsedMs > 150 ? testedCount / (elapsedMs / 1000) : 0;
  const remaining = Math.max(0, totalCount - testedCount);
  const etaMs = speed > 0 ? (remaining / speed) * 1000 : Number.POSITIVE_INFINITY;
  const isActive = status === 'running' || status === 'paused';

  return (
    <div className="space-y-6 max-w-[920px]">
      {!validation.isValid ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
          <p className="text-sm text-amber-900">
            First upload your image on <strong>Start Here</strong> so this search knows which 24-word phrase to test.
          </p>
          <button
            type="button"
            onClick={onOpenDerive}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Go to Start Here
          </button>
        </div>
      ) : null}

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Enter passphrase guesses (one per line)
            </h2>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {preparedCandidates.length.toLocaleString()} guesses ready · indexes{' '}
              {searchStartIndex}–{searchStartIndex + checkCount - 1} ·{' '}
              <span className="font-mono text-slate-700">
                {targetLines[0] ? `${targetLines[0].slice(0, 12)}…` : 'target'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.lst,.dic,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadWordlist(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isActive}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Upload .txt file
            </button>
            <button
              type="button"
              disabled={preparedCandidates.length === 0}
              onClick={() =>
                downloadTextFile('search-candidates.txt', preparedCandidates.join('\n'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export .txt
            </button>
            <button
              type="button"
              disabled={isActive}
              onClick={() => {
                onCandidateListTextChange('');
                setExactModeNotice(false);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 px-2"
            >
              Clear list
            </button>
          </div>
        </div>

        {exactModeNotice ? (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-xs text-slate-700">
            Exact candidates loaded from the generator — case and affix mutations are turned off so exact strings
            and spacing are preserved verbatim.
          </div>
        ) : null}

        <textarea
          rows={7}
          disabled={isActive}
          value={candidateListText}
          onChange={(e) => onCandidateListTextChange(e.target.value)}
          placeholder="Type one passphrase guess per line…"
          spellCheck={false}
          className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none disabled:bg-slate-50"
        />

        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
          <span className="font-medium text-slate-500">Also try:</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={mutateLower}
              onChange={(e) => setMutateLower(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>lowercase</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={mutateTitle}
              onChange={(e) => setMutateTitle(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>Capitalized</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={mutateUpper}
              onChange={(e) => setMutateUpper(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>UPPERCASE</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={mutateBang}
              onChange={(e) => setMutateBang(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>With !</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={mutateDigits}
              onChange={(e) => setMutateDigits(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>With 0–9</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={isActive}
              checked={includeEmpty}
              onChange={(e) => setIncludeEmpty(e.target.checked)}
              className="accent-[#C2410C]"
            />
            <span>Blank</span>
          </label>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          {errorMsg ? (
            <div className="flex items-start gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              {!isActive ? (
                <button
                  type="button"
                  onClick={handleStart}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Start Search
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handlePauseToggle}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {status === 'paused' ? (
                      <>
                        <Play className="w-4 h-4" aria-hidden="true" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        Pause
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    Cancel
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Advanced settings
            </button>
          </div>

          {showAdvanced ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1.5">Target Address(es)</label>
                <textarea
                  rows={2}
                  disabled={isActive}
                  value={targetAddress}
                  onChange={(e) => onTargetAddressChange(e.target.value)}
                  spellCheck={false}
                  className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-2.5">
                <div>
                  <span className="block font-medium text-slate-600 mb-1.5">Derivation Purposes</span>
                  <div className="space-y-1">
                    {(['bip84', 'bip49', 'bip44'] as AddressStandard[]).map((std) => (
                      <label key={std} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isActive}
                          checked={selectedStandards.includes(std)}
                          onChange={() => toggleStandard(std)}
                          className="accent-[#C2410C]"
                        />
                        <span>
                          {experimentalBech32
                            ? `Purpose ${STANDARD_META[std].purpose}' → P2WPKH`
                            : `${STANDARD_META[std].shortLabel}${std === 'bip84' ? ' (Default)' : ''}`}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5 space-y-1">
                  <label className="inline-flex items-start gap-2 font-medium text-amber-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={isActive}
                      checked={experimentalBech32}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        onExperimentalBech32Change(enabled);
                        if (enabled) {
                          setSelectedStandards(['bip84', 'bip49', 'bip44']);
                        }
                      }}
                      className="mt-0.5 accent-[#C2410C]"
                    />
                    <span>Experimental: P2WPKH Bech32 on 44&apos;, 49&apos;, 84&apos;</span>
                  </label>
                  <p className="text-[11px] text-amber-900/90 pl-5 leading-snug">
                    Not conventional BIP-44/BIP-49 derivation; forces Bech32 encoding on alternative paths.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Account</label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      disabled={isActive}
                      value={searchAccount}
                      onChange={(e) => setSearchAccount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-8 px-2 font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Change</label>
                    <select
                      disabled={isActive}
                      value={searchChange}
                      onChange={(e) => setSearchChange(Number(e.target.value))}
                      className="w-full h-8 px-2 font-mono bg-white border border-slate-200 rounded-lg"
                    >
                      <option value={0}>0 (ext)</option>
                      <option value={1}>1 (int)</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-slate-600">CPU Threads</span>
                    <span className="font-mono tabular-nums">{workerCount}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={maxThreads}
                    disabled={isActive}
                    value={workerCount}
                    onChange={(e) => setWorkerCount(Number(e.target.value))}
                    className="w-full accent-[#C2410C]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Start index</label>
                    <input
                      type="number"
                      min={0}
                      max={99999}
                      disabled={isActive}
                      value={searchStartIndex}
                      onChange={(e) => setSearchStartIndex(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-8 px-2 font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Count</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      disabled={isActive}
                      value={checkCount}
                      onChange={(e) =>
                        setCheckCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                      }
                      className="w-full h-8 px-2 font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Live Progress */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div>
            <p className="text-xs text-slate-500">Total generated</p>
            <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
              {(isActive || testedCount > 0 ? totalCount : preparedCandidates.length).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Tested</p>
            <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
              {testedCount.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Remaining</p>
            <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
              {(isActive || testedCount > 0 ? remaining : preparedCandidates.length).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Speed</p>
            <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
              {speed > 0 ? speed.toFixed(1) : '0.0'}{' '}
              <span className="text-xs font-normal text-slate-500">/ sec</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Time elapsed</p>
            <p className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
              {formatDuration(elapsedMs)}
              {isActive && remaining > 0 ? (
                <span className="block text-[11px] font-normal text-slate-500 mt-0.5">
                  ETA {formatDuration(etaMs)}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              status === 'matched' ? 'bg-emerald-600' : 'bg-[#C2410C]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {status === 'completed' && !match ? (
          <p className="text-xs text-slate-600">
            Finished checking all {totalCount.toLocaleString()} guesses — none matched yet. Try different words or
            upload a larger list.
          </p>
        ) : recentSamples.length > 0 && status !== 'matched' ? (
          <p className="text-xs text-slate-500 truncate">
            Testing: <span className="font-mono text-slate-700">{recentSamples.join(' · ')}</span>
          </p>
        ) : null}

        {match ? (
          <div className="border-t border-emerald-200 pt-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span className="text-sm font-semibold">Found matching passphrase!</span>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-emerald-900 font-medium">Winning Passphrase</p>
                  <p className="font-mono text-base font-semibold text-slate-900 break-all mt-0.5">
                    {match.passphrase === '' ? '(blank)' : match.passphrase}
                  </p>
                </div>
                <CopyButton value={match.passphrase} label="Copy" />
              </div>
              <div className="border-t border-emerald-200/80 pt-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-emerald-900 font-medium">
                    Matched Address · Purpose {match.purpose}&apos; · {ENCODING_LABELS[match.encoding]} (
                    {match.path}){match.experimentalBech32 ? ' · Experimental' : ''}
                  </p>
                  <p className="font-mono text-xs text-slate-900 break-all mt-0.5">{match.address}</p>
                </div>
                <CopyButton value={match.address} label="Copy" />
              </div>
              <div className="border-t border-emerald-200/80 pt-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-emerald-900 font-medium">24-Word Mnemonic Phrase</p>
                  <p className="font-mono text-xs text-slate-900 break-words leading-relaxed mt-0.5">
                    {validation.normalized}
                  </p>
                </div>
                <CopyButton value={validation.normalized} label="Copy" />
              </div>
              <p className="text-[11px] text-emerald-900/80 border-t border-emerald-200/80 pt-2">
                Private keys and WIF values are never emitted from the worker, stored, or logged.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {history.length > 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Past Searches</h3>
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <tbody className="divide-y divide-slate-100">
                {history.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-2.5 pl-6 pr-3 text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(rec.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {rec.tested.toLocaleString()} / {rec.total.toLocaleString()} checked
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                      {rec.status === 'matched' ? (
                        <span className="font-semibold text-emerald-700">
                          Found: {rec.foundPassphrase === '' ? '(blank)' : rec.foundPassphrase}
                        </span>
                      ) : (
                        <span className="text-slate-500 capitalize">{rec.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
