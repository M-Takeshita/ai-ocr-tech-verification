import type { OcrMode } from "@/types/ocr";

type Props = {
  mode: OcrMode;
  onChange: (mode: OcrMode) => void;
};

export function ModeSelector({ mode, onChange }: Props) {
  return (
    <div className="flex flex-wrap gap-3">
      {[
        { label: "個別比較", value: "single" as const },
        { label: "一括比較", value: "batch" as const }
      ].map((option) => {
        const active = mode === option.value;
        return (
          <button
            key={option.value}
            className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
              active
                ? "border-amber-700 bg-amber-700 text-white"
                : "border-slate-300 bg-white/80 text-slate-700 hover:border-amber-600 hover:text-amber-700"
            }`}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
