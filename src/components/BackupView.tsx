import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Cloud, Download, FileJson, Upload, X } from 'lucide-react';
import { storage } from '../db/storage';
import { getPendingRecords } from '../db/syncMeta';

interface Props {
  onImported: () => Promise<void>;
}

interface PendingImport {
  fileName: string;
  text: string;
}

export function BackupView({ onImported }: Props) {
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    void getPendingRecords().then((res) => {
      if (!active) return;
      setPendingSyncCount(
        res.venues.length + res.opponents.length + res.workouts.length + res.games.length,
      );
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (text: string, error = false) => {
    setMsg(text);
    setIsError(error);
  };

  const doExport = async () => {
    try {
      const json = await storage.exportJson();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `squash-log-2027-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('백업 JSON 파일을 내보냈어요.');
    } catch {
      showToast('내보내기에 실패했습니다.', true);
    }
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setImportMode('merge');
      setPendingImport({ fileName: file.name, text });
      setMsg('');
    } catch {
      showToast('파일을 읽지 못했습니다.', true);
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    const { text } = pendingImport;
    const mode = importMode;
    setPendingImport(null);
    try {
      const n = await storage.importJson(text, mode);
      await onImported();
      showToast(`${mode === 'replace' ? '덮어쓰기' : '병합'} 완료 (${n}건 반영)`);
    } catch (err) {
      showToast(`불러오기 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`, true);
    }
  };

  return (
    <section className="view" aria-label="백업">
      <div className="panel">
        <div className="card-head">
          <FileJson size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">JSON 백업 / 복원</h3>
        </div>
        <p className="hint">모든 구장·상대·운동·게임 기록을 JSON 파일로 저장하거나 불러옵니다.</p>
        <button type="button" className="btn btn-primary block" onClick={doExport}>
          <Download size={18} aria-hidden="true" />
          전체 데이터 JSON 내보내기
        </button>

        <label className="btn btn-ghost block file-btn">
          <Upload size={18} aria-hidden="true" />
          JSON 파일 불러오기
          <input type="file" accept="application/json,.json" onChange={handleFileSelect} hidden />
        </label>
        <p className="hint">파일을 선택하면 병합 또는 덮어쓰기를 고르는 확인 창이 열립니다.</p>

        {msg && (
          <p className={`toast ${isError ? 'err' : ''}`} role="status">
            {msg}
          </p>
        )}
      </div>

      <div className="panel">
        <div className="card-head">
          <Cloud size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">클라우드 동기화 (준비 중)</h3>
          <span className="count-pill">대기 {pendingSyncCount}건</span>
        </div>
        <p className="hint">
          추후 기기 간 동기화를 연결하기 위한 메타데이터 헬퍼(<code>src/db/syncMeta.ts</code>) 뼈대가 준비되어 있습니다.
        </p>
      </div>

      {pendingImport && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <h4 id="import-modal-title" className="panel-title">
                백업 불러오기 방식 선택
              </h4>
              <button
                type="button"
                className="icon-btn small"
                aria-label="모달 닫기"
                onClick={() => setPendingImport(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="hint modal-file">선택 파일: {pendingImport.fileName}</p>

            <div className="mode-options" role="radiogroup" aria-label="불러오기 방식">
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'merge'}
                className={`mode-card ${importMode === 'merge' ? 'on' : ''}`}
                onClick={() => setImportMode('merge')}
              >
                <strong>병합</strong>
                <span>기존 기록을 유지하고 최신 수정 시각(updatedAt) 기준으로 합칩니다.</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'replace'}
                className={`mode-card danger ${importMode === 'replace' ? 'on' : ''}`}
                onClick={() => setImportMode('replace')}
              >
                <strong>덮어쓰기</strong>
                <span>현재 저장된 모든 데이터를 지우고 백업 파일 내용으로 교체합니다.</span>
              </button>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPendingImport(null)}
              >
                취소
              </button>
              <button
                type="button"
                className={`btn ${importMode === 'replace' ? 'btn-danger' : 'btn-primary'}`}
                onClick={confirmImport}
              >
                {importMode === 'replace' ? '덮어쓰기 실행' : '병합 실행'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
