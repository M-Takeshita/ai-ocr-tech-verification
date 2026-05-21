"use client";

import { useRef, useState } from "react";
import { validateFile } from "@/lib/file";

type Props = {
  disabled?: boolean;
  fileNames?: string[];
  onFilesSelected: (files: File[]) => Promise<void>;
};

export function FileUpload({ disabled = false, fileNames = [], onFilesSelected }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function acceptFiles(files: File[]) {
    const invalidFile = files.find((file) => validateFile(file) !== null) || null;
    const validationError = invalidFile ? validateFile(invalidFile) : null;
    setError(validationError);

    if (files.length === 0 || validationError) {
      return;
    }

    await onFilesSelected(files);
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className={`rounded-[28px] border-2 border-dashed px-6 py-8 text-center transition ${
          dragActive
            ? "border-amber-700 bg-amber-50"
            : "border-slate-300 bg-white/70 hover:border-amber-600"
        }`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragActive(false);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDrop={async (event) => {
          event.preventDefault();
          setDragActive(false);
          await acceptFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <p className="text-base font-semibold text-slate-800">
          伝票ファイルをドラッグ&ドロップ
        </p>
        <p className="mt-2 text-sm text-slate-500">
          PDF / PNG / JPG / JPEG / WebP に対応、複数選択可
        </p>
        <button
          className="mt-5 rounded-full bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          ファイル選択
        </button>
        {fileNames.length > 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            選択中: {fileNames.length}件
          </p>
        ) : null}
      </div>
      <input
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        disabled={disabled}
        multiple
        onChange={async (event) => {
          await acceptFiles(Array.from(event.target.files || []));
        }}
        ref={inputRef}
        type="file"
      />
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
