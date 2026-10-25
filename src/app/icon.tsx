import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default async function Icon() {
  const svg = await readFile(
    join(process.cwd(), "public/brand/slurpsup-sydney.svg"),
  );
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#a29bd8",
        borderRadius: 8,
      }}
    >
      <img
        src={`data:image/svg+xml;base64,${svg.toString("base64")}`}
        alt=""
        width={54}
        height={58}
      />
    </div>,
    size,
  );
}
