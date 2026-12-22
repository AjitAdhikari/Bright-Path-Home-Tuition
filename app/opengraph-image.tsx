import { ImageResponse } from "next/og";

/**
 * Link-preview image (og:image / twitter:image), 1200×630. Next.js serves this
 * at /opengraph-image and adds the meta tags to every page automatically.
 * Drawn in code so it stays in step with the brand colours; swap for a
 * designed PNG at app/opengraph-image.png any time.
 */
export const alt = "Bright Path — Verified home tutors across Nepal";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #f4efe5 0%, #ecdcd0 100%)",
          color: "#251b17",
          fontFamily: "serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: "#922b25",
              color: "#f4efe5",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 700,
            }}
          >
            B
          </div>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 600 }}>
            Bright&nbsp;<span style={{ color: "#922b25", fontStyle: "italic" }}>Path</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 }}>
            Verified home tutors,
          </div>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, color: "#922b25", letterSpacing: -1 }}>
            matched by real people.
          </div>
          <div style={{ fontSize: 32, color: "#65574d", marginTop: 8 }}>
            Class 1 to Bachelor · Free demo · Pay only when you confirm
          </div>
        </div>

        <div style={{ display: "flex", gap: 16, fontSize: 26, color: "#65574d" }}>
          {["ID-checked", "Interviewed", "Free replacement"].map((t) => (
            <div
              key={t}
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: 999,
                border: "2px solid #d9c3bb",
                background: "#ffffffaa",
              }}
            >
              ✓ {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
