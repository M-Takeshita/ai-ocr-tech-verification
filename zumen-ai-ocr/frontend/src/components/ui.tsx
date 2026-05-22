import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
};

export function Button({ className = "", variant = "primary", ...props }: ButtonProps) {
  const variants = {
    primary: "bg-accent text-white hover:opacity-90",
    secondary: "bg-white text-ink border border-line hover:border-accent",
    ghost: "bg-transparent text-ink hover:bg-white/70",
  };
  return (
    <button
      className={`rounded-full px-4 py-2 text-sm font-medium transition ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={`rounded-[28px] border border-line/80 bg-white/90 p-6 shadow-panel ${className}`}>{children}</div>;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-accent" {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-accent" {...props} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-accent" {...props} />;
}

export function SectionTitle({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-[0.24em] text-accent">{eyebrow}</div>
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <p className="max-w-2xl text-sm leading-6 text-slate-600">{body}</p>
    </div>
  );
}
