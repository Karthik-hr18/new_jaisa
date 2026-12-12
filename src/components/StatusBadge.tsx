"use client";

const STATUS_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  in_progress: { label: "In-Progress", bg: "#dbeafe", color: "#1e40af" },
  submitted: { label: "Submitted", bg: "#dcfce7", color: "#166534" },
  expired: { label: "Expired", bg: "#fee2e2", color: "#991b1b" },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? {
    label: status,
    bg: "#f3f4f6",
    color: "#374151",
  };

  return (
    <span
      style={{
        display: "inline-block",
        padding: "0.2rem 0.6rem",
        borderRadius: 9999,
        fontSize: "0.8rem",
        fontWeight: 600,
        backgroundColor: style.bg,
        color: style.color,
      }}
    >
      {style.label}
    </span>
  );
}
