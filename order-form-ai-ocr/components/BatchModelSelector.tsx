import { OCR_MODELS, type OcrModel } from "@/types/ocr";

type Props = {
  selectedModels: OcrModel[];
  onToggle: (model: OcrModel) => void;
};

export function BatchModelSelector({ selectedModels, onToggle }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-slate-700">比較モデル</p>
      <div className="flex flex-wrap gap-3">
        {OCR_MODELS.map((option) => {
          const checked = selectedModels.includes(option.value);
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                checked
                  ? "border-amber-700 bg-amber-50 text-amber-900"
                  : "border-slate-300 bg-white/80 text-slate-700"
              }`}
            >
              <input
                checked={checked}
                className="h-4 w-4 accent-amber-700"
                onChange={() => onToggle(option.value)}
                type="checkbox"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
