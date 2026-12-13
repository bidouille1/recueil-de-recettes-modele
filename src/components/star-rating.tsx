"use client";

export function StarRating({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (note: number) => void;
}) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="cursor-pointer text-lg leading-none"
          aria-label={`${n} étoile(s)`}
          onClick={() => onChange(n)}
        >
          <span className={n <= (value ?? 0) ? "text-yellow-500" : "text-muted-foreground/30"}>★</span>
        </button>
      ))}
    </div>
  );
}
