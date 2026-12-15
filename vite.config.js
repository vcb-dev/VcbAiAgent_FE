import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // Đổi port local trong .env.local (không commit): VCB_FE_PORT, VCB_BE_URL. Không đặt = mặc định 5173 / 8787.
  const env = loadEnv(mode, process.cwd(), "");
  const be = env.VCB_BE_URL || "http://127.0.0.1:8787";
  const proxy = { target: be, changeOrigin: false, secure: false };

  return {
    plugins: [react()],
    server: {
      port: Number(env.VCB_FE_PORT) || 5173,
      host: "127.0.0.1",
      strictPort: true,
      proxy: {
        "/api": proxy,
        "/media": proxy,
        "/web": proxy,
        "/wv": proxy,
        "/__login": proxy,
      },
    },
  };
});
