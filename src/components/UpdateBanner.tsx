import type { UpdateRelease } from "../bridge";

interface UpdateBannerProps {
  release: UpdateRelease;
  onClick: () => void;
  variant?: "v027" | "ps5";
}

/**
 * Slim top-center notched trapezoid update tab matching the user's requested shape
 * from the Voltgeist V0.027 reference screenshot.
 */
export function UpdateBanner({
  release,
  onClick,
  variant = "v027",
}: UpdateBannerProps) {
  const versionLabel = release.version.toUpperCase().startsWith("V")
    ? release.version
    : `V${release.version}`;

  return (
    <button
      type="button"
      data-testid="update-alert-pill"
      onClick={onClick}
      title={`Click to view changelog and install ${versionLabel} from GitHub`}
      style={{
        position: "relative",
        height: variant === "ps5" ? 32 : 30,
        padding: variant === "ps5" ? "0 30px" : "0 28px",
        border: "none",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        fontSize: 12.5,
        fontWeight: 600,
        letterSpacing: "0.015em",
        color: "#F8FAFC",
        background:
          variant === "ps5"
            ? "linear-gradient(180deg, rgba(24, 34, 54, 0.92), rgba(14, 24, 44, 0.96))"
            : "linear-gradient(180deg, rgba(26, 44, 86, 0.85), rgba(14, 26, 56, 0.92))",
        backdropFilter: "blur(20px) saturate(145%)",
        clipPath: "polygon(0 0, 100% 0, calc(100% - 14px) 100%, 14px 100%)",
        borderBottom: "1px solid rgba(147, 197, 253, 0.55)",
        boxShadow: "0 8px 26px rgba(0, 0, 0, 0.48)",
        transition: "filter 140ms ease, transform 140ms ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.filter = "brightness(1.18)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.filter = "none";
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          backgroundColor: "#60A5FA",
          boxShadow: "0 0 8px #60A5FA",
        }}
      />
      <span>Update to version {versionLabel}</span>
    </button>
  );
}
