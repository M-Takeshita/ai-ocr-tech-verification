type Props = {
  confidence: number;
};

export function ConfidenceBadge({ confidence }: Props) {
  const tone =
    confidence >= 85
      ? "bg-emerald-100 text-emerald-800"
      : confidence >= 70
        ? "bg-amber-100 text-amber-800"
        : "bg-rose-100 text-rose-800";

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${tone}`}>
      推定信頼度: {confidence}%
    </span>
  );
}
