import { OCR_MODELS, type OcrModel } from "@/types/ocr";

type Props = {
  model: OcrModel;
  onChange: (model: OcrModel) => void;
};

export function SingleModelSelector({ model, onChange }: Props) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
      モデル
      <select
        className="rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base outline-none transition focus:border-amber-600"
        onChange={(event) => onChange(event.target.value as OcrModel)}
        value={model}
      >
        {OCR_MODELS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
