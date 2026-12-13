import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.mdx", "../src/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-docs"],
  framework: { name: "@storybook/react-vite", options: {} },
  core: { disableTelemetry: true },
  async viteFinal(viteConfig) {
    // The site path it's published at: `/docket/` for main, `/docket/pr-<N>/` for a PR (see
    // .github/workflows/ci.yml). Absolute, because iframe.html resolves its assets against it.
    const siteBase = process.env.STORYBOOK_SITE_BASE;
    if (siteBase) viteConfig.base = siteBase;
    // The app's Vite config pins port 1420 for `tauri dev`; Storybook picks its own.
    if (viteConfig.server) viteConfig.server.strictPort = false;
    return viteConfig;
  },
};

export default config;
